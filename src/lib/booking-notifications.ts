import "server-only";

import {
  confirmationEmail,
  customerCallbackSms,
  customerConfirmationSms,
  emailSender,
  looksLikeEmail,
  ownerBookingEmail,
  ownerBookingSms,
  ownerCallbackEmail,
  ownerCallbackOutcomeEmail,
  ownerCallbackOutcomeSms,
  ownerCallbackSms,
  ownerWebsiteRequestEmail,
  ownerWebsiteRequestSms,
  type BookingFacts,
  type BookingMessageState,
  type CallbackFacts,
  type CallbackOutcomeFacts,
  type WebsiteRequestFacts,
} from "@/lib/booking-confirmation";
import { sendEmail } from "@/lib/email";
import { localeFor } from "@/lib/intake-phrases";
import { loadIntakeContext, slotLabel } from "@/lib/intake-shared";
import { callbackConsentStep } from "@/lib/messaging-rules";
import { PHONE_BOOKING_CONSENT_SOURCE } from "@/lib/sms-consent";
import { type IntakeContext } from "@/lib/sms-intake";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { STOPPED_ERROR, sendOwnerSms, sendSms } from "@/lib/twilio";
import { feeLabel, liveVisit } from "@/lib/booking-hold";

/**
 * Telling everyone who needs to know what happened to a booking request.
 *
 * Four things, in order of who is worst off without them: the customer, who
 * otherwise has only a memory of a phone call; and the owner, who otherwise
 * finds out by opening the app.
 *
 * Every send is best-effort and independent. The booking, hold, or review
 * request is already durable by the time this runs, and no delivery failure
 * may undo it. Failures are recorded on the message row so they are visible the
 * next morning rather than lost.
 */

type Database = ReturnType<typeof getSupabaseAdmin>;

export type BookingNotification = {
  requestId: string;
  organizationId: string;
  customerId: string;
  publicToken: string;
  phone: string;
  email?: string;
  context: IntakeContext;
  contactName: string;
  description: string;
  address: { line1: string; city: string };
  slot: { start: string; end: string };
  timeZone: string;
  /** Origin for the confirmation link, e.g. https://www.volteira.com */
  origin: string;
  intakeAnswers?: { question: string; answer: string }[];
  /**
   * Where this business wants booking alerts sent.
   *
   * Per-business and nothing else. There is no deployment-wide fallback on
   * purpose — see the comment at the owner send below.
   */
  owner?: { email: string; phone: string };
  /** Where the customer asked to receive their link. */
  deliveryPreference?: "text" | "email" | "both";
  /** The job this became, for the link in the owner's email. */
  jobId?: string;
  /**
   * True when the customer has already been told, in a thread they are reading.
   *
   * A booking made over text ends with the assistant replying "booked for Tue,
   * 8-10am" in that same conversation. A second text a moment later saying the
   * same thing reads as a system malfunction, so the text path suppresses the
   * customer's copy and keeps everything else — the owner is the one who has
   * heard nothing.
   */
  customerAlreadyToldBySms?: boolean;
  /**
   * The slot is reserved and the fee is not paid yet.
   *
   * Changes every message from "booked" to "held". A held time presented as a
   * booking is a day planned around an appointment that may never be paid for.
   */
  held?: boolean;
  /** Payment setup failed, so this is a saved request rather than a hold or job. */
  needsReview?: boolean;
  /**
   * A paid booking gets a second, distinct notification after its earlier hold
   * notice. Keeping a separate claim makes Stripe retries harmless.
   */
  notificationPhase?: "request" | "payment";
  /**
   * Payment fulfillment must respect the consent ledger as it exists now; it
   * must not silently re-opt-in somebody who texted STOP after receiving the
   * original payment link.
   */
  customerSmsConsent?: "phone_booking" | "existing" | "none";
  /** The language the customer booked in; their own copy is written in it. */
  language?: string;
};

/** "1:00 PM" in the business's timezone, or empty when there is no hold end. */
export function holdEndsLabel(expiresAt: string, timeZone: string): string {
  const at = Date.parse(expiresAt);
  if (!Number.isFinite(at)) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(at));
}

