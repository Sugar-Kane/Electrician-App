-- P1-1 (defence in depth): invitation tokens are no longer readable through
-- the table by any signed-in user. Links come from
-- public.organization_invitation_token(), which withholds owner-invitation
-- links from non-owners. Service role is unaffected.
revoke select on table public.organization_invitations from authenticated, anon;
grant select (id, organization_id, email, role, invited_by, created_at,
              expires_at, accepted_at, accepted_by, revoked_at)
  on table public.organization_invitations to authenticated;
