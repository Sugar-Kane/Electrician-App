-- The customer approves an estimate from its link (Adam's decision, 2026-12-29).
--
-- The estimate page only showed the price, so a job's progress could not tell
-- an estimate that was sent from one the customer agreed to. The customer now
-- taps "Approve estimate" on the page their link opens. Approval is agreement
-- to the price, not the contract: the signed home improvement contract is still
-- what lets the work go ahead.
--
-- Reached by the same unguessable token as get_estimate_by_link. Only the
-- current, sent, unexpired estimate can be approved; a second tap changes
-- nothing. The business sees it on the job's timeline.

alter table public.estimates
  add column if not exists approved_at timestamptz;

create or replace function public.approve_estimate_by_link(p_token uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target record;
begin
  select estimate.id, estimate.organization_id, estimate.job_id, estimate.status,
         estimate.expires_at, estimate.estimate_number, job.customer_id
    into target
    from public.estimates as estimate
    join public.organizations as organization on organization.id = estimate.organization_id
    left join public.jobs as job on job.id = estimate.job_id
   where estimate.preview_token = p_token
     and organization.archived_at is null
   for update of estimate;

  if not found then
    return 'not_found';
  end if;
  if target.status = 'approved' then
    return 'approved';
  end if;
  if target.status <> 'sent' then
    return 'unavailable';
  end if;
  if target.expires_at is not null and target.expires_at < now() then
    return 'lapsed';
  end if;

  update public.estimates
     set status = 'approved', approved_at = now(), updated_at = now()
   where id = target.id;

  insert into public.activity_events
    (organization_id, event_type, label, customer_id, job_id, entity_type, entity_id, metadata)
  values
    (target.organization_id, 'estimate.approved', 'Customer approved EST-' || target.estimate_number,
     target.customer_id, target.job_id,
     case when target.job_id is not null then 'job' when target.customer_id is not null then 'customer' end,
     coalesce(target.job_id, target.customer_id),
     jsonb_build_object('estimate_id', target.id, 'source', 'customer_link'));

  return 'approved';
end;
$function$;

revoke all on function public.approve_estimate_by_link(uuid) from public;
grant execute on function public.approve_estimate_by_link(uuid) to anon, authenticated;
