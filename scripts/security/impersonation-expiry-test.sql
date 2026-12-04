-- Run against a disposable local database on the full schema:
--   scripts/security/replay-migrations.sh scripts/security/impersonation-expiry-test.sql
-- Fixtures and clock changes use the database owner. Access checks use the API roles.
\set ON_ERROR_STOP 1
begin;

-- Keep checking after a failed assertion so a baseline run reports every regression.
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if coalesce(ok, false) then
    raise notice 'PASS: %', what;
  else
    raise warning 'FAIL: %', what;
    perform set_config('test.impersonation_failed', 'true', true);
  end if;
end $$;

create function pg_temp.act_as(user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(user_id::text, ''), true);
  perform set_config('request.jwt.claims',
    case when user_id is null then '{}' else jsonb_build_object('sub', user_id, 'aal', 'aal2')::text end,
    true);
end $$;

-- This helper runs with the caller's privileges and checks each path independently.
create function pg_temp.check_no_access(org_id uuid, test_id text) returns void language plpgsql as $$
declare
  changed integer;
  insert_refused boolean := false;
begin
  perform pg_temp.check(not private.is_org_member(org_id), test_id || ' member helper denies access');
  perform pg_temp.check(not private.is_org_admin(org_id), test_id || ' admin helper denies access');
  perform pg_temp.check(not private.can_manage_members(org_id), test_id || ' member management is denied');
  perform pg_temp.check(not private.can_edit_billing(org_id), test_id || ' billing edits are denied');
  perform pg_temp.check(not exists (select 1 from public.customers where organization_id = org_id),
    test_id || ' customers are hidden');
  perform pg_temp.check(not exists (select 1 from public.contracts where organization_id = org_id),
    test_id || ' contracts are hidden');
  perform pg_temp.check(not exists (select 1 from public.supplier_orders where organization_id = org_id),
    test_id || ' supplier orders are hidden');
  perform pg_temp.check(not exists (select 1 from public.organization_members where organization_id = org_id),
    test_id || ' memberships are hidden');
  begin
    insert into public.customers (organization_id, first_name) values (org_id, 'Refused');
    -- Roll back even an unexpectedly successful insert so it cannot affect later checks.
    raise sqlstate 'PT001';
  exception
    when insufficient_privilege then insert_refused := true;
    when sqlstate 'PT001' then null;
  end;
  perform pg_temp.check(insert_refused, test_id || ' customer insert is refused');
  update public.customers set first_name = first_name where organization_id = org_id;
  get diagnostics changed = row_count;
  perform pg_temp.check(changed = 0, test_id || ' customer update changes zero rows');
  perform pg_temp.check(not exists (select 1 from public.my_impersonation()),
    test_id || ' my_impersonation is empty');
end $$;

grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

\set ann 'a0000000-0000-4000-8000-00000000000a'
\set bea 'b0000000-0000-4000-8000-00000000000b'
\set admin_p 'c0000000-0000-4000-8000-00000000000c'
\set admin_q 'd0000000-0000-4000-8000-00000000000d'
\set org_a 'a1000000-0000-4000-8000-00000000000a'
\set org_b 'b1000000-0000-4000-8000-00000000000b'
\set customer_a 'a2000000-0000-4000-8000-00000000000a'
\set job_a 'a3000000-0000-4000-8000-00000000000a'

insert into auth.users (id, email) values
  (:'ann', 'ann@example.test'), (:'bea', 'bea@example.test'),
  (:'admin_p', 'p@example.test'), (:'admin_q', 'q@example.test');
insert into public.platform_admins (user_id, role) values (:'admin_p', 'owner'), (:'admin_q', 'owner');
insert into public.organizations (id, name, slug, created_by) values
  (:'org_a', 'Expiry A', 'expiry-a', :'ann'), (:'org_b', 'Expiry B', 'expiry-b', :'bea');
insert into public.organization_members (organization_id, user_id, role) values
  (:'org_a', :'ann', 'owner'), (:'org_b', :'bea', 'owner'), (:'org_a', :'admin_q', 'admin');
insert into public.customers (id, organization_id, first_name) values (:'customer_a', :'org_a', 'Ann');
insert into public.jobs (id, organization_id, job_number, customer_id) values
  (:'job_a', :'org_a', 9001, :'customer_a');
insert into public.contracts (organization_id, job_id, body) values (:'org_a', :'job_a', 'Test contract');
insert into public.supplier_orders (organization_id, job_id, supplier) values (:'org_a', :'job_a', 'lowes');

