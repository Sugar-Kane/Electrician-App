import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { readSmsNumberSuppression, readSmsConsent } from "@/lib/manual-sms-consent";
import { phoneMatches, textRefusal } from "@/lib/messaging-rules";
import { evaluate } from "@/lib/compliance/engine";
import { toE164 } from "@/lib/phone-format";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { publicOrigin, webhookUrlCandidates } from "@/lib/twilio-webhook-url";
import {
  activeInboundCall,
  type ActiveTwilioCall,
} from "@/lib/twilio-transfer";

/**
 * Twilio REST access over fetch.
 *
 * Deliberately not the twilio SDK: sending one message and validating one
 * signature is a few lines each, and the SDK is a large dependency to carry for
 * that. If webhooks, media, or Conversations arrive later, revisit.
 */

type TwilioCredentials = { accountSid: string; authToken: string };

function credentials(): TwilioCredentials | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) return null;
  return { accountSid, authToken };
}

export function isTwilioConfigured() {
  return credentials() !== null;
}

export function matchesTwilioAccountSid(accountSid: string) {
  return credentials()?.accountSid === accountSid;
}

function twilioAuthorization(auth: TwilioCredentials) {
  return `Basic ${Buffer.from(`${auth.accountSid}:${auth.authToken}`).toString("base64")}`;
}

export type TwilioCallDetails = {
  sid: string;
  from: string;
  to: string;
  status: string;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
};

function asIsoDate(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Read the authoritative phone numbers and timing for a signed CallSid. */
export async function fetchTwilioCall(
  callSid: string,
): Promise<TwilioCallDetails | null> {
  const auth = credentials();
  if (!auth) return null;

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Calls/${callSid}.json`,
      {
        headers: { Authorization: twilioAuthorization(auth) },
        cache: "no-store",
      },
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as Record<string, unknown>;
    const duration =
      typeof payload.duration === "string" && /^\d+$/.test(payload.duration)
        ? Number(payload.duration)
        : null;

    return {
      sid: typeof payload.sid === "string" ? payload.sid : "",
      from: typeof payload.from === "string" ? payload.from : "",
      to: typeof payload.to === "string" ? payload.to : "",
      status: typeof payload.status === "string" ? payload.status : "completed",
      startedAt: asIsoDate(payload.start_time),
      endedAt: asIsoDate(payload.end_time),
      durationSeconds: Number.isSafeInteger(duration) ? duration : null,
    };
  } catch {
    return null;
  }
}

/** Find the parent leg Twilio still controls for a caller currently speaking to xAI. */
export async function findActiveInboundTwilioCall(input: {
  from: string;
  to: string;
}): Promise<ActiveTwilioCall | null> {
  const auth = credentials();
  if (!auth) return null;

  const query = new URLSearchParams({
    From: input.from,
    To: input.to,
    Status: "in-progress",
    PageSize: "20",
  });

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Calls.json?${query}`,
      {
        headers: { Authorization: twilioAuthorization(auth) },
        cache: "no-store",
        signal: AbortSignal.timeout(4_000),
      },
    );
    if (!response.ok) return null;
    return activeInboundCall(await response.json(), input);
  } catch {
    return null;
  }
}

/**
 * How many people are on an incoming call to this number right now, or null
 * when Twilio couldn't be asked. Only callers who rang in count: a call the
 * business placed is never "to" its own number.
 */
