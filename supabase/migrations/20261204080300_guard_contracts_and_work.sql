create function private.contractor_license_lapsed(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select o.license_status in ('inactive','expired','revoked','suspended')
        or o.license_expires_on < (pg_catalog.now() at time zone coalesce(o.timezone, 'America/Los_Angeles'))::date
    from public.organizations o where o.id = p_org_id
  ), false);
$$;

create function private.guard_agreement_notices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  residential boolean;
  required_sections text[] := array[
    'home_improvement', 'contract_price', 'extra_work', 'mechanics_lien_warning',
    'cslb_information', 'right_to_cancel', 'first_page_cancellation', 'dates',
    'extra_work_rights', 'lien_release', 'subcontractors', 'cgl', 'workers_comp', 'bond'
  ];
begin
  if tg_op = 'UPDATE' then
    if new.kind is distinct from old.kind or new.legal_notices is distinct from old.legal_notices
       or new.contract_type is distinct from old.contract_type
       or new.senior_buyer is distinct from old.senior_buyer
       or new.payment_schedule is distinct from old.payment_schedule
       or new.negotiated_at_business is distinct from old.negotiated_at_business then
      raise exception 'Contract classification and notices are fixed. Draft a new contract.' using errcode = '23514';
    end if;
    -- Preserve historical records. Apply the release checks when first sent or signed.
    if not ((new.signature_sent_at is not null and new.signature_sent_at is distinct from old.signature_sent_at)
            or (new.contractor_signed_at is not null and old.contractor_signed_at is null)
            or (new.signed_at is not null and old.signed_at is null)
            or (new.status = 'sent' and old.status is distinct from new.status)) then
      return new;
    end if;
  elsif coalesce(new.kind, 'agreement') = 'agreement'
      and (select auth.role()) = 'authenticated' then
    raise exception 'Draft an agreement using the application contract builder.' using errcode = '42501';
  end if;

  if private.contractor_license_lapsed(new.organization_id) then
    raise exception 'Update the contractor license before drafting, sending or signing a contract.' using errcode = '23514';
  end if;
  if new.kind = 'change_order' then
    if tg_op = 'UPDATE' and not exists (
      select 1 from public.change_orders o join public.contracts base on base.id = o.base_contract_id
      where o.document_contract_id = new.id and o.organization_id = new.organization_id and o.job_id = new.job_id
        and base.organization_id = new.organization_id and base.job_id = new.job_id and base.kind = 'agreement'
        and base.status = 'signed' and o.status in ('pending_approval', 'approved')
    ) then
      raise exception 'Issue a change order through its linked signed agreement.' using errcode = '23514';
    end if;
    return new;
  end if;

  select coalesce(c.customer_type, '') <> 'commercial' into residential
  from public.jobs j left join public.customers c on c.id = j.customer_id and c.organization_id = j.organization_id
  where j.id = new.job_id and j.organization_id = new.organization_id;

  if coalesce(residential, true) or new.contract_type = 'home_improvement' then
    if new.deposit_cents > 0 then required_sections := required_sections || array['downpayment']; end if;
    if exists (select 1 from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(new.payment_schedule->'payments') = 'array'
        then new.payment_schedule->'payments' else '[]'::jsonb end
    ) as payment where payment->>'kind' = 'installment' and payment->>'due' = 'on_date') then
      required_sections := required_sections || array['progress_payments'];
    end if;
  end if;
  if (coalesce(residential, true) or new.contract_type = 'home_improvement') and (
    new.contract_type is distinct from 'home_improvement' or new.legal_notices is null
    or new.senior_buyer is null or not private.contract_cancellable(new.legal_notices)
    or new.legal_notices->'cancellationForm'->>'days' is distinct from (case when new.senior_buyer then 'five' else 'three' end)
    or pg_catalog.strpos(new.body, 'Description of the Project and Description of the Significant Materials to be Used and Equipment to be Installed') = 0
    or exists (
      select 1 from pg_catalog.unnest(required_sections) as required(section_id)
      where not exists (select 1
        from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(new.legal_notices->'sections') = 'array' then new.legal_notices->'sections' else '[]'::jsonb end
        ) as section
        where section->>'id' = required.section_id)
    )
  ) then
    raise exception 'This residential agreement needs complete statutory notices. Draft a replacement.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger guard_agreement_notices before insert or update on public.contracts
  for each row execute function private.guard_agreement_notices();

create function private.guard_work_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  contract_status text;
  deadline timestamptz;
  cancellable boolean;
  v_job_id uuid := coalesce((pg_catalog.to_jsonb(new)->>'job_id')::uuid, new.id);
  residential_work boolean;
  signed_by_both boolean;
begin
  if tg_table_name = 'jobs' then
    if new.status <> 'in_progress' then return new; end if;
    if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  else
    if new.work_started_at is null then return new; end if;
    if tg_op = 'UPDATE' and new.work_started_at is not distinct from old.work_started_at then return new; end if;
  end if;

  if private.contractor_license_lapsed(new.organization_id) then
    raise exception 'Update the contractor license before starting work.' using errcode = '23514';
  end if;
  select c.status, c.cancel_deadline, private.contract_cancellable(c.legal_notices), c.signed_at is not null and c.contractor_signed_at is not null
    into contract_status, deadline, cancellable, signed_by_both
  from public.contracts c
  where c.organization_id = new.organization_id and c.job_id = v_job_id
    and c.kind = 'agreement' and c.status in ('signed','cancelled')
  order by c.signed_at desc nulls last, c.id desc limit 1;
  if contract_status = 'cancelled' or (cancellable and (deadline is null or deadline > pg_catalog.now())) then
    raise exception 'The contract cancellation status prevents starting work.' using errcode = '23514';
  end if;
  if tg_table_name = 'jobs' then
    select new.category <> 'diagnostic' and c.customer_type is distinct from 'commercial' into residential_work
      from public.customers c where c.id = new.customer_id and c.organization_id = new.organization_id;
  else
    select j.category <> 'diagnostic' and c.customer_type is distinct from 'commercial' into residential_work
      from public.jobs j left join public.customers c on c.id = j.customer_id and c.organization_id = j.organization_id
      where j.id = v_job_id;
  end if;
  if coalesce(residential_work, true) and not coalesce(signed_by_both, false) and not exists (
    select 1 from public.activity_events e where e.job_id = v_job_id and e.organization_id = new.organization_id
      and e.actor_user_id = (select auth.uid()) and e.event_type = 'job.start_acknowledged'
      and e.created_at > pg_catalog.clock_timestamp() - interval '5 minutes'
  ) then
    raise exception 'A signed agreement or a recorded start-work acknowledgement is required.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger guard_job_work_start before insert or update of status on public.jobs
  for each row execute function private.guard_work_start();
create trigger guard_technician_work_start before insert or update of work_started_at on public.job_technician_progress
  for each row execute function private.guard_work_start();
revoke all on function private.contractor_license_lapsed(uuid) from public, anon, authenticated;
revoke all on function private.guard_agreement_notices() from public, anon, authenticated;
revoke all on function private.guard_work_start() from public, anon, authenticated;
