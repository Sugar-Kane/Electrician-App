import "server-only";

import { sendBookingConfirmations, sendCallbackAlert } from "@/lib/booking-notifications";
import { readInboundText, type IntakeTurn } from "@/lib/claude";
import {
  holdMinutesFor,
  bookingNeedsReviewReply,
  heldReply,
} from "@/lib/booking-hold";
import { callsFor } from "@/lib/customer-context";
import { earlierCallsForText } from "@/lib/customer-context-rules";
import { readLanguage, readLanguageSource } from "@/lib/customer-language";
import { localeFor, phrasesFor } from "@/lib/intake-phrases";
import {
  conversationVisit,
  loadIntakeContext,
  openWebsiteRequest,
  recordBookingRequest,
  recordDetectedLanguage,
  slotLabel,
} from "@/lib/intake-shared";
import { checkAddressCounty } from "@/lib/service-area";
import {
  buildIntakeSystemPrompt,
  decideIntakeAction,
  outsideAreaAction,
  splitName,
  photoInvitation,
  type IntakeAction,
  type IntakeDecision,
} from "@/lib/sms-intake";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sendSms } from "@/lib/twilio";

/**
 * Answer an inbound customer text, and schedule from it when there is enough
 * to schedule on.
 *
 * Runs from the Twilio webhook, so there is no session: it uses the service
 * role and scopes every read and write by the organization the message
 * arrived for.
 *
 * Never throws. The customer's message has already been recorded by the time
 * this runs; a model outage or a Twilio failure must not undo that.
 */

export type IntakeOutcome =
  | { handled: false; reason: string }
  | { handled: true; action: IntakeAction["kind"]; requestId?: string; jobId?: string };

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** The service address as the model read it from the thread, for a time it is about to offer. */
function spokenAddress(decision: IntakeDecision | null) {
  const said = (key: string) => text(decision?.input[key]).trim();
  return { line1: said("address_line_1"), city: said("city"), postalCode: said("postal_code") };
}

const MAX_HISTORY_TURNS = 20;