export async function countInboundCallsInProgress(input: { to: string }): Promise<number | null> {
  const auth = credentials();
  const to = toE164(input.to);
  if (!auth || !to) return null;

  const query = new URLSearchParams({ To: to, Status: "in-progress", PageSize: "50" });
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Calls.json?${query}`, {
      headers: { Authorization: twilioAuthorization(auth) },
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { calls?: unknown };
    if (!Array.isArray(payload.calls)) return null;
    return payload.calls.filter((call) => {
      if (typeof call !== "object" || call === null) return false;
      const row = call as Record<string, unknown>;
      return row.status === "in-progress" && row.direction === "inbound" && !row.parent_call_sid && toE164(String(row.to ?? "")) === to;
    }).length;
  } catch {
    return null;
  }
}

export type TwilioRedirectResult =
  | { ok: true; callSid: string; status: string }
  | { ok: false; errorCode: string; errorDetail: string };

/** Replace the TwiML on a live call, which ends the xAI leg and starts the transfer. */
export async function redirectTwilioCall(input: {
  callSid: string;
  twiml: string;
}): Promise<TwilioRedirectResult> {
  const auth = credentials();
  if (!auth) {
    return {
      ok: false,
      errorCode: "not_configured",
      errorDetail: "Twilio is not configured.",
    };
  }

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Calls/${input.callSid}.json`,
      {
        method: "POST",
        headers: {
          Authorization: twilioAuthorization(auth),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ Twiml: input.twiml }),
      },
    );
    const payload = (await response.json()) as {
      sid?: string;
      status?: string;
      code?: number;
      message?: string;
    };
    if (!response.ok || !payload.sid) {
      return {
        ok: false,
        errorCode: String(payload.code ?? response.status),
        errorDetail: payload.message ?? "Twilio could not redirect the call.",
      };
    }
    return {
      ok: true,
      callSid: payload.sid,
      status: payload.status ?? "in-progress",
    };
  } catch {
    return {
      ok: false,
      errorCode: "network_error",
      errorDetail: "Could not reach Twilio.",
    };
  }
}

