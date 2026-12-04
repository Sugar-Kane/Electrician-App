-- P1-2: an impersonation membership stops counting the moment its session
-- ends or expires, whether or not anything has swept it yet.

create or replace function private.is_org_member(target_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.organization_members membership
      where membership.organization_id = target_organization_id
        and membership.user_id = (select auth.uid())
        and (membership.impersonation_session_id is null
             or exists (
               select 1 from public.impersonation_sessions session
               where session.id = membership.impersonation_session_id
                 and session.ended_at is null
                 and session.expires_at > pg_catalog.now()))
    );
$$;

create or replace function private.is_org_admin(target_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.organization_members membership
      where membership.organization_id = target_organization_id
        and membership.user_id = (select auth.uid())
        and membership.role in ('owner', 'admin')
        and (membership.impersonation_session_id is null
             or exists (
               select 1 from public.impersonation_sessions session
               where session.id = membership.impersonation_session_id
                 and session.ended_at is null
                 and session.expires_at > pg_catalog.now()))
    );
$$;

-- can_manage_members: identical to 20260803161114:284-306 plus the same
-- liveness clause on the membership branch. The created_by branch is left
-- exactly as it is (P2-1 is a separate finding).
create or replace function private.can_manage_members(target_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and (
      exists (
        select 1 from public.organizations organization
        where organization.id = target_organization_id
          and organization.created_by = (select auth.uid())
      )
      or exists (
        select 1 from public.organization_members membership
        where membership.organization_id = target_organization_id
          and membership.user_id = (select auth.uid())
          and membership.role in ('owner', 'admin')
          and (membership.impersonation_session_id is null
               or exists (
                 select 1 from public.impersonation_sessions session
                 where session.id = membership.impersonation_session_id
                   and session.ended_at is null
                   and session.expires_at > pg_catalog.now()))
      )
    );
$$;

-- can_edit_billing: identical to 20261111020000:16-31 plus the liveness clause.
create or replace function private.can_edit_billing(target_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.organization_members as membership
      join public.organizations as organization on organization.id = membership.organization_id
      where membership.organization_id = target_organization_id
        and membership.user_id = (select auth.uid())
        and (membership.role <> 'technician' or organization.technicians_can_edit_billing)
        and (membership.impersonation_session_id is null
             or exists (
               select 1 from public.impersonation_sessions session
               where session.id = membership.impersonation_session_id
                 and session.ended_at is null
                 and session.expires_at > pg_catalog.now()))
    );
$$;

create or replace function public.sweep_expired_impersonations()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  swept integer := 0;
  entry record;
begin
  for entry in
    select id, admin_user_id, organization_id, expires_at
    from public.impersonation_sessions
    where ended_at is null and expires_at <= pg_catalog.now()
    for update skip locked
  loop
    delete from public.organization_members where impersonation_session_id = entry.id;
    update public.impersonation_sessions set ended_at = pg_catalog.now() where id = entry.id;
    -- record_admin_action() stamps auth.uid(), which is null under pg_cron and
    -- admin_user_id is NOT NULL (20260810050000:67), so write the row directly
    -- and attribute it to the admin whose session ended.
    insert into public.platform_admin_audit (admin_user_id, action, organization_id, detail)
    values (entry.admin_user_id, 'impersonation.ended', entry.organization_id,
            jsonb_build_object('session', entry.id, 'ended_by', 'expiry_sweep',
                               'expired_at', entry.expires_at));
    swept := swept + 1;
  end loop;
  return swept;
end;
$$;
-- Grants unchanged (20260811010000:231-232): authenticated, service_role; not anon/public.

create extension if not exists pg_cron with schema pg_catalog;

-- Every minute. The helpers above already refuse an expired grant; this
-- removes the row, closes the session and writes the audit event.
-- To stop it: select cron.unschedule('volteira-impersonation-sweep');
do $$
begin
  if exists (select 1 from cron.job where jobname = 'volteira-impersonation-sweep') then
    perform cron.unschedule('volteira-impersonation-sweep');
  end if;
  perform cron.schedule(
    'volteira-impersonation-sweep',
    '* * * * *',
    $cron$ select public.sweep_expired_impersonations() $cron$
  );
end;
$$;

select public.sweep_expired_impersonations();
