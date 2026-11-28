import "server-only";

import { emailSender, ownerNudgeEmail, ownerNudgeSms, type BookingFacts, type OwnerNudgeKind } from "@/lib/booking-confirmation";
import { feeLabel } from "@/lib/booking-hold";
import { holdEndsLabel } from "@/lib/booking-notifications";
import { HOLD_ENDED_WINDOW_MS, REMINDER_LEAD_MS, ownerNudgeDue } from "@/lib/booking-payment-nudge";
import { sendEmail } from "@/lib/email";
import { slotLabel } from "@/lib/schedule-labels";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { DEFAULT_TIMEZONE } from "@/lib/timezones";
import { sendOwnerSms } from "@/lib/twilio";

/**
 * Telling the owner about unpaid holds, from the scheduled worker.
 *
 * Owner only. The customer already has their pay link; chasing them by text is
 * a separate decision with its own consent rules, and this does not make it.
 *
 * Each text is claimed in the database before it is sent, with the same
 * conditions as the rule (still unpaid, still in the same state, not already
 * sent), so two workers, or a customer who pays a moment before the run, never
 * produce a text that should not exist. A send that fails is not retried: a
 * late "still unpaid" is worse than none.
 */

type Row = Record<string, unknown>;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

const COLUMNS =
  "id, organization_id, status, created_at, expires_at, deposit_paid_at, stripe_payment_intent_id, owner_payment_reminder_at, owner_hold_ended_at, contact_name, phone, description, address_line_1, city, arrival_window_start, arrival_window_end, notification_results";

const CLAIM_COLUMN = {
  payment_reminder: "owner_payment_reminder_at",
  hold_ended: "owner_hold_ended_at",
} as const satisfies Record<OwnerNudgeKind, string>;

const CLAIM_STATUS: Record<OwnerNudgeKind, string> = {
  payment_reminder: "awaiting_payment",
  hold_ended: "expired",
};

export async function sendOwnerBookingNudges(limit = 20): Promise<number> {
  const database = asFlexibleClient(getSupabaseAdmin());
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  // Only rows that could be due: a hold ending within the reminder lead, or
  // one that ended recently. The rule below makes the exact call.
  const remindBy = new Date(now + REMINDER_LEAD_MS).toISOString();
  const endedSince = new Date(now - HOLD_ENDED_WINDOW_MS).toISOString();

  const { data, error } = await database
    .from("booking_requests")
    .select(COLUMNS)
    .or(
      // Quoted: an ISO instant has dots and colons, which PostgREST reads as syntax.
      `and(status.eq.awaiting_payment,owner_payment_reminder_at.is.null,expires_at.gt."${nowIso}",expires_at.lte."${remindBy}"),` +
        `and(status.eq.expired,owner_hold_ended_at.is.null,expires_at.gte."${endedSince}")`,
    )
    .is("deposit_paid_at", null)
    .is("archived_at", null)
    .order("expires_at", { ascending: true })
    .limit(100);
  if (error) {
    console.error("owner booking nudges: could not be read", error.message);
    return 0;
  }

  let sent = 0;
  for (const row of (data ?? []) as Row[]) {
    if (sent >= limit) break;
    const kind = ownerNudgeDue(
      {
        status: text(row.status),
        createdAt: text(row.created_at),
        expiresAt: text(row.expires_at),
        depositPaidAt: text(row.deposit_paid_at),
        paymentIntentId: text(row.stripe_payment_intent_id),
        reminderSentAt: text(row.owner_payment_reminder_at),
        holdEndedSentAt: text(row.owner_hold_ended_at),
      },
      now,
    );
    if (!kind) continue;
    try {
      if (await sendNudge(database, row, kind)) sent += 1;
    } catch (failure) {
      console.error("owner booking nudge failed", {
        requestId: text(row.id),
        message: failure instanceof Error ? failure.message : "unknown",
      });
    }
  }
  return sent;
}

type Database = ReturnType<typeof asFlexibleClient>;

