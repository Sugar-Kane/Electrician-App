-- Privacy deletion requests (compliance spec §29; CCPA deletion as the
-- contractor's service provider). An owner or admin erases one customer's
-- personal information in one step. What has to be kept stays, and the
-- request records what was removed, what was kept and why.
--
-- Erasure is anonymizing in place, never deleting the customer row:
--   - deleting the row would cascade away the texting consent and opt-out
--     record (messaging_consent), and with it the suppression that stops
--     texts to that number;
--   - jobs, contracts, invoices and payments are kept records (retention
--     periods, legal holds), and they point at the customer.
--
-- Removed: text conversations and messages, inbound conversations, AI call
-- transcripts, notes, email, access and safety notes, the free-text parts of
-- booking requests (required text fields become "(erased)"). The phone number goes too, unless the customer opted out
-- (it is kept only to keep honoring the opt-out).
-- Kept: the name and service address when a contract, invoice or payment
-- that has to be kept refers to them (otherwise they are removed too);
-- consent and opt-out evidence; deposit and payment records.
-- Files and photos are counted and listed for the person to review; they
-- are not deleted automatically.
-- Refused while a legal hold covers the customer.

create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null,
  kind text not null check (kind in ('deletion')),
  note text check (note is null or char_length(note) <= 1000),
  requested_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz not null default now(),
  outcome text not null check (outcome in ('erased', 'erased_with_retention')),
  summary jsonb not null default '{}'::jsonb
);

create index if not exists privacy_requests_org_idx on public.privacy_requests (organization_id, completed_at desc);
create index if not exists privacy_requests_customer_idx on public.privacy_requests (customer_id);
create index if not exists privacy_requests_requested_by_idx on public.privacy_requests (requested_by);

alter table public.privacy_requests enable row level security;
drop policy if exists "Admins can read privacy requests" on public.privacy_requests;
create policy "Admins can read privacy requests"
  on public.privacy_requests for select to authenticated
  using ((select private.is_org_admin(organization_id)));
revoke insert, update, delete, truncate on public.privacy_requests from public, anon, authenticated;
grant select on public.privacy_requests to authenticated;
grant select, insert on public.privacy_requests to service_role;

create or replace function public.privacy_erase_customer(p_customer_id uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.customers;
  opted_out boolean;
  retained boolean;
  conversations_removed integer := 0;
  inbound_removed integer := 0;
  calls_removed integer := 0;
  bookings_cleared integer := 0;
  files_to_review integer := 0;
  result jsonb;
begin
  select * into target from public.customers where id = p_customer_id for update;
  if target.id is null then
    raise exception using errcode = 'P0002', message = 'That customer could not be found.';
  end if;
  if not (select private.is_org_admin(target.organization_id)) then
    raise exception using errcode = '42501', message = 'Only an owner or administrator can erase a customer''s information.';
  end if;
  if private.under_legal_hold(target.organization_id, target.id, null) then
    raise exception using errcode = '42501', message = 'This customer is under a legal hold. Release the hold before erasing their information.';
  end if;

  opted_out := exists (
    select 1 from public.messaging_consent c
    where c.customer_id = target.id and c.opted_out_at is not null
      and (c.opted_in_at is null or c.opted_in_at < c.opted_out_at)
  );

  -- A contract, invoice or payment that has to be kept refers to this customer.
  retained := exists (
    select 1 from public.jobs j
    where j.customer_id = target.id
      and (
        exists (select 1 from public.contracts k where k.job_id = j.id and (k.signed_at is not null or k.status in ('signed', 'cancelled')))
        or exists (select 1 from public.invoices i where i.job_id = j.id and i.status <> 'draft')
        or exists (select 1 from public.invoice_payments p where p.job_id = j.id)
        or exists (select 1 from public.job_prepayments p where p.job_id = j.id)
      )
  );

  delete from public.conversations where customer_id = target.id;
  get diagnostics conversations_removed = row_count;
  delete from public.inbound_conversations where customer_id = target.id;
  get diagnostics inbound_removed = row_count;
  delete from public.voice_calls where customer_id = target.id;
  get diagnostics calls_removed = row_count;

  update public.booking_requests set
    description = '(erased)',
    access_notes = null,
    intake_answers = '[]'::jsonb,
    safety_answers = '{}'::jsonb,
    model_decision = '{}'::jsonb,
    email = null,
    preferred_times = null,
    phone = case when opted_out then phone else '(erased)' end,
    contact_name = case when retained then contact_name else null end,
    first_name = case when retained then first_name else null end,
    last_name = case when retained then last_name else null end,
    address_line_1 = case when retained then address_line_1 else null end,
    address_line_2 = case when retained then address_line_2 else null end
  where customer_id = target.id;
  get diagnostics bookings_cleared = row_count;

  update public.properties set
    access_notes = null,
    safety_notes = null,
    label = case when retained then label else 'Primary property' end,
    address_line_1 = case when retained then address_line_1 else '(erased)' end,
    address_line_2 = case when retained then address_line_2 else null end
  where customer_id = target.id;

  update public.customers set
    first_name = case when retained then first_name else 'Erased' end,
    last_name = case when retained then last_name else 'customer' end,
    company_name = case when retained then company_name else null end,
    bill_to = case when retained then bill_to else 'person' end,
    email = null,
    phone = case when opted_out then phone else null end,
    notes = null,
    preferred_language = 'en',
    address_line_1 = case when retained then address_line_1 else null end,
    address_line_2 = case when retained then address_line_2 else null end,
    business_address_line_1 = case when retained then business_address_line_1 else null end,
    business_address_line_2 = case when retained then business_address_line_2 else null end,
    archived_at = coalesce(archived_at, now())
  where id = target.id;

  select count(*) into files_to_review from public.documents d where d.customer_id = target.id;

  result := jsonb_build_object(
    'conversations_removed', conversations_removed,
    'inbound_conversations_removed', inbound_removed,
    'call_records_removed', calls_removed,
    'booking_requests_cleared', bookings_cleared,
    'phone_kept_for_opt_out', opted_out,
    'name_and_address_kept_for_records', retained,
    'files_to_review', files_to_review
  );

  insert into public.privacy_requests (organization_id, customer_id, kind, note, requested_by, outcome, summary)
  values (target.organization_id, target.id, 'deletion', left(nullif(btrim(coalesce(p_note, '')), ''), 1000), (select auth.uid()),
          case when retained or opted_out then 'erased_with_retention' else 'erased' end, result);

  return result;
end;
$$;

revoke all on function public.privacy_erase_customer(uuid, text) from public, anon;
grant execute on function public.privacy_erase_customer(uuid, text) to authenticated;