set local role authenticated;
do $$
begin
  if current_user <> 'authenticated' or
     (select rolsuper or rolbypassrls from pg_roles where rolname = current_user) then
    raise exception 'Access checks require the real authenticated role without BYPASSRLS';
  end if;
end $$;
select pg_temp.act_as(:'admin_p');

-- E1–E2: beginning a session grants temporary access while the session is live.
select public.admin_begin_impersonation(:'org_a', 'support ticket 123') as session_a \gset
select pg_temp.check((select count(*) from public.organization_members
  where organization_id = :'org_a' and user_id = :'admin_p'
    and impersonation_session_id = :'session_a') = 1, 'E1 begin grants one session membership');
select pg_temp.check(
  private.is_org_member(:'org_a') and private.is_org_admin(:'org_a')
  and private.can_manage_members(:'org_a') and private.can_edit_billing(:'org_a')
  and exists (select 1 from public.customers where organization_id = :'org_a')
  and exists (select 1 from public.my_impersonation() where organization_id = :'org_a'),
  'E2 live session grants access and appears in my_impersonation');
reset role;

-- E3–E4: test expiry and an ended session whose membership still exists.
update public.impersonation_sessions set expires_at = now() - interval '1 second' where id = :'session_a';
set local role authenticated;
select pg_temp.check_no_access(:'org_a', 'E3 expired session:');
reset role;

update public.impersonation_sessions set expires_at = now() + interval '1 hour', ended_at = now()
where id = :'session_a';
set local role authenticated;
select pg_temp.check_no_access(:'org_a', 'E4 ended session:');
reset role;

-- E5: Ann's permanent membership continues to authorize her reads and writes.
set local role authenticated;
select pg_temp.act_as(:'ann');
select pg_temp.check(
  private.is_org_member(:'org_a') and private.is_org_admin(:'org_a')
  and private.can_manage_members(:'org_a') and private.can_edit_billing(:'org_a')
  and exists (select 1 from public.customers where id = :'customer_a'),
  'E5 permanent owner membership still grants access');
with inserted as (
  insert into public.customers (organization_id, first_name) values (:'org_a', 'New customer') returning id
)
select pg_temp.check((select count(*) from inserted) = 1, 'E5 permanent owner can insert');
with updated as (
  update public.customers set first_name = 'Anne' where id = :'customer_a' returning id
)
select pg_temp.check((select count(*) from updated) = 1, 'E5 permanent owner can update');
reset role;

-- E6: Q already belongs to A and the session never grants a membership.
set local role authenticated;
select pg_temp.act_as(:'admin_q');
select public.admin_begin_impersonation(:'org_a', 'already a member') as session_q \gset
reset role;
update public.impersonation_sessions set expires_at = now() - interval '1 second' where id = :'session_q';
set local role authenticated;
select pg_temp.check(
  exists (select 1 from public.impersonation_sessions where id = :'session_q' and not granted_membership)
  and (select count(*) from public.organization_members
    where organization_id = :'org_a' and user_id = :'admin_q' and impersonation_session_id is null) = 1
  and private.is_org_member(:'org_a'), 'E6 expiry preserves a real membership');
reset role;

-- E7: P opens B while A's ended row remains. Then make A expired and unended
-- to simulate a stale grant alongside B for the sweep tests.
set local role authenticated;
select pg_temp.act_as(:'admin_p');
select public.admin_begin_impersonation(:'org_b', 'support ticket 456') as session_b \gset
reset role;
update public.impersonation_sessions set expires_at = now() - interval '1 second', ended_at = null
where id = :'session_a';
set local role authenticated;
select pg_temp.check(
  private.is_org_member(:'org_b') and not private.is_org_member(:'org_a')
  and exists (select 1 from public.my_impersonation() where organization_id = :'org_b')
  and not exists (select 1 from public.customers where organization_id = :'org_a'),
  'E7 live B access coexists with denied stale A access');
reset role;

-- E8–E10: cron has no JWT. Both expired sessions close, with A's temporary
-- grant deleted and audited. Q's permanent membership and B's live grant stay.
select pg_temp.act_as(null);
select pg_temp.check(auth.uid() is null, 'sweep runs without a JWT');
select count(*) as expired_count from public.impersonation_sessions
where ended_at is null and expires_at <= now() \gset
select pg_temp.check(public.sweep_expired_impersonations() = :expired_count, 'E8 sweep counts expired sessions');
select pg_temp.check(
  not exists (select 1 from public.organization_members where impersonation_session_id = :'session_a')
  and exists (select 1 from public.impersonation_sessions where id = :'session_a' and ended_at is not null),
  'E8 sweep deletes the stale grant and closes A');
