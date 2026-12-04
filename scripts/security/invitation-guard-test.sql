-- Run on a disposable full replay:
--   scripts/security/replay-migrations.sh scripts/security/invitation-guard-test.sql
\set ON_ERROR_STOP 1
begin;

-- Collect every failed check so the baseline shows all differences in one run.
select set_config('invitation_test.failed', 'false', true);

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if coalesce(ok, false) then
    raise notice 'PASS: %', what;
  else
    raise warning 'FAIL: %', what;
    perform set_config('invitation_test.failed', 'true', true);
  end if;
end $$;

create function pg_temp.refused(statement text, what text, code text) returns void language plpgsql as $$
declare
  affected bigint;
begin
  begin
    execute statement;
    get diagnostics affected = row_count;
    -- Undo an unauthorized column change before checking the next fixture.
    raise exception using errcode = 'ZX001', message = format('statement was allowed (%s rows)', affected);
  exception when others then
    perform pg_temp.check(sqlstate = code, format('%s (SQLSTATE %s: %s)', what, sqlstate, sqlerrm));
  end;
end $$;

create function pg_temp.check_query(statement text, what text) returns void language plpgsql as $$
declare
  ok boolean;
begin
  execute statement into ok;
  perform pg_temp.check(ok, what);
exception when others then
  perform pg_temp.check(false, format('%s (SQLSTATE %s: %s)', what, sqlstate, sqlerrm));
end $$;

create function pg_temp.act_as(user_id uuid, jwt_role text default 'authenticated') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(user_id::text, ''), true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_id, 'role', jwt_role, 'aal', 'aal2')::text, true);
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

\set ann '10000000-0000-4000-8000-000000000001'
\set al  '10000000-0000-4000-8000-000000000002'
\set tom '10000000-0000-4000-8000-000000000003'
\set bea '10000000-0000-4000-8000-000000000004'
\set al2 '10000000-0000-4000-8000-000000000005'
\set dee '10000000-0000-4000-8000-000000000006'
\set cal '10000000-0000-4000-8000-000000000007'
\set org_a '20000000-0000-4000-8000-000000000001'
\set org_b '20000000-0000-4000-8000-000000000002'
\set inv_p '30000000-0000-4000-8000-000000000001'
\set inv_a '30000000-0000-4000-8000-000000000002'
\set inv_r '30000000-0000-4000-8000-000000000003'
\set inv_e '30000000-0000-4000-8000-000000000004'
\set inv_t '30000000-0000-4000-8000-000000000005'
\set inv_al '30000000-0000-4000-8000-000000000006'
\set token_p '40000000-0000-4000-8000-000000000001'
\set token_t '40000000-0000-4000-8000-000000000005'
\set token_al '40000000-0000-4000-8000-000000000006'

insert into auth.users (id, email, email_confirmed_at) values
  (:'ann', 'ann@example.test', now()),
  (:'al',  'al@example.test', now()),
  (:'tom', 'tom@example.test', now()),
  (:'bea', 'bea@example.test', now()),
  (:'al2', 'al2@example.test', now()),
  (:'dee', 'dee@example.test', now()),
  (:'cal', 'cal@example.test', now());

insert into public.organizations (id, name, slug, created_by) values
  (:'org_a', 'Invitation A', 'invitation-a', :'ann'),
  (:'org_b', 'Invitation B', 'invitation-b', :'bea');

insert into public.organization_members (organization_id, user_id, role) values
  (:'org_a', :'ann', 'owner'),
  (:'org_a', :'al', 'admin'),
  (:'org_a', :'tom', 'technician'),
  (:'org_b', :'bea', 'owner');

set local role authenticated;
select pg_temp.act_as(:'ann');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');

insert into public.organization_invitations
  (id, organization_id, email, role, invited_by, created_at, expires_at, token, accepted_at, accepted_by, revoked_at)
