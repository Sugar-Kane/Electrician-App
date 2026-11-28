import test from "node:test";
import assert from "node:assert/strict";

import { ownerNudgeDue, ownerReminderAt, type NudgeRow } from "./booking-payment-nudge.ts";

const at = (iso: string) => Date.parse(iso);

// Booked at 7:00, hold ends at 13:00 (UTC, for arithmetic).
const HELD: NudgeRow = {
  status: "awaiting_payment",
  createdAt: "2026-11-28T07:00:00Z",
  expiresAt: "2026-11-28T13:00:00Z",
  depositPaidAt: "",
  paymentIntentId: "",
  reminderSentAt: "",
  holdEndedSentAt: "",
};

test("the owner is reminded two hours before a long hold runs out", () => {
  assert.equal(ownerReminderAt(HELD.createdAt, HELD.expiresAt), at("2026-11-28T11:00:00Z"));
  assert.equal(ownerNudgeDue(HELD, at("2026-11-28T10:59:00Z")), null);
  assert.equal(ownerNudgeDue(HELD, at("2026-11-28T11:00:00Z")), "payment_reminder");
});

test("a short hold is reminded about halfway through, and a very short one not at all", () => {
  // Three hours: halfway, 90 minutes before the end.
  assert.equal(ownerReminderAt("2026-11-28T10:00:00Z", "2026-11-28T13:00:00Z"), at("2026-11-28T11:30:00Z"));
  // Fifty minutes: halfway leaves 25 minutes, under the half-hour floor.
  assert.equal(ownerReminderAt("2026-11-28T12:10:00Z", "2026-11-28T13:00:00Z"), null);
});

test("a paid booking is never chased", () => {
  const now = at("2026-11-28T12:00:00Z");
  assert.equal(ownerNudgeDue({ ...HELD, depositPaidAt: "2026-11-28T11:59:00Z" }, now), null);
  assert.equal(ownerNudgeDue({ ...HELD, paymentIntentId: "pi_123" }, now), null);
  assert.equal(ownerNudgeDue({ ...HELD, status: "confirmed" }, now), null);
  assert.equal(ownerNudgeDue({ ...HELD, status: "scheduled" }, now), null);
});

test("each text goes once", () => {
  const now = at("2026-11-28T12:00:00Z");
  assert.equal(ownerNudgeDue({ ...HELD, reminderSentAt: "2026-11-28T11:00:00Z" }, now), null);
  const ended = { ...HELD, status: "expired", holdEndedSentAt: "2026-11-28T13:01:00Z" };
  assert.equal(ownerNudgeDue(ended, at("2026-11-28T13:05:00Z")), null);
});

test("no reminder once the hold has run out", () => {
  assert.equal(ownerNudgeDue(HELD, at("2026-11-28T13:00:00Z")), null);
});

test("a hold that ran out unpaid tells the owner, but not one from days ago", () => {
  const ended = { ...HELD, status: "expired" };
  assert.equal(ownerNudgeDue(ended, at("2026-11-28T13:05:00Z")), "hold_ended");
  assert.equal(ownerNudgeDue(ended, at("2026-11-30T13:05:00Z")), null);
  // Released early, before its end: still news.
  assert.equal(ownerNudgeDue(ended, at("2026-11-28T09:00:00Z")), "hold_ended");
  assert.equal(ownerNudgeDue({ ...ended, depositPaidAt: "2026-11-28T12:59:00Z" }, at("2026-11-28T13:05:00Z")), null);
});

test("a dismissed or cancelled request tells nobody", () => {
  const now = at("2026-11-28T12:00:00Z");
  assert.equal(ownerNudgeDue({ ...HELD, status: "dismissed" }, now), null);
  assert.equal(ownerNudgeDue({ ...HELD, status: "canceled" }, now), null);
});
