-- Records retention and legal holds (compliance spec §29; replaces the blanket
-- "never delete" of 20261204020000 with a retention period per record type,
-- and adds legal holds that stop deletion while a dispute or claim is open).
--
-- 1. record_retention_policies: how long each kind of money and contract
--    record is kept. These are Volteira platform policy defaults, proposed for
--    counsel's review, not statutory periods (basis = 'policy'). Tenants can
--    read them; only a migration changes them.
-- 2. legal_holds: an owner or admin places a hold on the whole business, one
--    customer or one job. While it is open nothing it covers can be deleted,
--    not even with the documented-deletion override. A hold is released, never
--    deleted, and the release is kept with who did it and why.
-- 3. private.keep_financial_record now allows deleting a kept record once its
--    retention period has ended and no hold covers it. Drafts behave as before.
-- 4. Jobs and customers under a hold cannot be deleted (their photos,
--    messages and documents go with them).
--
-- Nothing is deleted automatically. A record past its period simply becomes
-- deletable by the normal paths.

create table if not exists public.record_retention_policies (
  category text primary key,
  years integer not null check (years between 1 and 50),
  starts_from text not null,
  basis text not null check (basis in ('policy', 'statute')),
  note text not null
);

insert into public.record_retention_policies (category, years, starts_from, basis, note) values
  ('contract', 10, 'the job''s completion (or signing, if never completed)', 'policy', 'Signed contracts, change orders and cancellation evidence. Proposed default for counsel review.'),
  ('invoice', 7, 'payment (or last sending)', 'policy', 'Sent invoices. Proposed default for counsel review.'),
  ('payment', 7, 'receipt', 'policy', 'Payments and prepayments. Proposed default for counsel review.'),
  ('refund', 7, 'settlement', 'policy', 'Refunds. Proposed default for counsel review.')
on conflict (category) do nothing;

alter table public.record_retention_policies enable row level security;
drop policy if exists "Anyone signed in can read retention policies" on public.record_retention_policies;
create policy "Anyone signed in can read retention policies"
  on public.record_retention_policies for select to authenticated using (true);
revoke insert, update, delete, truncate on public.record_retention_policies from public, anon, authenticated;
grant select on public.record_retention_policies to authenticated, service_role;

create table if not exists public.legal_holds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete restrict,
  job_id uuid references public.jobs(id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  placed_by uuid references auth.users(id) on delete set null,
  placed_at timestamptz not null default now(),
  released_at timestamptz,
  released_by uuid references auth.users(id) on delete set null,
  release_note text check (release_note is null or char_length(release_note) <= 500),
  constraint legal_holds_one_scope check (customer_id is null or job_id is null),
  constraint legal_holds_release_complete check ((released_at is null) = (released_by is null))
);

create index if not exists legal_holds_open_idx on public.legal_holds (organization_id) where released_at is null;
create index if not exists legal_holds_customer_idx on public.legal_holds (customer_id) where customer_id is not null;
create index if not exists legal_holds_job_idx on public.legal_holds (job_id) where job_id is not null;
create index if not exists legal_holds_placed_by_idx on public.legal_holds (placed_by);
create index if not exists legal_holds_released_by_idx on public.legal_holds (released_by);

alter table public.legal_holds enable row level security;

drop policy if exists "Admins can read legal holds" on public.legal_holds;
create policy "Admins can read legal holds"
  on public.legal_holds for select to authenticated
  using ((select private.is_org_admin(organization_id)));

drop policy if exists "Admins can place legal holds" on public.legal_holds;
create policy "Admins can place legal holds"
  on public.legal_holds for insert to authenticated
  with check (
    (select private.is_org_admin(organization_id))
    and placed_by = (select auth.uid())
    and released_at is null
  );

drop policy if exists "Admins can release legal holds" on public.legal_holds;
create policy "Admins can release legal holds"
  on public.legal_holds for update to authenticated
  using ((select private.is_org_admin(organization_id)))
  with check ((select private.is_org_admin(organization_id)));

revoke delete, truncate on public.legal_holds from public, anon, authenticated;
grant select, insert, update on public.legal_holds to authenticated;
grant select, insert, update on public.legal_holds to service_role;

-- A hold's scope and reason never change, and a release is final.
create or replace function private.guard_legal_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'A legal hold is kept as a record. Release it instead.' using errcode = '42501';
  end if;

  -- The customer or job must belong to the hold's business.
  if tg_op = 'INSERT' then
    if new.customer_id is not null and not exists (
      select 1 from public.customers c where c.id = new.customer_id and c.organization_id = new.organization_id
    ) then
      raise exception 'That customer is not in this business.' using errcode = '42501';
    end if;
    if new.job_id is not null and not exists (
      select 1 from public.jobs j where j.id = new.job_id and j.organization_id = new.organization_id
    ) then
      raise exception 'That job is not in this business.' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.released_at is not null then
    raise exception 'This legal hold was already released.' using errcode = '42501';
  end if;
  if new.organization_id is distinct from old.organization_id
     or new.customer_id is distinct from old.customer_id
     or new.job_id is distinct from old.job_id
     or new.reason is distinct from old.reason
     or new.placed_by is distinct from old.placed_by
     or new.placed_at is distinct from old.placed_at then
    raise exception 'A legal hold can only be released, not changed.' using errcode = '42501';
  end if;
  if new.released_at is null then
    raise exception 'A legal hold can only be released.' using errcode = '42501';
  end if;
  -- Signed-in users release as themselves, now.
  if coalesce(pg_catalog.current_setting('role', true), '') in ('anon', 'authenticated') then
    new.released_by := (select auth.uid());
    new.released_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