values
  (:'inv_p', :'org_a', 'dee@example.test', 'owner', :'ann', now() - interval '2 days', now() + interval '5 days', :'token_p', null, null, null),
  (:'inv_a', :'org_a', 'ann@example.test', 'owner', :'ann', now() - interval '2 days', now() + interval '5 days', gen_random_uuid(), now() - interval '1 day', :'ann', null),
  (:'inv_r', :'org_a', 'revoked@example.test', 'owner', :'ann', now() - interval '2 days', now() + interval '5 days', gen_random_uuid(), null, null, now() - interval '1 day'),
  (:'inv_e', :'org_a', 'expired@example.test', 'owner', :'ann', now() - interval '2 days', now() - interval '1 day', gen_random_uuid(), null, null, null),
  (:'inv_t', :'org_a', 'cal@example.test', 'technician', :'ann', now() - interval '2 days', now() + interval '5 days', :'token_t', null, null, null);
reset role;

set local role authenticated;
select pg_temp.act_as(:'al');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');
select pg_temp.refused(format($$update public.organization_invitations set email = 'al2@example.test' where id = %L$$, :'inv_p'), 'T1 admin cannot change a pending owner invitation email', '42501');
select pg_temp.refused(format($$update public.organization_invitations set accepted_at = null where id = %L$$, :'inv_a'), 'T2 admin cannot clear acceptance time', '42501');
select pg_temp.refused(format($$update public.organization_invitations set accepted_by = %2$L where id = %1$L$$, :'inv_a', :'al2'), 'T3 admin cannot change who accepted', '42501');
select pg_temp.refused(format($$update public.organization_invitations set revoked_at = null where id = %L$$, :'inv_r'), 'T4 admin cannot clear revocation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set expires_at = now() + interval '7 days' where id = %L$$, :'inv_e'), 'T5 admin cannot extend an expired owner invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set email = 'al2@example.test', accepted_at = null,
  revoked_at = null, expires_at = now() + interval '7 days' where id = %L$$, :'inv_a'), 'T6 admin cannot change multiple columns on an accepted owner invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set email = 'al2@example.test', accepted_at = null,
  revoked_at = null, expires_at = now() + interval '7 days' where id = %L$$, :'inv_r'), 'T6 admin cannot change multiple columns on a revoked owner invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set email = 'al2@example.test', accepted_at = null,
  revoked_at = null, expires_at = now() + interval '7 days' where id = %L$$, :'inv_e'), 'T6 admin cannot change multiple columns on an expired owner invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set organization_id = %2$L where id = %1$L$$, :'inv_p', :'org_b'), 'T7 admin cannot move an owner invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set organization_id = %2$L where id = %1$L$$, :'inv_t', :'org_b'), 'T7 admin cannot move a technician invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set token = gen_random_uuid() where id = %L$$, :'inv_p'), 'T8 admin cannot change the token on an owner invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set token = gen_random_uuid() where id = %L$$, :'inv_t'), 'T8 admin cannot change the token on a technician invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set role = 'admin' where id = %L$$, :'inv_p'), 'T9 admin cannot downgrade an owner invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set role = 'owner' where id = %L$$, :'inv_t'), 'T10 admin cannot upgrade a technician invitation', '42501');
select pg_temp.refused(format($$update public.organization_invitations set invited_by = %2$L where id = %1$L$$, :'inv_p', :'al'), 'T11 admin cannot change the inviter', '42501');
select pg_temp.refused(format($$update public.organization_invitations set created_at = now() where id = %L$$, :'inv_p'), 'T11 admin cannot change creation time', '42501');
savepoint revoke_only;
with changed as (
  update public.organization_invitations set revoked_at = now() where id = :'inv_p' returning id
)
select count(*) = 1 as revoke_only_ok from changed \gset
rollback to savepoint revoke_only;
select pg_temp.check(:'revoke_only_ok'::boolean, 'T12 admin can revoke a pending owner invitation');
select pg_temp.refused(format($$update public.organization_invitations set revoked_at = now(), expires_at = now() + interval '30 days' where id = %L$$, :'inv_p'), 'T13 admin cannot change the expiry while revoking', '42501');
select pg_temp.refused(format($$update public.organization_invitations set revoked_at = now() + interval '1 day' where id = %L$$, :'inv_r'), 'T14 admin cannot change an existing revocation time', '42501');
select pg_temp.refused(format($$update public.organization_invitations set accepted_at = now(), accepted_by = %2$L where id = %1$L$$, :'inv_p', :'al'), 'T20 admin cannot mark another person''s owner invitation accepted', '42501');

