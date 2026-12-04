alter table public.invoices add column collection_requested_at timestamptz;

-- Compute the amount that can still be requested against signed terms.
create function private.remaining_job_collection(p_job_id uuid, p_ignore_checkout uuid, p_ignore_invoice uuid)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  job public.jobs%rowtype;
  agreement public.contracts%rowtype;
  customer_type text;
  fee_credit bigint;
  invoice_credit bigint;
  committed bigint;
  earned bigint;
  contract_price bigint;
begin
  select j.* into job from public.jobs j where j.id = p_job_id;
  if not found then return 0; end if;
  if job.status = 'completed' then return null; end if;

  select c.* into agreement from public.contracts c
    where c.job_id = job.id and c.kind = 'agreement' and c.status = 'signed'
      and c.signed_at is not null and c.contractor_signed_at is not null
    order by c.signed_at desc, c.id desc limit 1;
  if agreement.contract_type is distinct from 'home_improvement' then
    select c.customer_type into customer_type from public.customers c
      where c.id = job.customer_id and c.organization_id = job.organization_id;
    return case when customer_type = 'commercial' then null else 0 end;
  end if;

  select greatest(0, coalesce(agreement.total_cents, 0) + coalesce(sum(c.net_cents), 0))
    into contract_price from public.change_orders c
    where c.base_contract_id = agreement.id and c.status = 'approved';

  select coalesce(sum((signed.item->>'cents')::bigint), 0) into earned
  from pg_catalog.jsonb_array_elements(
    case when pg_catalog.jsonb_typeof(agreement.payment_schedule->'payments') = 'array'
         then agreement.payment_schedule->'payments' else '[]'::jsonb end
  ) with ordinality as signed(item, position)
  join public.job_payment_plan_items current
    on current.job_id = job.id and current.position + 1 = signed.position
  where current.kind = 'installment' and signed.item->>'kind' = current.kind
    and current.due = signed.item->>'due' and current.due = 'on_date'
    and current.due_date::text = signed.item->>'dueDate'
    and current.done_at is not null
    and (signed.item->>'cents') ~ '^[0-9]{1,10}$'
    and (case when current.amount_type = 'fixed' then current.amount_cents
              else pg_catalog.round(contract_price * current.percent_bps / 10000.0) end) = (signed.item->>'cents')::bigint;

  select case when j.diagnostic_paid then j.diagnostic_fee_cents else 0 end into fee_credit
  from public.jobs j where j.id = coalesce(job.follow_up_of, job.id) and j.organization_id = job.organization_id;
  select coalesce(sum(i.diagnostic_credit_cents), 0) into invoice_credit from public.invoices i
    join public.jobs billed on billed.id = i.job_id and billed.organization_id = job.organization_id
    where coalesce(billed.follow_up_of, billed.id) = coalesce(job.follow_up_of, job.id)
      and i.status <> 'void' and billed.id <> job.id;
  fee_credit := greatest(0, coalesce(fee_credit, 0) - invoice_credit);

  select
    coalesce((select sum(i.total_cents) from public.invoices i
      where i.job_id = job.id and (p_ignore_invoice is null or i.id <> p_ignore_invoice)
        and i.status <> 'void' and (i.status <> 'draft' or i.collection_requested_at is not null)), 0)
    + coalesce((select sum(p.amount_cents) from public.job_prepayments p
      left join public.invoice_payments payment on payment.id = p.applied_invoice_payment_id
      left join public.invoices billed on billed.id = payment.invoice_id
      where p.job_id = job.id and (billed.id is null or billed.status in ('draft','void') or billed.id = p_ignore_invoice)), 0)
    + coalesce((select sum(k.amount_cents) from public.job_prepayment_checkouts k
      where k.job_id = job.id and k.status in ('creating', 'open', 'processing')
        and (p_ignore_checkout is null or k.id <> p_ignore_checkout)), 0)
    into committed;

  return greatest(0, least(contract_price / 10, 100000) + earned - fee_credit - committed);
end;
$$;

