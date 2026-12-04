create table public.contract_cancellation_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  job_id uuid not null references public.jobs(id) on delete restrict,
  contract_id uuid not null references public.contracts(id) on delete restrict,
  received_at timestamptz not null,
  disposition text not null check (disposition in ('accepted', 'review')),
  note text
);

alter table public.contract_cancellation_submissions enable row level security;
revoke all on public.contract_cancellation_submissions from public, anon, authenticated;
grant select on public.contract_cancellation_submissions to authenticated, service_role;
revoke truncate on public.contract_cancellation_submissions from service_role;
create policy "Members can read cancellation submissions" on public.contract_cancellation_submissions
  for select to authenticated using ((select private.is_org_member(organization_id)));
create index contract_cancellation_submissions_contract_idx on public.contract_cancellation_submissions (contract_id, received_at desc);
create trigger keep_financial_record before delete on public.contract_cancellation_submissions
  for each row execute function private.keep_financial_record();

create or replace function public.submit_customer_contract_cancellation(p_token uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  agreement public.contracts%rowtype;
  submission_id uuid;
  received_at timestamptz := pg_catalog.clock_timestamp();
  note text := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 1000), '');
  disposition text;
begin
  select c.* into agreement from public.contracts c
  where c.public_token = p_token and c.status in ('signed','cancelled') and c.signed_at is not null
    and private.contract_cancellable(c.legal_notices)
  for update;
  if not found then return null; end if;
  if agreement.cancelled_at is not null then
    return pg_catalog.jsonb_build_object('contract_id', agreement.id, 'disposition', 'accepted');
  end if;

  perform 1 from public.jobs where id = agreement.job_id for update;

  disposition := case when agreement.cancel_deadline is null or received_at < agreement.cancel_deadline
                      then 'accepted' else 'review' end;
  insert into public.contract_cancellation_submissions (organization_id, job_id, contract_id, received_at, disposition, note)
  values (agreement.organization_id, agreement.job_id, agreement.id, received_at, disposition, note)
  returning id into submission_id;

  if disposition = 'accepted' then
    update public.contracts set status = 'cancelled', cancelled_at = received_at,
      cancellation_channel = 'customer_link', cancellation_note = note,
      refund_due_by = received_at + interval '10 days', updated_at = received_at
    where id = agreement.id;
  end if;
  return pg_catalog.jsonb_build_object('contract_id', agreement.id, 'disposition', disposition, 'submission_id', submission_id);
end;
$$;

revoke all on function public.submit_customer_contract_cancellation(uuid, text) from public;
grant execute on function public.submit_customer_contract_cancellation(uuid, text) to anon, authenticated;

create or replace function public.cancel_contract_by_customer(p_token uuid, p_note text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select case when result->>'disposition' = 'accepted' then (result->>'contract_id')::uuid end
  from (select public.submit_customer_contract_cancellation(p_token, p_note) as result) as submission;
$$;
