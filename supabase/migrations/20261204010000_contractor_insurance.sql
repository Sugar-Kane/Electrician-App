-- What a California home improvement contract must say about the contractor's
-- insurance (B&P 7159(e)(1)-(2); compliance CSLB-003-022/023): commercial
-- general liability (none, insured with a named company and phone, self-insured,
-- or an LLC's insurance or other security) and workers' compensation (exempt,
-- no employees; or insured). Entered by an owner or admin in Settings → Business.

alter table public.organizations
  add column if not exists cgl_status text,
  add column if not exists cgl_insurer text,
  add column if not exists cgl_insurer_phone text,
  add column if not exists wc_status text;

alter table public.organizations drop constraint if exists organizations_cgl_status_check;
alter table public.organizations add constraint organizations_cgl_status_check
  check (cgl_status is null or cgl_status in ('none', 'insured', 'self_insured', 'llc_security'));

alter table public.organizations drop constraint if exists organizations_wc_status_check;
alter table public.organizations add constraint organizations_wc_status_check
  check (wc_status is null or wc_status in ('exempt_no_employees', 'insured'));