export async function handleInboundText(input: {
  organizationId: string;
  conversationId: string;
  customerId: string;
  phone: string;
  body: string;
  /**
   * When this message was saved. Several texts sent seconds apart ("skip",
   * "actually", a photo) each start a run; only the newest is answered, with
   * all of them in its history.
   */
  receivedAt?: string;
}): Promise<IntakeOutcome> {
  try {
    const database = getSupabaseAdmin();

    const [{ data: history }, { data: customer }] = await Promise.all([
      database
        .from("messages")
        .select("direction, body, created_at, media")
        .eq("conversation_id", input.conversationId)
        .order("created_at", { ascending: false })
        .limit(MAX_HISTORY_TURNS),
      database
        .from("customers")
        .select("preferred_language, language_source")
        .eq("id", input.customerId)
        .maybeSingle(),
    ]);

    const {
      context,
      messagingServiceSid,
      timeZone,
      owner,
      organizationSlug,
      diagnosticMinutes,
      baseState,
      serviceCounties,
    } = await loadIntakeContext({
      database,
      organizationId: input.organizationId,
      // The opt-out rides the first thing this system ever says to them.
      isFirstReply: (history ?? []).every((row) => row.direction === "inbound"),
      // What we believed before this message. `decideIntakeAction` applies the
      // detection to it and hands back what to say and what to store.
      language: readLanguage(customer?.preferred_language),
      languageSource: readLanguageSource(customer?.language_source),
    });

    const turns: IntakeTurn[] = (history ?? [])
      .slice()
      .reverse()
      .map((row) => ({
        role: row.direction === "inbound" ? ("user" as const) : ("assistant" as const),
        text: [text(row.body), Array.isArray(row.media) && row.media.length ? `[Customer attached ${row.media.length} photo(s) for the electrician.]` : ""].filter(Boolean).join(" "),
      }))
      .filter((turn) => turn.text.length > 0);

    // A conversation the assistant opened about a website request: the form is
    // what the customer said first, and without it the assistant would ask
    // again for the name, address and problem they have already given.
    const website = await openWebsiteRequest(database, {
      organizationId: input.organizationId,
      conversationId: input.conversationId,
    });
    if (website) turns.unshift({ role: "user", text: website.turn });

    // A customer who phoned before texting: what came of the call goes first,
    // so the text picks up from it rather than asking everything again.
    const calls = earlierCallsForText({
      calls: await callsFor(database, input.organizationId, input.customerId),
      timeZone,
      now: new Date(),
    });
    if (calls) turns.unshift({ role: "user", text: calls });

    // The conversation must start with the customer, and the newest inbound
    // message is the one being answered.
    while (turns.length > 0 && turns[0]!.role !== "user") turns.shift();
    if (turns.length === 0 || turns[turns.length - 1]!.text !== input.body) {
      turns.push({ role: "user", text: input.body });
    }

    context.intakeBeforeOffer = true;
    context.emailCopy = true;
    context.photoOfferHandled = turns.some((turn) => turn.role === "assistant" &&
      (turn.text.includes(photoInvitation("en")) || turn.text.includes(photoInvitation("es"))));

    // A visit this conversation already holds or has booked. While there is
    // one, the reply is about that visit: never a second hold or payment link.
    const visit = await conversationVisit(database, {
      organizationId: input.organizationId,
      conversationId: input.conversationId,
    });
    if (visit) {
      const nowIso = new Date().toISOString();
      context.existingVisit = {
        state: visit.state,
        labels: {
          en: slotLabel(visit.start, visit.end, timeZone, nowIso, localeFor("en"), true),
          es: slotLabel(visit.start, visit.end, timeZone, nowIso, localeFor("es"), true),
        },
      };
    }

    const decision = await readInboundText({
      system: buildIntakeSystemPrompt(context),
      turns,
    });

    // A newer text arrived while the model was reading this one. That run
    // answers both, so this one says nothing rather than a second reply.
    if (input.receivedAt) {
      const { data: newer } = await database
        .from("messages")
        .select("id")
        .eq("conversation_id", input.conversationId)
        .eq("direction", "inbound")
        .gt("created_at", input.receivedAt)
        .limit(1);
      if (newer && newer.length > 0) return { handled: false, reason: "A newer message is being answered." };
    }

    let action = decideIntakeAction({ decision, customerText: input.body, context });

    // A business that serves only some counties: a time offered or booked at
    // an address the map puts in another one becomes an offer to call them
    // back, before anything is held or a payment link goes out. The prompt
    // already says so; this is for the reply that did not listen. A lookup
    // that failed, or named no county, changes nothing.
    if (serviceCounties.length && (action.kind === "propose" || action.kind === "book")) {
      const address = action.kind === "book" ? action.address : spokenAddress(decision);
      const area = await checkAddressCounty({ ...address, state: baseState, counties: serviceCounties });
      if (area.kind === "outside") action = outsideAreaAction(action, context);
    }

    await Promise.all([
      recordExtractedName(database, input.customerId, action),
      recordDetectedLanguage(database, input.customerId, action),
      action.kind === "book" && action.email
        ? recordCustomerEmail(database, input.customerId, action.email)
        : Promise.resolve(),
    ]);

    const recorded = await recordBookingRequest({
      database,
      organizationId: input.organizationId,
      customerId: input.customerId,
      phone: input.phone,
      channel: "sms",
      conversationId: input.conversationId,
      action,
      callerText: input.body,
      model: decision ? "claude-opus-5" : null,
      decision,
      // Collected in the thread and carried through, so a text booking lands
      // with the same intake a phone booking does rather than an address and a
      // sentence.
      intakeAnswers: action.kind === "book" ? action.intakeAnswers : undefined,
      deliveryPreference: action.kind === "book" ? action.deliveryPreference : undefined,
      email: action.kind === "book" ? action.email || undefined : undefined,
      // Quoted here so it is frozen against this booking. Without it the fee
      // was stated in the conversation, agreed to in principle, and recorded
      // nowhere — which is also why nothing was ever held for payment.
      depositCents: action.kind === "book" ? context.diagnosticFeeCents : undefined,
      checkout: {
        origin: process.env.NEXT_PUBLIC_APP_URL ?? "",
        organizationSlug,
        diagnosticMinutes,
      },
    });

    const { requestId, jobId, publicToken } = recorded;

    /*
     * Already held a moment ago, by a reply to an earlier text. Its payment
     * link has gone out once and is not sent again: the customer is told
     * where that visit stands instead.
     */
    const alreadyHeld =
      action.kind === "book" && recorded.alreadyExisted
        ? await conversationVisit(database, {
            organizationId: input.organizationId,
            conversationId: input.conversationId,
          })
        : null;
    const alreadyHeldReply = alreadyHeld
      ? (() => {
          const phrases = phrasesFor(action.language);
          const label = slotLabel(
            alreadyHeld.start,
            alreadyHeld.end,
            timeZone,
            new Date().toISOString(),
            localeFor(action.language),
            true,
          );
          return alreadyHeld.state === "held"
            ? phrases.alreadyHeld(context.businessName, label, context.businessPhone)
            : phrases.alreadyBooked(context.businessName, label, context.businessPhone);
        })()
      : "";

    /*
     * A held time is not a booked one, and must not be told to the customer as
     * though it were. The intake composes "booked for Thursday 8-10am"; when
     * the slot is only reserved until the fee is paid, that sentence is
     * replaced rather than appended to.
     */
    const held =
      !recorded.alreadyExisted && action.kind === "book" && recorded.payUrl && recorded.feeCents
        ? heldReply({
            businessName: context.businessName,
            slotLabel: slotLabel(
              action.slot.start,
              action.slot.end,
              timeZone,
              new Date().toISOString(),
              localeFor(action.language),
              true,
            ),
            feeCents: recorded.feeCents,
            payUrl: recorded.payUrl,
            holdMinutes: holdMinutesFor(action.slot.start),
            businessPhone: context.businessPhone,
            language: action.language,
          })
        : "";

    const paymentProblem =
      action.kind === "book" && recorded.needsReview
        ? bookingNeedsReviewReply({
            businessPhone: context.businessPhone,
            language: action.language,
          })
        : "";

    await replyToCustomer({
      database,
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      to: input.phone,
      body: paymentProblem || alreadyHeldReply || held || action.reply,
      messagingServiceSid,
    });

    // Tell the owner. A booking taken by text used to tell nobody at all: the
    // customer got the assistant's reply in the thread and the electrician
    // found out by opening the app, which for a job at 8am the next morning is
    // too late to be a notification. The customer's copy is suppressed because
    // they have just read it in this very conversation.
    if (action.kind === "book" && requestId && publicToken && !recorded.alreadyExisted) {
      await sendBookingConfirmations({
        requestId,
        organizationId: input.organizationId,
        customerId: input.customerId,
        publicToken,
        phone: input.phone,
        context,
        contactName: action.contactName,
        description: action.description,
        address: { line1: action.address.line1, city: action.address.city },
        slot: { start: action.slot.start, end: action.slot.end },
        timeZone,
        origin: process.env.NEXT_PUBLIC_APP_URL ?? "",
        jobId,
        owner,
        intakeAnswers: action.intakeAnswers,
        deliveryPreference: action.deliveryPreference,
        email: action.email || undefined,
        language: action.language,
        customerAlreadyToldBySms: true,
        held: Boolean(recorded.payUrl),
        needsReview: recorded.needsReview,
      });
    }

    /*
     * And the callback, for the same reason one line up.
     *
     * The conversation below is marked `needs_human`, which is a flag on a list
     * somebody has to go and look at. That is not a notification either, and a
     * customer who has just been told an electrician will call them back is
     * relying on somebody being told.
     *
     * `when` is "later" on this path: a text conversation is not somebody
     * waiting on the line, and the tool that asks the question is the voice
     * one. If the text assistant ever learns to ask, it passes it here.
     */
    if (action.kind === "callback" && requestId && !recorded.alreadyExisted) {
      await sendCallbackAlert({
        requestId,
        organizationId: input.organizationId,
        customerId: input.customerId,
        phone: input.phone,
        contactName: action.contactName,
        description: action.description,
        urgency: action.urgency ?? "routine",
        when: "later",
        context,
        owner,
        origin: process.env.NEXT_PUBLIC_APP_URL ?? "",
        customerAlreadyToldBySms: true,
      });
    }

    await database
      .from("conversations")
      .update({
        // A callback needs a person. A booked visit, or a
        // question the customer still has to answer, does not.
        status:
          action.kind === "callback" || recorded.needsReview ? "needs_human" : "open",
        escalation_reason: null,
      })
      .eq("id", input.conversationId);

    return { handled: true, action: action.kind, requestId, jobId };
  } catch {
    return { handled: false, reason: "Intake failed." };
  }
}

