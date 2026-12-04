-- Fix for 20261204050000: appending a bare string to the text[] of changes
-- was read as an array literal, so admin_incident_update failed whenever a
-- text field changed. Same function, using array_append.

create or replace function public.admin_incident_update(
  p_id uuid,
  p_expected_updated_at timestamptz,
  p_discovered_at timestamptz,
  p_classification text,
  p_data_owner text,
  p_affected_organization_ids uuid[],
  p_systems text,
  p_data_types text,
  p_ca_residents integer,
  p_law_enforcement_delay text,
  p_notice_decision text,
  p_tenants_notified_at timestamptz,
  p_residents_notified_at timestamptz,
  p_ag_sample_sent_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_row public.security_incidents;
  changes text[] := '{}';
begin
  if not (select private.is_platform_owner()) then
    raise exception using errcode = '42501', message = 'Only the platform owner can change an incident.';
  end if;
  select * into current_row from public.security_incidents where id = p_id for update;
  if current_row.id is null then
    raise exception using errcode = 'P0002', message = 'No such incident.';
  end if;
  if current_row.updated_at is distinct from p_expected_updated_at then
    raise exception using errcode = 'PT409', message = 'Someone else changed this incident. Reload and try again.';
  end if;
  if current_row.closed_at is not null then
    raise exception using errcode = '22023', message = 'This incident is closed. Add a timeline note instead.';
  end if;
  if p_discovered_at is null or p_discovered_at > now() + interval '5 minutes' then
    raise exception using errcode = '22023', message = 'Give when it was discovered (not in the future).';
  end if;
  if p_affected_organization_ids is not null and exists (
    select 1 from unnest(p_affected_organization_ids) as given(id)
    where not exists (select 1 from public.organizations o where o.id = given.id)
  ) then
    raise exception using errcode = 'P0002', message = 'One of the businesses doesn''t exist.';
  end if;

  if p_discovered_at is distinct from current_row.discovered_at then changes := array_append(changes, 'discovery time'::text); end if;
  if p_classification is distinct from current_row.classification then changes := array_append(changes, ('classification: ' || p_classification)::text); end if;
  if p_data_owner is distinct from current_row.data_owner then changes := array_append(changes, ('whose data: ' || p_data_owner)::text); end if;
  if coalesce(p_affected_organization_ids, '{}') is distinct from current_row.affected_organization_ids then changes := array_append(changes, 'affected businesses'::text); end if;
  if p_systems is distinct from current_row.systems then changes := array_append(changes, 'systems'::text); end if;
  if p_data_types is distinct from current_row.data_types then changes := array_append(changes, 'data types'::text); end if;
  if p_ca_residents is distinct from current_row.ca_residents then changes := array_append(changes, ('California residents: ' || coalesce(p_ca_residents::text, 'unknown'))::text); end if;
  if p_law_enforcement_delay is distinct from current_row.law_enforcement_delay then changes := array_append(changes, 'law-enforcement delay'::text); end if;
  if p_notice_decision is distinct from current_row.notice_decision then changes := array_append(changes, 'notification decision'::text); end if;
  if p_tenants_notified_at is distinct from current_row.tenants_notified_at then changes := array_append(changes, 'businesses told'::text); end if;
  if p_residents_notified_at is distinct from current_row.residents_notified_at then changes := array_append(changes, 'residents notified'::text); end if;
  if p_ag_sample_sent_at is distinct from current_row.ag_sample_sent_at then changes := array_append(changes, 'Attorney General sample sent'::text); end if;

  if array_length(changes, 1) is null then
    return;
  end if;

  update public.security_incidents set
    discovered_at = p_discovered_at,
    classification = p_classification,
    data_owner = p_data_owner,
    affected_organization_ids = coalesce(p_affected_organization_ids, '{}'),
    systems = left(nullif(btrim(coalesce(p_systems, '')), ''), 2000),
    data_types = left(nullif(btrim(coalesce(p_data_types, '')), ''), 2000),
    ca_residents = p_ca_residents,
    law_enforcement_delay = left(nullif(btrim(coalesce(p_law_enforcement_delay, '')), ''), 2000),
    notice_decision = left(nullif(btrim(coalesce(p_notice_decision, '')), ''), 4000),
    tenants_notified_at = p_tenants_notified_at,
    residents_notified_at = p_residents_notified_at,
    ag_sample_sent_at = p_ag_sample_sent_at,
    updated_at = now()
  where id = p_id;

  insert into public.security_incident_events (incident_id, actor, entry)
  values (p_id, (select auth.uid()), 'Updated ' || array_to_string(changes, ', ') || '.');
end;
$$;
revoke all on function public.admin_incident_update(uuid, timestamptz, timestamptz, text, text, uuid[], text, text, integer, text, text, timestamptz, timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_incident_update(uuid, timestamptz, timestamptz, text, text, uuid[], text, text, integer, text, text, timestamptz, timestamptz, timestamptz) to authenticated;
