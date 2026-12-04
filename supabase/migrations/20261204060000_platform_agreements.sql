-- Volteira's own agreements with contractors (compliance spec §27): which
-- versions exist, whether each is published, and who accepted what.
-- Every document starts as a draft for counsel (docs/legal/drafts). The app
-- asks an owner to accept only published versions not yet accepted, all on one
-- screen; with everything in draft, nobody is asked anything.
-- Only a migration publishes a version (after counsel approves it).

create table if not exists public.platform_agreements (
  document text not null check (document in ('terms', 'dpa', 'security', 'aup', 'ai', 'privacy', 'subprocessors')),
  version text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  title text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  requires_acceptance boolean not null default true,
  source_path text not null,
  published_at timestamptz,
  primary key (document, version),
  constraint platform_agreements_published_at check ((status = 'draft') = (published_at is null))
);

insert into public.platform_agreements (document, version, title, requires_acceptance, source_path) values
  ('terms', '2026-12-04', 'Terms of Service', true, 'docs/legal/drafts/TERMS-OF-SERVICE.md'),
  ('dpa', '2026-12-04', 'Data Processing Addendum', true, 'docs/legal/drafts/DATA-PROCESSING-ADDENDUM.md'),
  ('security', '2026-12-04', 'Security Addendum', true, 'docs/legal/drafts/SECURITY-ADDENDUM.md'),
  ('aup', '2026-12-04', 'Acceptable Use Policy', true, 'docs/legal/drafts/ACCEPTABLE-USE-POLICY.md'),
  ('ai', '2026-12-04', 'AI Processing Disclosure', true, 'docs/legal/drafts/AI-PROCESSING-DISCLOSURE.md'),
  ('privacy', '2026-12-04', 'Privacy Policy', false, 'docs/legal/drafts/PRIVACY-POLICY.md'),
  ('subprocessors', '2026-12-04', 'Subprocessors', false, 'docs/legal/drafts/SUBPROCESSORS.md')
on conflict (document, version) do nothing;

alter table public.platform_agreements enable row level security;
drop policy if exists "Anyone signed in can read agreements" on public.platform_agreements;
create policy "Anyone signed in can read agreements"
  on public.platform_agreements for select to authenticated using (true);
revoke insert, update, delete, truncate on public.platform_agreements from public, anon, authenticated;
grant select on public.platform_agreements to authenticated, service_role;

create table if not exists public.tenant_agreement_acceptances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  document text not null,
  version text not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz not null default now(),
  foreign key (document, version) references public.platform_agreements(document, version) on delete restrict,
  unique (organization_id, document, version)
);

create index if not exists tenant_agreement_acceptances_accepted_by_idx on public.tenant_agreement_acceptances (accepted_by);
create index if not exists tenant_agreement_acceptances_agreement_idx on public.tenant_agreement_acceptances (document, version);

alter table public.tenant_agreement_acceptances enable row level security;

drop policy if exists "Members can read their business's acceptances" on public.tenant_agreement_acceptances;
create policy "Members can read their business's acceptances"
  on public.tenant_agreement_acceptances for select to authenticated
  using ((select private.is_org_member(organization_id)) or (select private.is_platform_admin()));

-- Owners accept, as themselves, now, and only a published version.
drop policy if exists "Owners accept published agreements" on public.tenant_agreement_acceptances;
create policy "Owners accept published agreements"
  on public.tenant_agreement_acceptances for insert to authenticated
  with check (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = tenant_agreement_acceptances.organization_id
        and m.user_id = (select auth.uid())
        and m.role = 'owner'
    )
    and accepted_by = (select auth.uid())
    and exists (
      select 1 from public.platform_agreements a
      where a.document = tenant_agreement_acceptances.document
        and a.version = tenant_agreement_acceptances.version
        and a.status = 'published'
    )
  );

revoke update, delete, truncate on public.tenant_agreement_acceptances from public, anon, authenticated;
grant select, insert on public.tenant_agreement_acceptances to authenticated;
grant select, insert on public.tenant_agreement_acceptances to service_role;

-- The acceptance time is the server's.
create or replace function private.stamp_agreement_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('role', true), '') in ('anon', 'authenticated') then
    new.accepted_at := pg_catalog.now();
    new.accepted_by := (select auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_agreement_acceptance() from public, anon, authenticated;
drop trigger if exists stamp_agreement_acceptance on public.tenant_agreement_acceptances;
create trigger stamp_agreement_acceptance before insert on public.tenant_agreement_acceptances
for each row execute function private.stamp_agreement_acceptance();
