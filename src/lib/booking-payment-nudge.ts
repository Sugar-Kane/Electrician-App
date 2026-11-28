/**
 * When to tell the owner about a booking the customer has not paid for yet.
 *
 * A held booking is the customer's move, so it stays off "Needs your action".
 * But a customer who asked for a visit and then stalled at the card form is
 * usually one phone call away from a paid job. Two texts give the owner that
 * call: one while there is still time to help them pay, and one when the hold
 * has run out and the time is free again.
 *
 * Import-free, so the rules can be tested without a database or a clock.
 */

const MINUTE = 60 * 1000;

/** How long before the hold ends the owner is reminded, when the hold is long enough. */
export const REMINDER_LEAD_MS = 120 * MINUTE;

/** Less warning than this is not worth a second text: the first one already said it. */
export const MIN_REMINDER_LEAD_MS = 30 * MINUTE;

/**
 * How long after a hold ends its "hold ended" text may still go out.
 *
 * Long enough to ride out a worker that was down for a while; short enough
 * that a row from last week, never claimed, does not text anybody today.
 */
export const HOLD_ENDED_WINDOW_MS = 6 * 60 * MINUTE;

/**
 * When the reminder is due, or null when the hold is too short to warn about.
 *
 * Two hours before the hold ends. A hold shorter than four hours gets its
 * reminder halfway through instead, so it never lands before the customer has
 * had a fair go; one so short that halfway leaves under half an hour gets none.
 */
export function ownerReminderAt(createdAt: string, expiresAt: string): number | null {
  const created = Date.parse(createdAt);
  const expires = Date.parse(expiresAt);
  if (!Number.isFinite(created) || !Number.isFinite(expires) || expires <= created) return null;
  const lead = Math.min(REMINDER_LEAD_MS, (expires - created) / 2);
  if (lead < MIN_REMINDER_LEAD_MS) return null;
  return expires - lead;
}

export type NudgeRow = {
  status: string;
  createdAt: string;
  expiresAt: string;
  /** Any sign of payment: a paid time, or a payment intent recorded against it. */
  depositPaidAt: string;
  paymentIntentId: string;
  reminderSentAt: string;
  holdEndedSentAt: string;
};

export type OwnerNudge = "payment_reminder" | "hold_ended" | null;

/**
 * Which text, if any, the owner is due about this booking right now.
 *
 * Checked again by the worker at the moment of sending (the claim in the
 * database repeats these conditions), so a customer who pays a second before
 * the worker runs is not chased.
 */
export function ownerNudgeDue(row: NudgeRow, now: number): OwnerNudge {
  if (row.depositPaidAt || row.paymentIntentId) return null;

  if (row.status === "awaiting_payment") {
    if (row.reminderSentAt) return null;
    const at = ownerReminderAt(row.createdAt, row.expiresAt);
    const expires = Date.parse(row.expiresAt);
    if (at === null || now < at || now >= expires) return null;
    return "payment_reminder";
  }

  if (row.status === "expired") {
    if (row.holdEndedSentAt) return null;
    const expires = Date.parse(row.expiresAt);
    // A hold released early (Stripe could not make the pay link) has an end
    // still in the future; it ended now, which is inside the window.
    if (!Number.isFinite(expires) || now - expires > HOLD_ENDED_WINDOW_MS) return null;
    return "hold_ended";
  }

  return null;
}
