-- P1-1: an admin could rewrite an owner invitation's address or status and
-- accept it, because the guard only looked at INSERT and at role changes.
-- Now any change to an owner invitation needs an owner (can_grant_owner),
-- except cancelling it (revoke-only) and the invitee accepting it.

create or replace function private.guard_owner_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  caller_email text;
  only_revoked boolean;
  only_accepted boolean;
begin
  -- Service role, workers and migrations: unchanged (same stance as
  -- guard_owner_membership; can_grant_owner is also true for them).
  if caller is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role = 'owner' and not (select private.can_grant_owner(new.organization_id)) then
      raise exception using errcode = '42501', message = 'Only an owner can invite an owner.';
    end if;
    return new;
  end if;

  -- UPDATE. Identity columns never change for a signed-in caller, on any invitation.
  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.token is distinct from old.token then
    raise exception using errcode = '42501', message = 'An invitation cannot be moved or re-keyed.';
  end if;

  if (old.role = 'owner' or new.role = 'owner')
     and not (select private.can_grant_owner(old.organization_id)) then

    -- Revoke-only: cancelling a live invitation, nothing else touched.
    only_revoked :=
          old.revoked_at is null and new.revoked_at is not null
      and new.role        is not distinct from old.role
      and new.email       is not distinct from old.email
      and new.expires_at  is not distinct from old.expires_at
      and new.accepted_at is not distinct from old.accepted_at
      and new.accepted_by is not distinct from old.accepted_by
      and new.invited_by  is not distinct from old.invited_by
      and new.created_at  is not distinct from old.created_at;

    -- Self-acceptance: exactly what accept_organization_invitation writes,
    -- by the person the invitation was sent to, while it is still live.
    select lower(users.email) into caller_email from auth.users as users where users.id = caller;
    only_accepted :=
          old.accepted_at is null and new.accepted_at is not null
      and new.accepted_by = caller
      and old.email = caller_email
      and old.revoked_at is null and new.revoked_at is null
      and old.expires_at > pg_catalog.now()
      and new.role        is not distinct from old.role
      and new.email       is not distinct from old.email
      and new.expires_at  is not distinct from old.expires_at
      and new.invited_by  is not distinct from old.invited_by
      and new.created_at  is not distinct from old.created_at;

    if not (coalesce(only_revoked, false) or coalesce(only_accepted, false)) then
      raise exception using errcode = '42501', message = 'Only an owner can change an owner invitation.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.guard_owner_invitation() from public, anon, authenticated;

-- The link for a pending invitation, for the people allowed to hand it over.
-- Owner invitations: owners (can_grant_owner) only. Others: any manager.
create or replace function public.organization_invitation_token(p_invitation_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select invitation.token
  from public.organization_invitations as invitation
  where invitation.id = p_invitation_id
    and invitation.accepted_at is null
    and invitation.revoked_at is null
    and invitation.expires_at > pg_catalog.now()
    and (select private.can_manage_members(invitation.organization_id))
    and (invitation.role <> 'owner' or (select private.can_grant_owner(invitation.organization_id)));
$$;

revoke all on function public.organization_invitation_token(uuid) from public, anon;
grant execute on function public.organization_invitation_token(uuid) to authenticated;