async function recordExtractedName(
  database: ReturnType<typeof getSupabaseAdmin>,
  customerId: string,
  action: IntakeAction,
) {
  if (action.kind === "ask") return;
  const name = action.contactName?.trim();
  if (!name) return;

  const { data: customer } = await database
    .from("customers")
    .select("first_name")
    .eq("id", customerId)
    .maybeSingle();

  // Only fill in the placeholder the webhook created; never rename a customer
  // the business entered themselves.
  if (text(customer?.first_name) !== "Text") return;

  const { first, last } = splitName(name);
  await database
    .from("customers")
    .update({ first_name: first || "Text", last_name: last || null })
    .eq("id", customerId);
}

/**
 * Keep the email a customer gave for their copy, when the record has none.
 * Never overwrites one the business entered.
 */
async function recordCustomerEmail(
  database: ReturnType<typeof getSupabaseAdmin>,
  customerId: string,
  email: string,
) {
  await database.from("customers").update({ email }).eq("id", customerId).is("email", null);
}

/** Save the reply in the thread and send it. True when Twilio accepted it. */
export async function replyToCustomer(input: {
  database: ReturnType<typeof getSupabaseAdmin>;
  organizationId: string;
  conversationId: string;
  to: string;
  body: string;
  messagingServiceSid: string;
}): Promise<boolean> {
  // Somebody took the conversation over while this reply was being written:
  // theirs is the next word, not the assistant's.
  const { data: conversation } = await input.database
    .from("conversations")
    .select("assistant_paused_at")
    .eq("id", input.conversationId)
    .maybeSingle();
  if (conversation?.assistant_paused_at) return false;

  // Whose thread it is, so sendSms can check whether they replied STOP.
  const { data: thread } = await input.database
    .from("conversations")
    .select("customer_id")
    .eq("id", input.conversationId)
    .maybeSingle();
  const customerId = typeof thread?.customer_id === "string" ? thread.customer_id : "";

  const { data: inserted } = await input.database
    .from("messages")
    .insert({
      organization_id: input.organizationId,
      conversation_id: input.conversationId,
      direction: "outbound",
      body: input.body,
      status: input.messagingServiceSid ? "sending" : "failed",
      error_detail: input.messagingServiceSid ? null : "No messaging service configured.",
    })
    .select("id")
    .single();

  if (!inserted || !input.messagingServiceSid) return false;
  const messageId = String(inserted.id);

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  const result = await sendSms({
    organizationId: input.organizationId,
    customerId,
    to: input.to,
    body: input.body,
    messagingServiceSid: input.messagingServiceSid,
    statusCallbackUrl: origin ? `${origin}/api/twilio/status?message=${messageId}` : undefined,
  });

  await input.database
    .from("messages")
    .update(
      result.ok
        ? { status: "sent", provider_message_id: result.providerMessageId, sent_at: new Date().toISOString() }
        : { status: "failed", error_code: result.errorCode, error_detail: result.errorDetail },
    )
    .eq("id", messageId);

  if (result.ok) {
    await input.database
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", input.conversationId);
  }
  return result.ok;
}