select pg_temp.check((select count(*) from public.platform_admin_audit audit
  join public.impersonation_sessions session on session.id = :'session_a'
  where audit.action = 'impersonation.ended' and audit.admin_user_id = :'admin_p'
    and audit.organization_id = :'org_a' and audit.detail->>'session' = session.id::text
    and audit.detail->>'ended_by' = 'expiry_sweep'
    and (audit.detail->>'expired_at')::timestamptz = session.expires_at) = 1,
  'E8 sweep writes one expiry audit event attributed to P');

select count(*) as ended_audits from public.platform_admin_audit where action = 'impersonation.ended' \gset
select pg_temp.check(public.sweep_expired_impersonations() = 0, 'E9 repeat sweep returns zero');
select pg_temp.check((select count(*) from public.platform_admin_audit where action = 'impersonation.ended')
  = :ended_audits, 'E9 repeat sweep writes no extra audit events');

select pg_temp.check(
  exists (select 1 from public.impersonation_sessions where id = :'session_b' and ended_at is null
    and expires_at > now())
  and exists (select 1 from public.organization_members where impersonation_session_id = :'session_b'),
  'E10 sweep leaves B live and retains its grant');

-- E11–E12: sign-out can close an already expired session and is safe for Ann.
update public.impersonation_sessions set expires_at = now() - interval '1 second' where id = :'session_b';
set local role authenticated;
select pg_temp.act_as(:'admin_p');
select pg_temp.check(public.admin_end_impersonation() = 1, 'E11 sign-out RPC closes an expired session');
reset role;
select pg_temp.check(
  not exists (select 1 from public.organization_members where impersonation_session_id = :'session_b')
  and exists (select 1 from public.impersonation_sessions where id = :'session_b' and ended_at is not null)
  and (select count(*) from public.platform_admin_audit where action = 'impersonation.ended'
    and admin_user_id = :'admin_p' and organization_id = :'org_b' and detail->>'session' = :'session_b') = 1,
  'E11 sign-out removes the grant, ends the session and audits P');
set local role authenticated;
select pg_temp.act_as(:'ann');
select pg_temp.check(public.admin_end_impersonation() = 0, 'E12 sign-out RPC is a no-op for Ann');
reset role;

-- E13–E15: permissions and registration, including an exact rerun of Part C.
select pg_temp.act_as(null);
set local role anon;
select pg_temp.check(not has_function_privilege('anon', 'public.sweep_expired_impersonations()', 'execute'),
  'E13 anon cannot execute the sweep');
reset role;

select pg_temp.check((select count(*) from cron.job where jobname = 'volteira-impersonation-sweep') = 1
  and exists (select 1 from cron.job where jobname = 'volteira-impersonation-sweep'
    and schedule = '* * * * *' and command like '%sweep_expired_impersonations%'),
  'E14 exactly one sweep job is registered every minute');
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
select pg_temp.check((select count(*) from cron.job where jobname = 'volteira-impersonation-sweep') = 1
  and exists (select 1 from cron.job where jobname = 'volteira-impersonation-sweep'
    and schedule = '* * * * *' and command like '%sweep_expired_impersonations%'),
  'E15 rescheduling leaves exactly one sweep job');

-- E16: begin closes an expired session before granting a replacement in A.
set local role authenticated;
select pg_temp.act_as(:'admin_p');
select public.admin_begin_impersonation(:'org_a', 'support ticket 789') as old_session \gset
reset role;
update public.impersonation_sessions set expires_at = now() - interval '1 second' where id = :'old_session';
set local role authenticated;
select public.admin_begin_impersonation(:'org_a', 'support ticket 789') as new_session \gset
select pg_temp.check(
  exists (select 1 from public.impersonation_sessions where id = :'old_session' and ended_at is not null)
  and (select count(*) from public.impersonation_sessions
    where admin_user_id = :'admin_p' and ended_at is null and expires_at > now()) = 1
  and exists (select 1 from public.my_impersonation() where session_id = :'new_session')
  and (select count(*) from public.organization_members
    where organization_id = :'org_a' and user_id = :'admin_p' and impersonation_session_id = :'new_session') = 1,
  'E16 restarting A closes the expired session and leaves one live grant');
reset role;

do $$
begin
  if current_setting('test.impersonation_failed', true) = 'true' then
    raise exception 'Impersonation expiry assertions failed';
  end if;
end $$;
rollback;
