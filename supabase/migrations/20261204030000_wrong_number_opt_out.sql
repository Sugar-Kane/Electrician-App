-- "Wrong number" replies (compliance FED-002-005, 47 CFR 64.1200(a)(10)):
-- recorded as an opt-out of their own kind, so staff know to fix the
-- customer's phone, and so the number's real owner isn't blocked on their own
-- record. Only widens the allowed values; nothing existing changes.
alter table public.messaging_consent drop constraint if exists messaging_consent_opt_out_source_check;
alter table public.messaging_consent
  add constraint messaging_consent_opt_out_source_check
  check (opt_out_source is null or opt_out_source in ('inbound_text', 'carrier', 'verbal', 'written', 'email', 'admin', 'wrong_number'));

comment on column public.messaging_consent.opt_out_source is
  'How the customer asked to stop: inbound_text (their own words or a STOP keyword), wrong_number (the person texting said the number is not the customer''s), carrier (Twilio STOP list), verbal, written or email (recorded by staff), admin.';
