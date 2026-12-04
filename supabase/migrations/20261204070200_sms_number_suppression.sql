-- Transactional SMS suppression follows the tenant and number across customer records.
create function private.sms_phone_key(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when pg_catalog.length(digits) >= 10 then pg_catalog.right(digits, 10) end
    from (select pg_catalog.regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as digits) as normalized;
$$;

create index customers_org_sms_phone_idx on public.customers (organization_id, private.sms_phone_key(phone));

create table public.sms_number_suppressions (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  phone_key text not null check (phone_key ~ '^[0-9]{10}$'),
  opted_out_at timestamptz not null,
  restored_at timestamptz,
  source text not null,
  proof text,
  primary key (organization_id, phone_key)
);

alter table public.sms_number_suppressions enable row level security;
revoke all on public.sms_number_suppressions from public, anon, authenticated;
grant select on public.sms_number_suppressions to service_role;

create table public.sms_number_preference_events (
  event_id text not null,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  phone_key text not null,
  received_at timestamptz not null default now(),
  opted_out boolean not null,
  proof text,
  primary key (organization_id, event_id)
);

alter table public.sms_number_preference_events enable row level security;
revoke all on public.sms_number_preference_events from public, anon, authenticated;

insert into public.sms_number_suppressions (organization_id, phone_key, opted_out_at, source, proof)
select distinct on (m.organization_id, private.sms_phone_key(c.phone))
  m.organization_id, private.sms_phone_key(c.phone), m.opted_out_at, coalesce(m.opt_out_source, 'unknown'), m.opt_out_proof
from public.messaging_consent m
join public.customers c on c.id = m.customer_id and c.organization_id = m.organization_id
where m.channel = 'sms' and m.scope = 'transactional' and m.opted_out_at is not null
  and (m.opted_in_at is null or m.opted_in_at <= m.opted_out_at)
  and m.opt_out_source is distinct from 'wrong_number' and private.sms_phone_key(c.phone) is not null
order by m.organization_id, private.sms_phone_key(c.phone), m.opted_out_at desc;

create function private.sync_customer_sms_revocation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  phone_key text;
begin
  if new.channel <> 'sms' or new.scope <> 'transactional' or new.opted_out_at is null
    or new.opt_out_source in ('wrong_number', 'inbound_text')
    or new.opted_in_at > new.opted_out_at then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.opted_out_at is not distinct from new.opted_out_at then return new; end if;

  select private.sms_phone_key(c.phone) into phone_key from public.customers c
  where c.id = new.customer_id and c.organization_id = new.organization_id;
  if phone_key is not null then
    insert into public.sms_number_suppressions as s (organization_id, phone_key, opted_out_at, source, proof)
    values (new.organization_id, phone_key, new.opted_out_at, coalesce(new.opt_out_source, 'unknown'), new.opt_out_proof)
    on conflict on constraint sms_number_suppressions_pkey do update
    set opted_out_at = excluded.opted_out_at, source = excluded.source, proof = excluded.proof
    where excluded.opted_out_at > s.opted_out_at;
  end if;
  return new;
end;
$$;

revoke all on function private.sync_customer_sms_revocation() from public, anon, authenticated;
create trigger sync_customer_sms_revocation after insert or update of opted_out_at on public.messaging_consent
  for each row execute function private.sync_customer_sms_revocation();

create function public.record_inbound_sms_preference(p_org_id uuid, p_phone text, p_event_id text, p_opted_out boolean, p_proof text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone_key text := private.sms_phone_key(p_phone);
  stamp timestamptz := pg_catalog.clock_timestamp();
  changed boolean := false;
  was_stopped boolean;
begin
  if v_phone_key is null or nullif(p_event_id, '') is null then
    raise exception 'SMS preference requires a number and a message ID.';
  end if;
  insert into public.sms_number_preference_events (event_id, organization_id, phone_key, opted_out, proof)
  values (p_event_id, p_org_id, v_phone_key, p_opted_out, pg_catalog.left(p_proof, 300))
  on conflict do nothing;
  if not found then return 'duplicate'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org_id::text || ':' || v_phone_key, 0));
  select (s.restored_at is null or s.opted_out_at >= s.restored_at) into was_stopped
  from public.sms_number_suppressions s where s.organization_id = p_org_id and s.phone_key = v_phone_key;

  if p_opted_out then
    insert into public.sms_number_suppressions as s (organization_id, phone_key, opted_out_at, source, proof)
    values (p_org_id, v_phone_key, stamp, 'inbound_text', pg_catalog.left(p_proof, 300))
    on conflict on constraint sms_number_suppressions_pkey do update
      set opted_out_at = excluded.opted_out_at, source = excluded.source, proof = excluded.proof
      where excluded.opted_out_at > s.opted_out_at;
    changed := not coalesce(was_stopped, false);
  else
    update public.sms_number_suppressions s set restored_at = stamp
      where s.organization_id = p_org_id and s.phone_key = v_phone_key
        and stamp > s.opted_out_at and (s.restored_at is null or stamp > s.restored_at);
    changed := found;
  end if;
  return case when changed then 'changed' else 'unchanged' end;
end;
$$;

create function public.find_sms_customers(p_org_id uuid, p_phone text)
returns table (id uuid, phone text, archived_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.phone, c.archived_at from public.customers c
  where c.organization_id = p_org_id and private.sms_phone_key(c.phone) = private.sms_phone_key(p_phone)
  order by (c.archived_at is not null), c.created_at desc, c.id;
$$;

revoke all on function public.record_inbound_sms_preference(uuid, text, text, boolean, text) from public, anon, authenticated;
revoke all on function public.find_sms_customers(uuid, text) from public, anon, authenticated;
grant execute on function public.record_inbound_sms_preference(uuid, text, text, boolean, text) to service_role;
grant execute on function public.find_sms_customers(uuid, text) to service_role;