/** Fetch recording bytes without ever putting Twilio credentials in a browser. */
export async function fetchTwilioRecordingMedia(input: {
  recordingSid: string;
  range?: string | null;
}): Promise<Response | null> {
  const auth = credentials();
  if (!auth) return null;

  const headers: Record<string, string> = {
    Authorization: twilioAuthorization(auth),
  };
  if (input.range) headers.Range = input.range;

  try {
    return await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Recordings/${input.recordingSid}.mp3`,
      { headers, cache: "no-store" },
    );
  } catch {
    return null;
  }
}

export type TwilioSendResult =
  | { ok: true; providerMessageId: string; status: string }
  | { ok: false; errorCode: string; errorDetail: string };

/** The errorCode of a text refused because the customer replied STOP. */
export const STOPPED_ERROR = "replied_stop";

/**
 * Send one SMS to a customer: the one consent check for every text.
 *
 * Load both the customer's preferences and the business's number-level
 * opt-outs. If either lookup fails, stop before reaching Twilio.
 *
 * The Messaging Service is the tenant's, the credentials are the platform's:
 * that is the ISV shape the schema already assumes, with each tenant owning a
 * messaging service, brand, and campaign under one Twilio account.
 */
export async function sendSms(input: {
  /** The business sending, and the customer it goes to. Consent is read for exactly this pair. */
  organizationId: string;
  customerId: string;
  to: string;
  body: string;
  messagingServiceSid: string;
  statusCallbackUrl?: string;
  /** Pictures sent with the text (MMS), at most ten public URLs. */
  mediaUrls?: string[];
}): Promise<TwilioSendResult> {
  if (!input.organizationId || !input.customerId) {
    return { ok: false, errorCode: "consent_unavailable", errorDetail: "Select a customer before sending a text." };
  }
  const database = asFlexibleClient(getSupabaseAdmin());
  const [consent, numberStopped] = await Promise.all([
    readSmsConsent(database, input.organizationId, input.customerId),
    readSmsNumberSuppression(database, input.organizationId, input.to),
  ]);
  if (consent === "unknown" || numberStopped === "unknown") {
    return { ok: false, errorCode: "consent_unavailable", errorDetail: "Text preferences could not be checked. Try again before sending." };
  }
  const refusal = textRefusal(consent) ?? (numberStopped ? "This number opted out of texts from your business." : null);
  const decision = evaluate("send_text", { textRefusal: refusal ?? undefined });
  if (!decision.allowed) return { ok: false, errorCode: STOPPED_ERROR, errorDetail: decision.primary?.message ?? "" };
  return postSms(input);
}

/**
 * Alert the business's own owner (a new booking, a payment) at the alert
 * number in their notification settings.
 *
 * Not a customer, so no customer consent applies: the owner set this number
 * up to be texted. Sends only to that number, read fresh here, so this path
 * cannot be used to reach anybody else.
 */
export async function sendOwnerSms(input: {
  organizationId: string;
  to: string;
  body: string;
  messagingServiceSid: string;
}): Promise<TwilioSendResult> {
  const { data, error } = await getSupabaseAdmin()
    .from("organizations")
    .select("owner_notification_phone")
    .eq("id", input.organizationId)
    .maybeSingle();
  const alertNumber = typeof data?.owner_notification_phone === "string" ? data.owner_notification_phone : "";
  if (error || !phoneMatches(alertNumber, input.to)) {
    return {
      ok: false,
      errorCode: "not_owner_number",
      errorDetail: "That is not this business's alert number, so the owner alert was not sent.",
    };
  }
  const stopped = await readSmsNumberSuppression(asFlexibleClient(getSupabaseAdmin()), input.organizationId, input.to);
  if (stopped === "unknown") return { ok: false, errorCode: "consent_unavailable", errorDetail: "Text preferences could not be checked." };
  if (stopped) return { ok: false, errorCode: STOPPED_ERROR, errorDetail: "This number opted out of texts from your business." };
  return postSms(input);
}

/** The Twilio call itself. Private, so nothing can text a customer without the check above. */
async function postSms(input: {
  to: string;
  body: string;
  messagingServiceSid: string;
  statusCallbackUrl?: string;
  mediaUrls?: string[];
}): Promise<TwilioSendResult> {
  const auth = credentials();
  if (!auth) {
    return {
      ok: false,
      errorCode: "not_configured",
      errorDetail: "Twilio credentials are not configured for this deployment.",
    };
  }

  const form = new URLSearchParams({
    To: input.to,
    Body: input.body,
    MessagingServiceSid: input.messagingServiceSid,
  });
  if (input.statusCallbackUrl)
    form.set("StatusCallback", input.statusCallbackUrl);
  for (const url of (input.mediaUrls ?? []).slice(0, 10)) form.append("MediaUrl", url);

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: twilioAuthorization(auth),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form,
      },
    );

    const payload = (await response.json()) as {
      sid?: string;
      status?: string;
      code?: number;
      message?: string;
    };

    if (!response.ok || !payload.sid) {
      return {
        ok: false,
        // 21610 is the STOP list. It means a customer opted out at the carrier
        // without us seeing the inbound, so the local ledger is behind.
        errorCode: String(payload.code ?? response.status),
        errorDetail: payload.message ?? "Twilio rejected the message.",
      };
    }

    return {
      ok: true,
      providerMessageId: payload.sid,
      status: payload.status ?? "queued",
    };
  } catch {
    return {
      ok: false,
      errorCode: "network_error",
      errorDetail: "Could not reach Twilio.",
    };
  }
}

export type TwilioCallResult =
  | { ok: true; callSid: string }
  | { ok: false; errorCode: string; errorDetail: string };

/**
 * Ring a customer from the business's number.
 *
 * Twilio fetches `twimlUrl` once they pick up, with `AnsweredBy` set, because
 * answering-machine detection is on: a person is handed to the assistant and a
 * voicemail gets a short message instead of an assistant talking to a beep.
 */
export async function placeCall(input: {
  to: string;
  from: string;
  twimlUrl: string;
  statusCallbackUrl: string;
  /**
   * Where Twilio reports "person or machine" once it knows. With this set the
   * call is put through the moment it is answered, instead of after a pause
   * while Twilio listens, and a machine is dealt with when the verdict comes.
   */
  machineDetectionCallbackUrl?: string;
}): Promise<TwilioCallResult> {
  const auth = credentials();
  if (!auth) {
    return { ok: false, errorCode: "not_configured", errorDetail: "Twilio credentials are not configured for this deployment." };
  }

  const form = new URLSearchParams({
    To: input.to,
    From: input.from,
    Url: input.twimlUrl,
    Method: "POST",
    StatusCallback: input.statusCallbackUrl,
    StatusCallbackMethod: "POST",
    MachineDetection: "DetectMessageEnd",
    Timeout: "25",
  });
  form.append("StatusCallbackEvent", "completed");
  if (input.machineDetectionCallbackUrl) {
    form.append("AsyncAmd", "true");
    form.append("AsyncAmdStatusCallback", input.machineDetectionCallbackUrl);
    form.append("AsyncAmdStatusCallbackMethod", "POST");
  }

  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Calls.json`, {
      method: "POST",
      headers: { Authorization: twilioAuthorization(auth), "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    const payload = (await response.json().catch(() => ({}))) as { sid?: string; code?: number; message?: string };
    if (!response.ok || !payload.sid) {
      return {
        ok: false,
        errorCode: String(payload.code ?? response.status),
        errorDetail: payload.message ?? "Twilio refused the call.",
      };
    }
    return { ok: true, callSid: payload.sid };
  } catch {
    return { ok: false, errorCode: "network_error", errorDetail: "Could not reach Twilio." };
  }
}

export type TwilioMessageStatus =
  | { known: true; status: string; errorCode: string; errorMessage: string }
  | { known: false; reason: string };

/**
 * What Twilio says now about one text it was given.
 *
 * Read-only. Used by the support console's Check delivery, which reconciles
 * a status the callback may never have delivered. No answer is "unknown",
 * never "delivered" or "failed".
 */
export async function fetchTwilioMessage(messageSid: string): Promise<TwilioMessageStatus> {
  const auth = credentials();
  if (!auth) return { known: false, reason: "Twilio isn't configured on this deployment." };
  if (!/^(SM|MM)[0-9a-f]{32}$/i.test(messageSid)) return { known: false, reason: "No Twilio reference was saved for this text." };

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Messages/${messageSid}.json`,
      { headers: { Authorization: twilioAuthorization(auth) }, signal: AbortSignal.timeout(8_000) },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      status?: string;
      error_code?: number | null;
      error_message?: string | null;
    };
    if (!response.ok || !payload.status) {
      return { known: false, reason: `Twilio answered ${response.status} without a status.` };
    }
    return {
      known: true,
      status: payload.status,
      errorCode: payload.error_code ? String(payload.error_code) : "",
      errorMessage: payload.error_message ?? "",
    };
  } catch {
    return { known: false, reason: "Couldn't reach Twilio." };
  }
}

/**
 * Verify that a webhook really came from Twilio.
 *
 * Without this the inbound endpoint is an open door: anyone who knows the URL
 * could post a fake STOP for another customer, or inject messages into a
 * tenant's thread. Twilio signs the full URL plus the sorted POST body with the
 * account auth token.
 */
export function verifyTwilioSignature(input: {
  signature: string | null;
  /** Every URL the request could have been signed against. */
  url: string | string[];
  params: Record<string, string>;
}): boolean {
  const auth = credentials();
  if (!auth || !input.signature) return false;

  const urls = Array.isArray(input.url) ? input.url : [input.url];
  const provided = Buffer.from(input.signature);

  return urls.some((url) => {
    const payload = Object.keys(input.params)
      .sort()
      .reduce((accumulator, key) => accumulator + key + input.params[key], url);

    const expected = Buffer.from(
      createHmac("sha1", auth.authToken)
        .update(Buffer.from(payload, "utf-8"))
        .digest("base64"),
    );
    if (expected.length !== provided.length) return false;
    return timingSafeEqual(expected, provided);
  });
}

/**
 * The URLs this webhook request might have been signed against.
 *
 * Wraps the pure reconstruction with the headers Vercel actually sets.
 */
export function twilioWebhookUrls(request: Request): string[] {
  return webhookUrlCandidates({
    configuredOrigin: process.env.NEXT_PUBLIC_APP_URL,
    requestUrl: request.url,
    forwardedProto: request.headers.get("x-forwarded-proto"),
    forwardedHost: request.headers.get("x-forwarded-host"),
    host: request.headers.get("host"),
  });
}

/** The public origin this webhook arrived on, for URLs handed back to Twilio. */
export function twilioPublicOrigin(request: Request): string {
  return publicOrigin({
    requestUrl: request.url,
    forwardedProto: request.headers.get("x-forwarded-proto"),
    forwardedHost: request.headers.get("x-forwarded-host"),
    host: request.headers.get("host"),
    fallbackOrigin: process.env.NEXT_PUBLIC_APP_URL,
  });
}