async function sendNudge(database: Database, row: Row, kind: OwnerNudgeKind): Promise<boolean> {
  const requestId = text(row.id);
  const organizationId = text(row.organization_id);

  // Claim first, with the rule's conditions repeated, so the send happens at
  // most once and never after the customer paid.
  const { data: claimed } = await database
    .from("booking_requests")
    .update(
      kind === "payment_reminder"
        ? { owner_payment_reminder_at: new Date().toISOString() }
        : { owner_hold_ended_at: new Date().toISOString() },
    )
    .eq("id", requestId)
    .eq("organization_id", organizationId)
    .eq("status", CLAIM_STATUS[kind])
    .is(CLAIM_COLUMN[kind], null)
    .is("deposit_paid_at", null)
    .is("stripe_payment_intent_id", null)
    .select("id")
    .maybeSingle();
  if (!claimed) return false;

  const [{ data: organization }, { data: settings }, { data: messaging }] = await Promise.all([
    database
      .from("organizations")
      .select("name, phone, timezone, owner_notification_email, owner_notification_phone")
      .eq("id", organizationId)
      .maybeSingle(),
    database.from("service_settings").select("diagnostic_fee_cents").eq("organization_id", organizationId).maybeSingle(),
    database.from("messaging_settings").select("messaging_service_sid").eq("organization_id", organizationId).maybeSingle(),
  ]);
  const org = (organization ?? {}) as Row;
  const timeZone = text(org.timezone) || DEFAULT_TIMEZONE;
  const feeCents = typeof (settings as Row | null)?.diagnostic_fee_cents === "number" ? Number((settings as Row).diagnostic_fee_cents) : 0;
  const start = text(row.arrival_window_start);
  const end = text(row.arrival_window_end);

  const facts: BookingFacts = {
    businessName: text(org.name) || "Your electrician",
    businessPhone: text(org.phone),
    contactName: text(row.contact_name),
    slotLabel: start ? slotLabel(start, end || start, timeZone, undefined, "en-US", true) : "the requested time",
    addressLine1: text(row.address_line_1),
    city: text(row.city),
    diagnosticFee: feeCents > 0 ? feeLabel(feeCents) : "diagnostic",
    description: text(row.description),
    customerPhone: text(row.phone),
    holdEndsLabel: holdEndsLabel(text(row.expires_at), timeZone),
  };

  type Attempt = { channel: "sms" | "email"; to: string; audience: "owner"; ok: boolean; detail?: string; ref?: string; at: string; phase: OwnerNudgeKind };
  const attempts: Attempt[] = [];
  const note = (attempt: Omit<Attempt, "at" | "phase" | "audience">) =>
    attempts.push({ ...attempt, audience: "owner", phase: kind, at: new Date().toISOString() });

  // Per business only, never a deployment-wide fallback: see the owner send in
  // booking-notifications.ts for why.
  const ownerPhone = text(org.owner_notification_phone);
  const messagingServiceSid = text((messaging as Row | null)?.messaging_service_sid);
  if (ownerPhone && messagingServiceSid) {
    const result = await sendOwnerSms({ organizationId, to: ownerPhone, body: ownerNudgeSms(kind, facts), messagingServiceSid });
    note({
      channel: "sms",
      to: ownerPhone,
      ok: result.ok,
      ref: result.ok ? result.providerMessageId : undefined,
      detail: result.ok ? result.status : `${result.errorCode}: ${result.errorDetail}`,
    });
  }

  const ownerEmail = text(org.owner_notification_email);
  if (ownerEmail) {
    const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
    const message = ownerNudgeEmail(kind, facts, origin ? `${origin}/booking-requests` : undefined);
    const result = await sendEmail({
      organizationId,
      to: ownerEmail,
      subject: message.subject,
      text: message.text,
      html: message.html,
      from: emailSender(facts.businessName, process.env.BOOKING_EMAIL_FROM ?? ""),
    });
    note({
      channel: "email",
      to: ownerEmail,
      ok: result.ok,
      ref: result.ok ? result.id : undefined,
      detail: result.ok ? result.id : `${result.errorCode}: ${result.errorDetail}`,
    });
  }

  // The record of what was attempted, appended to the booking's history.
  try {
    const { data: prior } = await database.from("booking_requests").select("notification_results").eq("id", requestId).maybeSingle();
    const priorAttempts = Array.isArray((prior as Row | null)?.notification_results) ? ((prior as Row).notification_results as unknown[]) : [];
    await database.from("booking_requests").update({ notification_results: [...priorAttempts, ...attempts] }).eq("id", requestId);
  } catch {
    // Deliberately silent: the texts have gone, or not, either way.
  }

  return attempts.some((attempt) => attempt.ok);
}
