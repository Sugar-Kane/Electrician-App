-- The customer asks for changes to an estimate from its link, with a message
-- (Adam's request, 2026-12-29). Beside "Approve estimate", the page their link
-- opens has "Request changes": they type what they want changed, and the
-- business sees it on the job and on its timeline.
--
-- The estimate stays sent: the business answers by sending a new one, which
-- replaces this link as before, or the customer approves it after all. A new
-- request replaces the last message, and each is written to the timeline.

alter table public.estimates
  add column if not exists changes_requested_at timestamptz,
  add column if not exists change_request_message text;

alter table public.estimates
  drop constraint if exists estimates_change_request_message_length;
alter table public.estimates
  add constraint estimates_change_request_message_length
  check (change_request_message is null or char_length(change_request_message) between 1 and 1000);

create or replace function public.request_estimate_changes_by_link(p_token uuid, p_message text)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target record;
  message text := btrim(coalesce(p_message, ''));
begin
  if message = '' then
    return 'empty';
  end if;
  if char_length(message) > 1000 then
    return 'too_long';
  end if;

  select estimate.id, estimate.organization_id, estimate.job_id, estimate.status,
         estimate.expires_at, estimate.estimate_number, estimate.change_request_message,
         estimate.changes_requested_at, job.customer_id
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
  -- The same message again within a minute is a double tap, not a new request.
  if target.change_request_message = message and target.changes_requested_at > now() - interval '1 minute' then
    return 'requested';
  end if;

  update public.estimates
     set changes_requested_at = now(), change_request_message = message, updated_at = now()
   where id = target.id;

  insert into public.activity_events
    (organization_id, event_type, label, customer_id, job_id, entity_type, entity_id, metadata)
  values
    (target.organization_id, 'estimate.changes_requested', 'Customer asked for changes to EST-' || target.estimate_number,
     target.customer_id, target.job_id,
     case when target.job_id is not null then 'job' when target.customer_id is not null then 'customer' end,
     coalesce(target.job_id, target.customer_id),
     jsonb_build_object('estimate_id', target.id, 'source', 'customer_link', 'note', message));

  return 'requested';
end;
$function$;

revoke all on function public.request_estimate_changes_by_link(uuid, text) from public;
grant execute on function public.request_estimate_changes_by_link(uuid, text) to anon, authenticated;
