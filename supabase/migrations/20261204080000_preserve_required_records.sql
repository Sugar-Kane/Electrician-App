-- Keep issued records and money ledgers through app, API, support and cascading deletes.
create or replace function private.keep_financial_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.under_legal_hold(old.organization_id, null, (pg_catalog.to_jsonb(old)->>'job_id')::uuid) then
    raise exception 'This record is under a legal hold.' using errcode = '42501';
  end if;

  if tg_table_name = 'contracts' then
    if old.status = 'draft'
       and old.signed_at is null and old.contractor_signed_at is null
       and old.signature_sent_at is null and old.cancelled_at is null then
      return old;
    end if;
  elsif tg_table_name = 'invoices' then
    if old.status = 'draft' and old.last_sent_at is null and old.paid_at is null
       and pg_catalog.to_jsonb(old)->>'collection_requested_at' is null
       and not exists (select 1 from public.invoice_payments p where p.invoice_id = old.id)
       and not exists (select 1 from public.invoice_refunds r where r.invoice_id = old.id) then
      return old;
    end if;
  elsif tg_table_name = 'change_orders' then
    if old.status = 'draft' and old.requested_at is null and old.approved_at is null then
      return old;
    end if;
  end if;

  raise exception 'Only unissued drafts can be deleted. Keep or archive this record.'
    using errcode = '42501';
end;
$$;

revoke all on function private.keep_financial_record() from public, anon, authenticated;

do $$
declare
  target text;
begin
  foreach target in array array[
    'contracts', 'invoices', 'change_orders', 'invoice_payments', 'invoice_refunds',
    'job_prepayments', 'job_prepayment_refunds', 'booking_payment_refunds', 'payments'
  ] loop
    execute pg_catalog.format('drop trigger if exists keep_financial_record on public.%I', target);
    execute pg_catalog.format(
      'create trigger keep_financial_record before delete on public.%I for each row execute function private.keep_financial_record()', target
    );
    execute pg_catalog.format('revoke truncate on public.%I from public, anon, authenticated, service_role', target);
  end loop;
end;
$$;
