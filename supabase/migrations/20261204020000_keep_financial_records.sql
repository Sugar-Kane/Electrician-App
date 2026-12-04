-- Signed contracts and money records are kept (compliance FED-001-010,
-- FED-006-002, CSLB-012-006). Nobody can delete, through the app, the Data API
-- or a cascade:
--   - a contract that has been signed (or cancelled after signing);
--   - an invoice once it has left draft, or one with any payment or refund;
--   - any payment, prepayment or refund record.
-- Deleting a job or customer that holds such a record therefore fails too
-- (their cascades reach these rows). A drafted, never-sent invoice with no
-- money and an unsigned contract can still be removed, as the app does when it
-- cleans up an empty invoice it just created.
--
-- A documented legal deletion (a court order, or a deletion right counsel has
-- confirmed outweighs retention) is done by the service role in a transaction
-- that first runs: select set_config('volteira.allow_record_deletion', 'on', true);

create or replace function private.keep_financial_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('volteira.allow_record_deletion', true), '') = 'on' then
    return old;
  end if;

  if tg_table_name = 'contracts' then
    if old.signed_at is null and old.status not in ('signed', 'cancelled') then
      return old;
    end if;
    raise exception 'A signed contract is kept as a record and cannot be deleted. Void it or draft a new one instead.'
      using errcode = '42501';
  end if;

  if tg_table_name = 'invoices' then
    if old.status = 'draft'
       and not exists (select 1 from public.invoice_payments p where p.invoice_id = old.id)
       and not exists (select 1 from public.invoice_refunds r where r.invoice_id = old.id) then
      return old;
    end if;
    raise exception 'This invoice has been sent or has money against it, so it is kept as a record. Void it instead.'
      using errcode = '42501';
  end if;

  raise exception 'Payment and refund records are kept and cannot be deleted.'
    using errcode = '42501';
end;
$$;

revoke all on function private.keep_financial_record() from public, anon, authenticated;

do $$
declare
  target text;
begin
  foreach target in array array['contracts', 'invoices', 'invoice_payments', 'invoice_refunds', 'job_prepayments', 'job_prepayment_refunds'] loop
    execute format('drop trigger if exists keep_financial_record on public.%I', target);
    execute format('create trigger keep_financial_record before delete on public.%I for each row execute function private.keep_financial_record()', target);
    -- TRUNCATE skips row triggers, so nobody signed in may truncate these.
    execute format('revoke truncate on public.%I from public, anon, authenticated', target);
  end loop;
end
$$;

-- Billing members may delete only an invoice still in draft (the trigger also
-- checks it has no payments or refunds).
drop policy if exists "Billing members can delete invoices" on public.invoices;
create policy "Billing members can delete invoices"
  on public.invoices for delete
  to authenticated
  using ((select private.can_edit_billing(organization_id)) and status = 'draft');
