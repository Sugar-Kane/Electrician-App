-- Two-step sign-in is optional (Adam's decision, 2026-12-09). Removes the
-- deadline 20261126070000_platform_admin_mfa set: from 2026-12-10 08:00 UTC a
-- platform admin's session would have counted only at aal2. A platform admin
-- is now simply someone listed in platform_admins, as before that migration.
-- Anyone who has set up two-step sign-in is still asked for the code at
-- sign-in by the app (src/lib/mfa-policy.ts).

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select auth.uid()) is not null
    and exists (
      select 1 from public.platform_admins as admin
      where admin.user_id = (select auth.uid())
    );
$function$;
