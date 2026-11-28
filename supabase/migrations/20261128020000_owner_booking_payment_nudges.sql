-- Telling the owner about unpaid booking holds.
--
-- A booking held for payment is the customer's move, so it stays off the
-- owner's "Needs your action" list. These record the two follow-up texts the
-- scheduled worker sends the owner instead (booking-payment-nudge-server.ts):
--   owner_payment_reminder_at: "still unpaid", before the hold runs out.
--   owner_hold_ended_at:       "hold ended unpaid", once it has.
-- Each is claimed before sending, so each goes at most once per request.
--
-- Replayable from an empty database.

alter table public.booking_requests
  add column if not exists owner_payment_reminder_at timestamptz,
  add column if not exists owner_hold_ended_at timestamptz;

comment on column public.booking_requests.owner_payment_reminder_at is
  'When the owner was reminded that this held booking was still unpaid. Set once, before sending.';
comment on column public.booking_requests.owner_hold_ended_at is
  'When the owner was told this hold ran out unpaid. Set once, before sending.';

-- Holds that ran out before this existed have been seen in the app already;
-- they must not all text the owner on the first run.
update public.booking_requests
set owner_hold_ended_at = now()
where status = 'expired'
  and owner_hold_ended_at is null;