revoke all on function private.guard_legal_hold() from public, anon, authenticated;

drop trigger if exists guard_legal_hold on public.legal_holds;
create trigger guard_legal_hold
before insert or update or delete on public.legal_holds
for each row execute function private.guard_legal_hold();

-- Whether an open hold covers this business, customer or job.
create or replace function private.under_legal_hold(p_organization_id uuid, p_customer_id uuid, p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.legal_holds h
    where h.organization_id = p_organization_id
      and h.released_at is null
      and (
        (h.customer_id is null and h.job_id is null)
        or (p_job_id is not null and h.job_id = p_job_id)
        or (p_customer_id is not null and h.customer_id = p_customer_id)
        or (p_job_id is not null and h.customer_id = (select j.customer_id from public.jobs j where j.id = p_job_id))
      )
  );
$$;

revoke all on function private.under_legal_hold(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function private.retention_years(p_category text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select r.years from public.record_retention_policies r where r.category = p_category), 50);
$$;

revoke all on function private.retention_years(text) from public, anon, authenticated;

create or replace function private.keep_financial_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  kept_since timestamptz;
  category text;
begin
  -- A legal hold wins over everything, the documented-deletion override included.
  if private.under_legal_hold(old.organization_id, null, old.job_id) then
    raise exception 'This record is under a legal hold and cannot be deleted until the hold is released.'
      using errcode = '42501';
  end if;

  if coalesce(pg_catalog.current_setting('volteira.allow_record_deletion', true), '') = 'on' then
    return old;
  end if;

  if tg_table_name = 'contracts' then
    if old.signed_at is null and old.status not in ('signed', 'cancelled') then
      return old;
    end if;
    category := 'contract';
    kept_since := coalesce(
      (select max(p.completed_at) from public.job_technician_progress p where p.job_id = old.job_id),
      old.cancelled_at, old.signed_at, old.created_at
    );
  elsif tg_table_name = 'invoices' then
    if old.status = 'draft'
       and not exists (select 1 from public.invoice_payments p where p.invoice_id = old.id)
       and not exists (select 1 from public.invoice_refunds r where r.invoice_id = old.id) then
      return old;
    end if;
    category := 'invoice';
    kept_since := coalesce(old.paid_at, old.last_sent_at, old.created_at);
  elsif tg_table_name = 'invoice_payments' then
    category := 'payment';
    kept_since := old.recorded_at;
  elsif tg_table_name = 'job_prepayments' then
    category := 'payment';
    kept_since := coalesce(old.received_at, old.created_at);
  elsif tg_table_name = 'invoice_refunds' then
    category := 'refund';
    kept_since := coalesce(old.settled_at, old.created_at);
  else
    category := 'refund';
    kept_since := old.created_at;
  end if;

  if kept_since is not null
     and kept_since + pg_catalog.make_interval(years => private.retention_years(category)) < pg_catalog.now() then
    return old;
  end if;

  if category = 'contract' then
    raise exception 'A signed contract is kept as a record and cannot be deleted. Void it or draft a new one instead.'
      using errcode = '42501';
  elsif category = 'invoice' then
    raise exception 'This invoice has been sent or has money against it, so it is kept as a record. Void it instead.'
      using errcode = '42501';
  end if;
  raise exception 'Payment and refund records are kept and cannot be deleted.'
    using errcode = '42501';
end;
$$;

revoke all on function private.keep_financial_record() from public, anon, authenticated;

-- Jobs and customers under a hold stay, with everything attached to them.
create or replace function private.respect_legal_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'jobs' and private.under_legal_hold(old.organization_id, old.customer_id, old.id) then
    raise exception 'This job is under a legal hold and cannot be deleted until the hold is released.'
      using errcode = '42501';
  end if;
  if tg_table_name = 'customers' and private.under_legal_hold(old.organization_id, old.id, null) then
    raise exception 'This customer is under a legal hold and cannot be deleted until the hold is released.'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

revoke all on function private.respect_legal_hold() from public, anon, authenticated;

drop trigger if exists respect_legal_hold on public.jobs;
create trigger respect_legal_hold before delete on public.jobs
for each row execute function private.respect_legal_hold();

drop trigger if exists respect_legal_hold on public.customers;
create trigger respect_legal_hold before delete on public.customers
for each row execute function private.respect_legal_hold();

revoke truncate on public.jobs, public.customers from public, anon, authenticated;