create or replace function private.job_pre_work_room(p_job_id uuid, p_ignore_checkout uuid default null)
returns bigint
language sql
volatile
security definer
set search_path = ''
as $$
  select private.remaining_job_collection(p_job_id, p_ignore_checkout, null);
$$;

create or replace function private.guard_pre_work_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  draft jsonb := pg_catalog.to_jsonb(new);
  room bigint;
  hold text;
begin
  -- Only the provider settlement path can classify a committed payment as a provider receipt.
  if tg_table_name = 'job_prepayments' and draft->>'method' in ('card', 'ach')
     and draft->>'stripe_checkout_session_id' is not null and (select auth.role()) = 'service_role' then
    return new;
  end if;
  perform 1 from public.jobs where id = new.job_id for update;
  hold := private.job_cancellation_hold(new.job_id);
  if hold is not null then raise exception '%', hold using errcode = '23514'; end if;
  if tg_table_name = 'job_prepayment_checkouts' and private.contractor_license_lapsed(new.organization_id) then
    raise exception 'Update the contractor license before requesting payment.' using errcode = '23514';
  end if;
  room := private.job_pre_work_room(new.job_id, case when tg_table_name = 'job_prepayment_checkouts' then new.id end);
  if room is not null and new.amount_cents > room then
    raise exception 'The payment exceeds the remaining signed and earned amount.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- The pre-work guard now checks cancellation after locking the job.
drop trigger if exists guard_cancellation_hold on public.job_prepayments;
drop trigger if exists guard_cancellation_hold on public.job_prepayment_checkouts;

create function private.guard_invoice_collection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  draft jsonb := pg_catalog.to_jsonb(new);
  v_invoice_id uuid := coalesce((draft->>'invoice_id')::uuid, new.id);
  v_job_id uuid := (draft->>'job_id')::uuid;
  amount bigint := coalesce((draft->>'amount_cents')::bigint, (draft->>'total_cents')::bigint, 0);
  hold text;
  room bigint;
begin
  if tg_table_name = 'invoices' then
    if new.status in ('void', 'paid') then return new; end if;
    if new.status <> 'sent' and new.collection_requested_at is null then return new; end if;
    if tg_op = 'UPDATE' and new.total_cents is not distinct from old.total_cents
       and new.collection_requested_at is not distinct from old.collection_requested_at
       and (new.status is not distinct from old.status or (new.status <> 'sent' and old.collection_requested_at is not null))
      then return new; end if;
  end if;
  if v_job_id is null then return new; end if;
  perform 1 from public.jobs j where j.id = v_job_id for update;
  hold := private.job_cancellation_hold(v_job_id);
  if hold is not null then raise exception '%', hold using errcode = '23514'; end if;
  if tg_table_name = 'invoice_online_payments' and exists (
    select 1 from public.invoice_online_payments p
    where p.invoice_id = v_invoice_id and p.status in ('open','processing')
  ) then
    raise exception 'A payment is already open for this invoice.' using errcode = '23514';
  end if;
  room := private.remaining_job_collection(v_job_id, null, v_invoice_id);
  if room is not null and amount > room then
    raise exception 'The invoice exceeds the remaining signed and earned amount.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger guard_invoice_collection before insert or update of collection_requested_at, total_cents, status on public.invoices
  for each row execute function private.guard_invoice_collection();
create trigger guard_invoice_checkout before insert on public.invoice_online_payments
  for each row execute function private.guard_invoice_collection();

revoke all on function private.remaining_job_collection(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.guard_invoice_collection() from public, anon, authenticated;

-- Used by the worker before delivering a pay-link request. Checkout recreates
-- the decision under the job lock before making an external session usable.
create function public.available_job_collection(p_organization_id uuid, p_job_id uuid)
returns bigint
language sql
volatile
security definer
set search_path = ''
as $$
  select case when exists (
      select 1 from public.jobs j where j.id = p_job_id and j.organization_id = p_organization_id
    ) then private.remaining_job_collection(p_job_id, null, null) else 0 end;
$$;
revoke all on function public.available_job_collection(uuid, uuid) from public, anon, authenticated;
grant execute on function public.available_job_collection(uuid, uuid) to service_role;