/** The same facts, worded for the customer: their language, their date format. */
function customerFactsFor(input: BookingNotification, facts: BookingFacts): BookingFacts {
  const language = input.language === "es" ? "es" : "en";
  return {
    ...facts,
    language,
    slotLabel: slotLabel(input.slot.start, input.slot.end, input.timeZone, undefined, localeFor(language), true),
  };
}

function factsFor(input: BookingNotification): BookingFacts {
  const bookingLink = input.origin
    ? `${input.origin.replace(/\/+$/, "")}/booking/${input.publicToken}`
    : "";

  return {
    paid: input.notificationPhase === "payment",
    businessName: input.context.businessName,
    businessPhone: input.context.businessPhone,
    contactName: input.contactName,
    slotLabel: slotLabel(input.slot.start, input.slot.end, input.timeZone, undefined, "en-US", true),
    addressLine1: input.address.line1,
    city: input.address.city,
    diagnosticFee: input.context.diagnosticFee,
    description: input.description,
    intakeAnswers: input.intakeAnswers,
    customerPhone: input.phone,
    link: bookingLink
      ? input.held
        ? `${bookingLink}/pay`
        : bookingLink
      : undefined,
  };
}

/**
 * Record the outbound message so a failure is visible in the thread.
 *
 * A confirmation nobody received is exactly the thing a business needs to be
 * able to see, and `undelivered` with a carrier code is how they find out the
 * A2P campaign is still blocking them.
 */