with changed as (
  update public.organization_invitations set email = 'cal2@example.test' where id = :'inv_t' returning id
)
select pg_temp.check(count(*) = 1, 'T16 admin can edit a technician invitation') from changed;

savepoint reinvite;
with changed as (
  update public.organization_invitations set revoked_at = now() where id = :'inv_p' returning id
)
select count(*) = 1 as revoked_one from changed \gset
with inserted as (
  insert into public.organization_invitations (organization_id, email, role, invited_by)
  values (:'org_a', 'dee@example.test', 'technician', :'al') returning id
)
select count(*) = 1 as replacement_created from inserted \gset
rollback to savepoint reinvite;
select pg_temp.check(:'revoked_one'::boolean and :'replacement_created'::boolean,
  'T22 admin can revoke an owner invitation and re-invite the same email as technician');

select pg_temp.refused('select token from public.organization_invitations',
  'T23 admin cannot read the token column', '42501');
select pg_temp.check(exists (
  select id, email, role, expires_at from public.organization_invitations where id = :'inv_t'
), 'T25 admin can read invitation details');
with inserted as (
  insert into public.organization_invitations (organization_id, email, role)
  values (:'org_a', 'x@example.test', 'technician') returning id, expires_at
)
select pg_temp.check(count(*) = 1 and bool_and(id is not null and expires_at is not null),
  'T26 admin can insert and return id and expiry') from inserted;
select pg_temp.refused(format($$insert into public.organization_invitations (organization_id, email, role)
  values (%L, 'returning-token@example.test', 'technician') returning token$$, :'org_a'),
  'T27 admin cannot insert and return the token', '42501');
select pg_temp.check_query(format('select public.organization_invitation_token(%L) = %L', :'inv_t', :'token_t'),
  'T28 admin can read the technician link through the RPC');
select pg_temp.check_query(format('select public.organization_invitation_token(%L) is null', :'inv_p'),
  'T29 admin cannot read the owner link through the RPC');
reset role;

set local role authenticated;
select pg_temp.act_as(:'ann');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');
savepoint owner_email;
with changed as (
  update public.organization_invitations set email = 'al2@example.test' where id = :'inv_p' returning id
)
select count(*) = 1 as owner_email_ok from changed \gset
rollback to savepoint owner_email;
select pg_temp.check(:'owner_email_ok'::boolean, 'T15 owner can change the pending owner invitation email');
savepoint owner_expiry;
with changed as (
  update public.organization_invitations set expires_at = now() + interval '7 days' where id = :'inv_e' returning id
)
select count(*) = 1 as owner_expiry_ok from changed \gset
rollback to savepoint owner_expiry;
select pg_temp.check(:'owner_expiry_ok'::boolean, 'T15 owner can extend an expired owner invitation');
savepoint owner_role;
with changed as (
  update public.organization_invitations set role = 'admin' where id = :'inv_p' returning id
)
select count(*) = 1 as owner_role_ok from changed \gset
rollback to savepoint owner_role;
select pg_temp.check(:'owner_role_ok'::boolean, 'T15 owner can downgrade an owner invitation');
select pg_temp.refused('select token from public.organization_invitations',
  'T24 owner cannot read the token column', '42501');
