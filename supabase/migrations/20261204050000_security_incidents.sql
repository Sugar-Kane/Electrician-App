-- Security incidents and breach notification tracking (compliance spec §26,
-- docs/security/INCIDENT-RESPONSE-PLAN.md). Volteira's own record of each
-- incident: when it was discovered (which starts the clocks), what kind it is,
-- whose data, the notification decision and dates, and an append-only
-- timeline. Platform staff can read it; only the platform owner changes it,
-- through the functions below, each of which writes a timeline entry.
-- Tenants never see this table. Don't put personal information in it.

create table if not exists public.security_incidents (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  title text not null check (char_length(btrim(title)) between 3 and 200),
  declared_by uuid references auth.users(id) on delete set null,
  declared_at timestamptz not null default now(),
  discovered_at timestamptz not null,
  discovery_method text check (discovery_method is null or char_length(discovery_method) <= 1000),
  classification text not null default 'suspected'
    check (classification in ('suspected', 'confirmed_breach', 'not_a_breach')),
  data_owner text not null default 'tenant' check (data_owner in ('tenant', 'volteira', 'both')),
  affected_organization_ids uuid[] not null default '{}',
  systems text check (systems is null or char_length(systems) <= 2000),
  data_types text check (data_types is null or char_length(data_types) <= 2000),
  ca_residents integer check (ca_residents is null or ca_residents >= 0),
  law_enforcement_delay text check (law_enforcement_delay is null or char_length(law_enforcement_delay) <= 2000),
  notice_decision text check (notice_decision is null or char_length(notice_decision) <= 4000),
  tenants_notified_at timestamptz,
  residents_notified_at timestamptz,
  ag_sample_sent_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.security_incident_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.security_incidents(id) on delete restrict,
  at timestamptz not null default now(),
  actor uuid references auth.users(id) on delete set null,
  entry text not null check (char_length(btrim(entry)) between 1 and 4000)
);

create index if not exists security_incident_events_incident_idx on public.security_incident_events (incident_id, at);
create index if not exists security_incident_events_actor_idx on public.security_incident_events (actor);
create index if not exists security_incidents_declared_by_idx on public.security_incidents (declared_by);

alter table public.security_incidents enable row level security;
alter table public.security_incident_events enable row level security;

drop policy if exists "Platform staff can read incidents" on public.security_incidents;
create policy "Platform staff can read incidents"
  on public.security_incidents for select to authenticated
  using ((select private.is_platform_admin()));

drop policy if exists "Platform staff can read incident timelines" on public.security_incident_events;
create policy "Platform staff can read incident timelines"
  on public.security_incident_events for select to authenticated
  using ((select private.is_platform_admin()));

revoke insert, update, delete, truncate on public.security_incidents, public.security_incident_events from public, anon, authenticated;
grant select on public.security_incidents, public.security_incident_events to authenticated;
grant select, insert, update on public.security_incidents, public.security_incident_events to service_role;

-- The timeline is append-only, for everyone.
create or replace function private.incident_timeline_append_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'An incident timeline entry is kept as written.' using errcode = '42501';
end;
$$;
revoke all on function private.incident_timeline_append_only() from public, anon, authenticated;
drop trigger if exists incident_timeline_append_only on public.security_incident_events;
create trigger incident_timeline_append_only before update or delete on public.security_incident_events
for each row execute function private.incident_timeline_append_only();

create or replace function private.incident_no_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'An incident is kept as a record. Close it instead.' using errcode = '42501';
end;
$$;
revoke all on function private.incident_no_delete() from public, anon, authenticated;
drop trigger if exists incident_no_delete on public.security_incidents;
create trigger incident_no_delete before delete on public.security_incidents
for each row execute function private.incident_no_delete();

create or replace function public.admin_incident_declare(p_title text, p_discovered_at timestamptz, p_discovery_method text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  declared uuid;
begin
  if not (select private.is_platform_owner()) then
    raise exception using errcode = '42501', message = 'Only the platform owner can declare an incident.';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) < 3 then
    raise exception using errcode = '22023', message = 'Give the incident a short title.';
  end if;
  if p_discovered_at is null or p_discovered_at > now() + interval '5 minutes' then
    raise exception using errcode = '22023', message = 'Give when it was discovered (not in the future).';
  end if;
  insert into public.security_incidents (title, declared_by, discovered_at, discovery_method)
  values (left(btrim(p_title), 200), (select auth.uid()), p_discovered_at, left(nullif(btrim(coalesce(p_discovery_method, '')), ''), 1000))
  returning id into declared;
  insert into public.security_incident_events (incident_id, actor, entry)
  values (declared, (select auth.uid()), 'Incident declared. Discovered ' || to_char(p_discovered_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC.');
  return declared;
end;
$$;
revoke all on function public.admin_incident_declare(text, timestamptz, text) from public, anon;
grant execute on function public.admin_incident_declare(text, timestamptz, text) to authenticated;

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

  if p_discovered_at is distinct from current_row.discovered_at then changes := changes || 'discovery time'; end if;
  if p_classification is distinct from current_row.classification then changes := changes || ('classification: ' || p_classification); end if;
  if p_data_owner is distinct from current_row.data_owner then changes := changes || ('whose data: ' || p_data_owner); end if;
  if coalesce(p_affected_organization_ids, '{}') is distinct from current_row.affected_organization_ids then changes := changes || 'affected businesses'; end if;
  if p_systems is distinct from current_row.systems then changes := changes || 'systems'; end if;
  if p_data_types is distinct from current_row.data_types then changes := changes || 'data types'; end if;
  if p_ca_residents is distinct from current_row.ca_residents then changes := changes || ('California residents: ' || coalesce(p_ca_residents::text, 'unknown')); end if;
  if p_law_enforcement_delay is distinct from current_row.law_enforcement_delay then changes := changes || 'law-enforcement delay'; end if;
  if p_notice_decision is distinct from current_row.notice_decision then changes := changes || 'notification decision'; end if;
  if p_tenants_notified_at is distinct from current_row.tenants_notified_at then changes := changes || 'businesses told'; end if;
  if p_residents_notified_at is distinct from current_row.residents_notified_at then changes := changes || 'residents notified'; end if;
  if p_ag_sample_sent_at is distinct from current_row.ag_sample_sent_at then changes := changes || 'Attorney General sample sent'; end if;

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

create or replace function public.admin_incident_note(p_id uuid, p_entry text, p_close boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_owner()) then
    raise exception using errcode = '42501', message = 'Only the platform owner can add to an incident.';
  end if;
  if char_length(btrim(coalesce(p_entry, ''))) < 1 then
    raise exception using errcode = '22023', message = 'Write what happened.';
  end if;
  if not exists (select 1 from public.security_incidents where id = p_id) then
    raise exception using errcode = 'P0002', message = 'No such incident.';
  end if;
  insert into public.security_incident_events (incident_id, actor, entry)
  values (p_id, (select auth.uid()), left(btrim(p_entry), 4000) || case when p_close then ' (Incident closed.)' else '' end);
  if p_close then
    update public.security_incidents set closed_at = now(), updated_at = now() where id = p_id and closed_at is null;
  end if;
end;
$$;
revoke all on function public.admin_incident_note(uuid, text, boolean) from public, anon;
grant execute on function public.admin_incident_note(uuid, text, boolean) to authenticated;