async function recordOutbound(input: {
  database: Database;
  organizationId: string;
  customerId: string;
  body: string;
  result: Awaited<ReturnType<typeof sendSms>>;
}) {
  const { data: conversation } = await input.database
    .from("conversations")
    .select("id")
    .eq("organization_id", input.organizationId)
    .eq("customer_id", input.customerId)
    .eq("channel", "sms")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let conversationId = conversation?.id ? String(conversation.id) : "";
  if (!conversationId) {
    const { data: created } = await input.database
      .from("conversations")
      .insert({
        organization_id: input.organizationId,
        customer_id: input.customerId,
        channel: "sms",
        status: "open",
        last_message_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    conversationId = created?.id ? String(created.id) : "";
  }
  if (!conversationId) return;

  await input.database.from("messages").insert({
    organization_id: input.organizationId,
    conversation_id: conversationId,
    direction: "outbound",
    body: input.body,
    status: input.result.ok ? input.result.status : "failed",
    provider_message_id: input.result.ok ? input.result.providerMessageId : null,
    error_code: input.result.ok ? null : input.result.errorCode,
    error_detail: input.result.ok ? null : input.result.errorDetail,
  });
}

type Attempt = {
  channel: "sms" | "email";
  to: string;
  audience: "customer" | "owner";
  ok: boolean;
  detail?: string;
  /** The provider's id for it, so support can ask later whether it arrived. */
  ref?: string;
  at: string;
  phase?: "request" | "payment";
};

export async function sendBookingConfirmations(input: BookingNotification): Promise<void> {
  const database = getSupabaseAdmin();
  const facts = factsFor(input);
  const customerFacts = customerFactsFor(input, facts);
  const messageState: BookingMessageState = input.needsReview
    ? "needs_review"
    : input.held
      ? "held"
      : "confirmed";
  const notificationPhase = input.notificationPhase ?? "request";
  const attempts: Attempt[] = [];

  const note = (attempt: Omit<Attempt, "at">) =>
    attempts.push({ ...attempt, phase: notificationPhase, at: new Date().toISOString() });

  // Claim the booking before sending. A retried tool call, or a model that
  // books twice, must not text the same customer about the same appointment
  // twice — and the claim is worth more than the send.
  const claimAt = new Date().toISOString();
  const claim =
    notificationPhase === "payment"
      ? database
          .from("booking_requests")
          .update({ payment_notified_at: claimAt })
          .eq("id", input.requestId)
          .is("payment_notified_at", null)
      : database
          .from("booking_requests")
          .update({ confirmed_notified_at: claimAt })
          .eq("id", input.requestId)
          .is("confirmed_notified_at", null);
  const { data: claimed } = await claim.select("id, expires_at").maybeSingle();

  if (!claimed) return;

  // The owner's copy of a held booking says when the hold runs out, so the
  // owner knows how long the customer has to pay before hearing again.
  if (messageState === "held") facts.holdEndsLabel = holdEndsLabel(String(claimed.expires_at ?? ""), input.timeZone);

  const { data: settings } = await database
    .from("messaging_settings")
    .select("messaging_service_sid")
    .eq("organization_id", input.organizationId)
    .maybeSingle();

  const messagingServiceSid = String(settings?.messaging_service_sid ?? "");

  // The customer. They gave this number on a call to book this appointment,
  // which is the transactional consent — recorded with that as the proof, the
  // same evidence an inbound text leaves.
  const preference = input.deliveryPreference ?? "text";
  const wantsText = preference === "text" || preference === "both";
  // A copy of a paid booking goes to any email the customer gave: it is their
  // receipt. Before payment, only when they asked for their link by email.
  const wantsEmail =
    preference === "email" || preference === "both" || notificationPhase === "payment";

  if (input.customerAlreadyToldBySms) {
    note({
      channel: "sms",
      to: input.phone,
      audience: "customer",
      ok: true,
      detail: "Customer was told in the text thread itself; a second copy was not sent.",
    });
  } else if (messagingServiceSid && input.phone && wantsText) {
    const consentMode = input.customerSmsConsent ?? "phone_booking";

    // Recorded only here, where the caller asked for their link by text
    // (wantsText above). A consent the database refused is not a consent: the
    // text is then not sent, and the reason says so.
    let consentSaved = true;
    if (consentMode === "phone_booking") {
      const { error } = await database.from("messaging_consent").upsert(
        {
          organization_id: input.organizationId,
          customer_id: input.customerId,
          channel: "sms",
          scope: "transactional",
          opted_in_at: new Date().toISOString(),
          opted_out_at: null,
          source: PHONE_BOOKING_CONSENT_SOURCE,
          proof_text: `Caller asked on a phone call for their booking link by text to this number, to book ${facts.slotLabel}.`,
        },
        { onConflict: "customer_id,channel,scope" },
      );
      consentSaved = !error;
    }

    // "none" is a caller who did not ask for a text. Otherwise sendSms decides,
    // from the consent recorded above or earlier.
    if (consentMode === "none" || !consentSaved) {
      note({
        channel: "sms",
        to: input.phone,
        audience: "customer",
        ok: false,
        detail: consentSaved
          ? "The customer did not ask for a text."
          : "The customer agreed to texts on the call, but that could not be saved, so no text was sent.",
      });
    } else {
      const body = customerConfirmationSms(customerFacts, messageState);
      const result = await sendSms({
        organizationId: input.organizationId,
        customerId: input.customerId,
        to: input.phone,
        body,
        messagingServiceSid,
      });
      note({
        channel: "sms",
        to: input.phone,
        audience: "customer",
        ok: result.ok,
        ref: result.ok ? result.providerMessageId : undefined,
        detail: result.ok ? result.status : `${result.errorCode}: ${result.errorDetail}`,
      });
      if (result.ok || result.errorCode !== STOPPED_ERROR) await recordOutbound({
        database,
        organizationId: input.organizationId,
        customerId: input.customerId,
        body,
        result,
      });
    }
  }

  // The owner. Deliberately a different number from the business line, so a
  // booking taken at 2am reaches a person rather than the phone that took it.
  //
  // This deliberately does NOT fall back to an environment variable. It used
  // to, so the one tenant already running would not go quiet before anybody had
  // filled the settings form in — which was safe at exactly one business and
  // becomes a data leak at two. A deployment-wide address is one address: the
  // second electrician's first booking, carrying their customer's name, street
  // address, phone number and problem, would be emailed and texted to the first
  // electrician. Going quiet is a bug somebody reports. Sending a stranger's
  // customer to the wrong contractor is not recoverable.
  //
  // A business with nothing set is recorded as such, and the support console
  // reports it as blocking.
  const ownerPhone = input.owner?.phone ?? "";
  if (messagingServiceSid && ownerPhone) {
    const sent = await sendOwnerSms({
      organizationId: input.organizationId,
      to: ownerPhone,
      body: ownerBookingSms(facts, messageState),
      messagingServiceSid,
    });
    note({
      channel: "sms",
      to: ownerPhone,
      audience: "owner",
      ok: sent.ok,
      ref: sent.ok ? sent.providerMessageId : undefined,
      detail: sent.ok ? sent.status : `${sent.errorCode}: ${sent.errorDetail}`,
    });

    // Full intake remains in the app/email; send one concise SMS per phase.
  } else if (!ownerPhone) {
    note({
      channel: "sms",
      to: "",
      audience: "owner",
      ok: false,
      detail:
        "This business has not set a booking-alert phone number. Set one at Settings \u2192 Booking alerts.",
    });
  }

  // The owner's email. While A2P blocks every text, this is the only thing that
  // actually reaches anybody, so it carries the whole work order rather than a
  // nudge to go and look.
  // Per-business only, for the same reason as the phone above.
  const ownerEmail = input.owner?.email ?? "";
  if (ownerEmail) {
    const jobUrl =
      input.origin && input.jobId
        ? `${input.origin.replace(/\/+$/, "")}/jobs/${input.jobId}`
        : undefined;
    const message = ownerBookingEmail(facts, jobUrl, messageState);
    const sent = await sendEmail({
      organizationId: input.organizationId,
      to: ownerEmail,
      subject: message.subject,
      text: message.text,
      html: message.html,
      from: emailSender(facts.businessName, process.env.BOOKING_EMAIL_FROM ?? ""),
    });
    note({
      channel: "email",
      to: ownerEmail,
      audience: "owner",
      ok: sent.ok,
      ref: sent.ok ? sent.id : undefined,
      detail: sent.ok ? sent.id : `${sent.errorCode}: ${sent.errorDetail}`,
    });
  } else {
    note({
      channel: "email",
      to: "",
      audience: "owner",
      ok: false,
      detail:
        "This business has not set a booking-alert email address. Set one at Settings \u2192 Booking alerts.",
    });
  }

  // The email, when the caller gave one that could plausibly be delivered to.
  //
  // Not while a text thread already carries the payment link: one hold, one
  // link. Their copy arrives once the fee is paid.
  const linkAlreadyTexted = input.customerAlreadyToldBySms && messageState === "held";
  if (input.email && wantsEmail && looksLikeEmail(input.email) && !linkAlreadyTexted) {
    const message = confirmationEmail(customerFacts, messageState);
    const sent = await sendEmail({
      organizationId: input.organizationId,
      contactButtons: true,
      to: input.email,
      subject: message.subject,
      text: message.text,
      html: message.html,
      // Signed by the business, not by the software that sent it.
      from: emailSender(facts.businessName, process.env.BOOKING_EMAIL_FROM ?? ""),
    });
    note({
      channel: "email",
      to: input.email,
      audience: "customer",
      ok: sent.ok,
      ref: sent.ok ? sent.id : undefined,
      detail: sent.ok ? sent.id : `${sent.errorCode}: ${sent.errorDetail}`,
    });
  }

  // Written last and never allowed to fail the call: this is the record of what
  // was attempted, and it is the answer to "was anybody actually told?".
  try {
    const { data: prior } = await database
      .from("booking_requests")
      .select("notification_results")
      .eq("id", input.requestId)
      .maybeSingle();
    const priorAttempts = Array.isArray(prior?.notification_results)
      ? prior.notification_results
      : [];
    await database
      .from("booking_requests")
      .update({ notification_results: [...priorAttempts, ...attempts] })
      .eq("id", input.requestId);
  } catch {
    // Deliberately silent.
  }
}

export type CallbackNotification = {
  requestId: string;
  organizationId: string;
  customerId: string;
  /** The number to ring them back on, already normalised. */
  phone: string;
  contactName: string;
  description: string;
  urgency: "routine" | "urgent";
  /** Which the customer chose when asked: somebody now, or a call later. */
  when: "now" | "later";
  context: IntakeContext;
  intakeAnswers?: { question: string; answer: string }[];
  /** Where this business wants booking alerts sent. */
  owner?: { email: string; phone: string };
  /** Origin for the link in the owner's email, e.g. https://www.volteira.com */
  origin: string;
  /**
   * True when the customer has already been told, in a thread they are reading.
   *
   * The same reason the booking sender has one: a callback agreed over text
   * ends with the assistant saying so in that thread, and a second text a moment
   * later reads as a malfunction.
   */
  customerAlreadyToldBySms?: boolean;
};

/**
 * Telling somebody a call produced no booking.
 *
 * The sibling of `sendBookingConfirmations`, and it exists because that
 * function could not be stretched to cover this: every message it builds needs
 * a window, an address and a fee, and a callback has none of the three.
 *
 * Until this existed a callback reached nobody. Both intake paths sent only on
 * `action.kind === "book"`, so the one outcome that exists *because* a person
 * has to ring somebody back was the one outcome no person heard about — the
 * owner found it by opening the app, if he opened the app.
 *
 * Best-effort throughout, like its sibling: the lead is recorded either way and
 * no delivery failure may unmake it.
 */
export async function sendCallbackAlert(input: CallbackNotification): Promise<void> {
  const database = getSupabaseAdmin();
  const attempts: Attempt[] = [];

  const note = (attempt: Omit<Attempt, "at">) =>
    attempts.push({ ...attempt, at: new Date().toISOString() });

  const facts: CallbackFacts = {
    businessName: input.context.businessName,
    businessPhone: input.context.businessPhone,
    contactName: input.contactName,
    customerPhone: input.phone,
    description: input.description,
    urgency: input.urgency,
    when: input.when,
    intakeAnswers: input.intakeAnswers,
    link: input.origin ? `${input.origin.replace(/\/+$/, "")}/booking-requests` : undefined,
  };

  // The same claim the booking sender takes, for the same reason: a retried
  // tool call must not put the same lead on the owner's phone twice.
  const { data: claimed } = await database
    .from("booking_requests")
    .update({ confirmed_notified_at: new Date().toISOString() })
    .eq("id", input.requestId)
    .is("confirmed_notified_at", null)
    .select("id")
    .maybeSingle();

  if (!claimed) return;

  const { data: settings } = await database
    .from("messaging_settings")
    .select("messaging_service_sid")
    .eq("organization_id", input.organizationId)
    .maybeSingle();

  const messagingServiceSid = String(settings?.messaging_service_sid ?? "");

  /*
   * The owner first, and that ordering is deliberate.
   *
   * On a booking the customer is worst off without their confirmation. Here it
   * is the other way round: the customer has just been told somebody will ring
   * them, and the only thing that makes that true is this message arriving.
   */
  const ownerPhone = input.owner?.phone ?? "";
  if (messagingServiceSid && ownerPhone) {
    const sent = await sendOwnerSms({
      organizationId: input.organizationId,
      to: ownerPhone,
      body: ownerCallbackSms(facts),
      messagingServiceSid,
    });
    note({
      channel: "sms",
      to: ownerPhone,
      audience: "owner",
      ok: sent.ok,
      ref: sent.ok ? sent.providerMessageId : undefined,
      detail: sent.ok ? sent.status : `${sent.errorCode}: ${sent.errorDetail}`,
    });
  } else if (!ownerPhone) {
    note({
      channel: "sms",
      to: "",
      audience: "owner",
      ok: false,
      detail:
        "This business has not set a booking-alert phone number. Set one at Settings → Booking alerts.",
    });
  }

  const ownerEmail = input.owner?.email ?? "";
  if (ownerEmail) {
    const message = ownerCallbackEmail(facts);
    const sent = await sendEmail({
      organizationId: input.organizationId,
      to: ownerEmail,
      subject: message.subject,
      text: message.text,
      html: message.html,
      from: emailSender(facts.businessName, process.env.BOOKING_EMAIL_FROM ?? ""),
    });
    note({
      channel: "email",
      to: ownerEmail,
      audience: "owner",
      ok: sent.ok,
      ref: sent.ok ? sent.id : undefined,
      detail: sent.ok ? sent.id : `${sent.errorCode}: ${sent.errorDetail}`,
    });
  }

  // The customer, so the promise made out loud has something behind it.
  if (input.customerAlreadyToldBySms) {
    note({
      channel: "sms",
      to: input.phone,
      audience: "customer",
      ok: true,
      detail: "Confirmed in the text thread itself; a second copy was not sent.",
    });
  } else if (messagingServiceSid && input.phone) {
    /*
     * Consent first, and only then the text.
     *
     * This used to write the consent with a source the database does not
     * accept, ignore the refusal, and text anyway, so these confirmations went
     * out with nothing on file behind them. It also wrote `opted_out_at: null`,
     * which would have quietly undone a customer's earlier STOP.
     */
    const { data: existing } = await database
      .from("messaging_consent")
      .select("opted_in_at, opted_out_at")
      .eq("organization_id", input.organizationId)
      .eq("customer_id", input.customerId)
      .eq("channel", "sms")
      .eq("scope", "transactional")
      .maybeSingle();

    const step = callbackConsentStep(
      existing
        ? {
            optedInAt: existing.opted_in_at ? String(existing.opted_in_at) : null,
            optedOutAt: existing.opted_out_at ? String(existing.opted_out_at) : null,
          }
        : null,
    );

    // Recorded only where nothing is on file; a STOP stands. Whether the text
    // may go is then sendSms's call, like every other text.
    if (step.record) {
      await database.from("messaging_consent").upsert(
        {
          organization_id: input.organizationId,
          customer_id: input.customerId,
          channel: "sms",
          scope: "transactional",
          opted_in_at: new Date().toISOString(),
          opted_out_at: null,
          source: "verbal",
          proof_text: "Caller gave this number on a phone call and asked to be called back.",
        },
        { onConflict: "customer_id,channel,scope", ignoreDuplicates: true },
      );
    }

    const body = customerCallbackSms(facts);
    const result = await sendSms({
      organizationId: input.organizationId,
      customerId: input.customerId,
      to: input.phone,
      body,
      messagingServiceSid,
    });
    note({
      channel: "sms",
      to: input.phone,
      audience: "customer",
      ok: result.ok,
      ref: result.ok ? result.providerMessageId : undefined,
      detail: result.ok ? result.status : `${result.errorCode}: ${result.errorDetail}`,
    });
    if (result.ok || result.errorCode !== STOPPED_ERROR) {
      await recordOutbound({
        database,
        organizationId: input.organizationId,
        customerId: input.customerId,
        body,
        result,
      });
    }
  }

  try {
    await database
      .from("booking_requests")
      .update({ notification_results: attempts })
      .eq("id", input.requestId);
  } catch {
    // Deliberately silent, like its sibling.
  }
}

export type WebsiteRequestNotification = {
  requestId: string;
  organizationId: string;
  businessName: string;
  facts: WebsiteRequestFacts;
  /** Where this business wants booking alerts sent. */
  owner?: { email: string; phone: string };
  messagingServiceSid: string;
};

/**
 * Telling the owner a request came in from their own website.
 *
 * Owner only: the customer hears from the assistant in their own thread, or,
 * without consent to texts, from the owner. Sent once per request because the
 * intake function hands out "not a duplicate" exactly once per website
 * reference; it deliberately does not take the `confirmed_notified_at` claim
 * the booking and callback senders use, since that would silence the owner's
 * alert when the assistant later books this same request.
 *
 * Best-effort like its siblings: the request is saved either way.
 */
export async function sendWebsiteRequestAlert(input: WebsiteRequestNotification): Promise<void> {
  await sendOwnerRequestAlert({
    requestId: input.requestId,
    organizationId: input.organizationId,
    businessName: input.businessName,
    owner: input.owner,
    messagingServiceSid: input.messagingServiceSid,
    sms: ownerWebsiteRequestSms(input.facts),
    email: ownerWebsiteRequestEmail(input.facts),
  });
}

/**
 * Telling the owner how Maya's call back went, when it is theirs to pick up:
 * nobody answered, or she reached them and nothing was booked. A call that
 * booked a visit is announced by the booking itself.
 */
export async function sendCallbackOutcomeAlert(input: {
  requestId: string;
  organizationId: string;
  businessName: string;
  owner?: { email: string; phone: string };
  messagingServiceSid: string;
  facts: CallbackOutcomeFacts;
}): Promise<void> {
  await sendOwnerRequestAlert({
    requestId: input.requestId,
    organizationId: input.organizationId,
    businessName: input.businessName,
    owner: input.owner,
    messagingServiceSid: input.messagingServiceSid,
    sms: ownerCallbackOutcomeSms(input.facts),
    email: ownerCallbackOutcomeEmail(input.facts),
  });
}

/** One owner alert about a request, by text and email, written down on the request. */
async function sendOwnerRequestAlert(input: {
  requestId: string;
  organizationId: string;
  businessName: string;
  owner?: { email: string; phone: string };
  messagingServiceSid: string;
  sms: string;
  email: { subject: string; text: string; html: string };
}): Promise<void> {
  const database = getSupabaseAdmin();
  const attempts: Attempt[] = [];
  const note = (attempt: Omit<Attempt, "at">) =>
    attempts.push({ ...attempt, at: new Date().toISOString(), phase: "request" });

  const ownerPhone = input.owner?.phone ?? "";
  if (input.messagingServiceSid && ownerPhone) {
    const sent = await sendOwnerSms({
      organizationId: input.organizationId,
      to: ownerPhone,
      body: input.sms,
      messagingServiceSid: input.messagingServiceSid,
    });
    note({
      channel: "sms",
      to: ownerPhone,
      audience: "owner",
      ok: sent.ok,
      ref: sent.ok ? sent.providerMessageId : undefined,
      detail: sent.ok ? sent.status : `${sent.errorCode}: ${sent.errorDetail}`,
    });
  } else if (!ownerPhone) {
    note({
      channel: "sms",
      to: "",
      audience: "owner",
      ok: false,
      detail: "This business has not set a booking-alert phone number. Set one at Settings → Booking alerts.",
    });
  }

  const ownerEmail = input.owner?.email ?? "";
  if (ownerEmail) {
    const sent = await sendEmail({
      to: ownerEmail,
      subject: input.email.subject,
      text: input.email.text,
      html: input.email.html,
      from: emailSender(input.businessName, process.env.BOOKING_EMAIL_FROM ?? ""),
    });
    note({
      channel: "email",
      to: ownerEmail,
      audience: "owner",
      ok: sent.ok,
      ref: sent.ok ? sent.id : undefined,
      detail: sent.ok ? sent.id : `${sent.errorCode}: ${sent.errorDetail}`,
    });
  }

  try {
    const { data: prior } = await database
      .from("booking_requests")
      .select("notification_results")
      .eq("id", input.requestId)
      .maybeSingle();
    const before = Array.isArray(prior?.notification_results) ? prior.notification_results : [];
    await database
      .from("booking_requests")
      .update({ notification_results: [...before, ...attempts] })
      .eq("id", input.requestId);
  } catch {
    // Deliberately silent, like its siblings.
  }
}

export type ResendResult = {
  /** The booking found for this customer, or none. */
  found: boolean;
  held: boolean;
  slotLabel: string;
  sent: { channel: "sms" | "email"; to: string; ok: boolean; detail: string }[];
};

/**
 * Sending a customer their booking link again, on a call where they say it
 * never arrived.
 *
 * Their latest open booking: a time held for payment or a confirmed visit.
 * Sent now and awaited, so Maya is told what actually happened (sent, or why
 * not) rather than promising something nothing did. The same consent ledger
 * as every text: a customer who texted STOP is not texted again, and the
 * resend never records a new opt-in.
 */
export async function resendBookingLink(input: {
  organizationId: string;
  customerId: string;
  channel: "text" | "email" | "both";
  /** An email the caller gave on this call, when theirs on file is wrong or missing. */
  email?: string;
}): Promise<ResendResult> {
  const database = getSupabaseAdmin();
  const { data } = await database
    .from("booking_requests")
    .select(
      "id, public_token, status, phone, email, contact_name, first_name, last_name, description, address_line_1, city, arrival_window_start, arrival_window_end, expires_at, deposit_cents, language, notification_results",
    )
    .eq("organization_id", input.organizationId)
    .eq("customer_id", input.customerId)
    .in("status", ["awaiting_payment", "confirmed", "scheduled"])
    .not("arrival_window_start", "is", null)
    .order("created_at", { ascending: false })
    .limit(10);

  // Only a visit still to come: a hold that has not run out, or a confirmed
  // visit whose window has not ended (liveVisit). A past appointment is never
  // re-sent as though it were the one they have booked.
  const now = new Date();
  const rows = (data ?? []) as Record<string, unknown>[];
  const row =
    rows.find((candidate) =>
      liveVisit(
        [
          {
            status: String(candidate.status ?? ""),
            arrival_window_start: (candidate.arrival_window_start as string | null) ?? null,
            arrival_window_end: (candidate.arrival_window_end as string | null) ?? null,
            expires_at: (candidate.expires_at as string | null) ?? null,
          },
        ],
        now,
      ),
    ) ?? null;
  const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const start = str(row?.arrival_window_start);
  const end = str(row?.arrival_window_end);
  const token = str(row?.public_token);
  if (!row || !start || !end || !token) return { found: false, held: false, slotLabel: "", sent: [] };

  const loaded = await loadContextFor(database, input.organizationId);
  const timeZone = loaded.timeZone;
  // The fee this booking was made at, not today's: a held customer pays the
  // amount on their Checkout session, so the message quotes that amount.
  const agreedCents = Number(row.deposit_cents);
  const context =
    Number.isFinite(agreedCents) && agreedCents > 0
      ? { ...loaded.context, diagnosticFee: feeLabel(agreedCents) }
      : loaded.context;
  const held = str(row.status) === "awaiting_payment";
  const notification: BookingNotification = {
    requestId: str(row.id),
    organizationId: input.organizationId,
    customerId: input.customerId,
    publicToken: token,
    phone: str(row.phone),
    context,
    contactName: str(row.contact_name) || [str(row.first_name), str(row.last_name)].filter(Boolean).join(" "),
    description: str(row.description),
    address: { line1: str(row.address_line_1), city: str(row.city) },
    slot: { start, end },
    timeZone,
    origin: process.env.NEXT_PUBLIC_APP_URL ?? "",
    held,
    language: str(row.language) || undefined,
  };
  const facts = factsFor(notification);
  const customerFacts = customerFactsFor(notification, facts);
  const state: BookingMessageState = held ? "held" : "confirmed";
  const sent: ResendResult["sent"] = [];

  // A customer who replied STOP is refused by sendSms; a resend never records an opt-in.
  if (input.channel === "text" || input.channel === "both") {
    const phone = notification.phone;
    const { data: settings } = await database
      .from("messaging_settings")
      .select("messaging_service_sid")
      .eq("organization_id", input.organizationId)
      .maybeSingle();
    const messagingServiceSid = String(settings?.messaging_service_sid ?? "");
    if (!phone) {
      sent.push({ channel: "sms", to: "", ok: false, detail: "No phone number on the booking." });
    } else if (!messagingServiceSid) {
      sent.push({ channel: "sms", to: phone, ok: false, detail: "Texting is not set up for this business." });
    } else {
      const body = customerConfirmationSms(customerFacts, state);
      const result = await sendSms({
        organizationId: input.organizationId,
        customerId: input.customerId,
        to: phone,
        body,
        messagingServiceSid,
      });
      sent.push({
        channel: "sms",
        to: phone,
        ok: result.ok,
        detail: result.ok ? result.status : `${result.errorCode}: ${result.errorDetail}`,
      });
      if (result.ok || result.errorCode !== STOPPED_ERROR) {
        await recordOutbound({ database, organizationId: input.organizationId, customerId: input.customerId, body, result });
      }
    }
  }

  if (input.channel === "email" || input.channel === "both") {
    let email = (input.email ?? "").trim() || str(row.email);
    if (!email) {
      const { data: customer } = await database.from("customers").select("email").eq("id", input.customerId).maybeSingle();
      email = str(customer?.email);
    }
    if (!email || !looksLikeEmail(email)) {
      sent.push({ channel: "email", to: email, ok: false, detail: "No usable email address." });
    } else {
      const message = confirmationEmail(customerFacts, state);
      const result = await sendEmail({
        organizationId: input.organizationId,
        contactButtons: true,
        to: email,
        subject: message.subject,
        text: message.text,
        html: message.html,
        from: emailSender(facts.businessName, process.env.BOOKING_EMAIL_FROM ?? ""),
      });
      sent.push({ channel: "email", to: email, ok: result.ok, detail: result.ok ? result.id : `${result.errorCode}: ${result.errorDetail}` });
    }
  }

  // Kept with the booking's other attempts, so "did they get it?" has one answer.
  try {
    const prior = Array.isArray(row.notification_results) ? row.notification_results : [];
    const at = new Date().toISOString();
    await database
      .from("booking_requests")
      .update({
        notification_results: [
          ...prior,
          ...sent.map((attempt) => ({ ...attempt, audience: "customer", phase: "resend", at })),
        ],
      })
      .eq("id", notification.requestId);
  } catch {
    // Deliberately silent.
  }

  return { found: true, held, slotLabel: customerFacts.slotLabel, sent };
}

async function loadContextFor(database: Database, organizationId: string) {
  const { context, timeZone } = await loadIntakeContext({ database, organizationId, isFirstReply: false });
  return { context, timeZone };
}