select pg_temp.check_query(format('select public.organization_invitation_token(%L) = %L', :'inv_p', :'token_p'),
  'T30 owner can read the owner link through the RPC');
insert into public.organization_invitations (id, organization_id, email, role, invited_by, token)
values (:'inv_al', :'org_a', 'al@example.test', 'owner', :'ann', :'token_al');
reset role;

set local role authenticated;
select pg_temp.act_as(:'al2');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');
select pg_temp.check_query(format('select public.accept_organization_invitation(%L) = %L', :'token_p', 'wrong_email'),
  'T17 another account gets wrong_email');
select pg_temp.check(not exists (
  select 1 from public.organization_members where organization_id = :'org_a' and user_id = :'al2'
), 'T17 the other account has no membership');
reset role;

set local role authenticated;
select pg_temp.act_as(:'dee');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');
select pg_temp.check_query(format('select public.accept_organization_invitation(%L) = %L', :'token_p', 'joined'),
  'T18 the intended invitee can accept');
select pg_temp.check((
  select role = 'owner' from public.organization_members where organization_id = :'org_a' and user_id = :'dee'
), 'T18 the intended invitee becomes owner');
select pg_temp.check((
  select accepted_by = :'dee' from public.organization_invitations where id = :'inv_p'
), 'T18 acceptance records the intended invitee');
reset role;

set local role authenticated;
select pg_temp.act_as(:'al');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');
select pg_temp.check_query(format('select public.accept_organization_invitation(%L) = %L', :'token_al', 'joined'),
  'T19 an existing admin can accept an owner invitation addressed to them');
select pg_temp.check((
  select role = 'admin' from public.organization_members where organization_id = :'org_a' and user_id = :'al'
), 'T19 the existing admin keeps that role');
reset role;

set local role service_role;
select pg_temp.act_as(null, 'service_role');
select pg_temp.check(current_user = 'service_role' and auth.uid() is null
  and (select rolbypassrls from pg_roles where rolname = current_user), 'running as service_role without a user');
with changed as (
  update public.organization_invitations
  set email = 'updated@example.test', expires_at = now() + interval '7 days'
  where id = :'inv_e' returning email, expires_at
)
select pg_temp.check(count(*) = 1 and bool_and(email = 'updated@example.test' and expires_at > now()),
  'T21 service role can change an expired owner invitation') from changed;
reset role;

set local role authenticated;
select pg_temp.act_as(:'tom');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');
select pg_temp.check_query(format('select public.organization_invitation_token(%L) is null', :'inv_t'),
  'T31 technician cannot read the technician link through the RPC');
reset role;

set local role authenticated;
select pg_temp.act_as(:'bea');
select pg_temp.check(current_user = 'authenticated' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as authenticated, RLS on');
select pg_temp.check_query(format('select public.organization_invitation_token(%L) is null', :'inv_t'),
  'T31 another business owner cannot read the technician link through the RPC');
reset role;

set local role anon;
select pg_temp.act_as(null, 'anon');
select pg_temp.check(current_user = 'anon' and not (select rolbypassrls from pg_roles where rolname = current_user), 'running as anon, RLS on');
select pg_temp.refused('select id from public.organization_invitations',
  'T32 anon cannot read invitations', '42501');
select pg_temp.check_query($$select not has_function_privilege('anon', 'public.organization_invitation_token(uuid)', 'execute')$$,
  'T32 anon cannot execute the token RPC');
reset role;

select pg_temp.check(
  not has_column_privilege('authenticated', 'public.organization_invitations', 'token', 'SELECT')
  and has_column_privilege('authenticated', 'public.organization_invitations', 'email', 'SELECT'),
  'T33 authenticated can read email but has no column privilege for token');

select current_setting('invitation_test.failed') as invitation_checks_failed \gset
rollback;
\if :invitation_checks_failed
do $$ begin raise exception 'Invitation guard checks failed'; end $$;
\else
\echo ALL INVITATION GUARD CHECKS PASSED
\endif
