import "server-only";

import { emailSender, looksLikeEmail } from "@/lib/booking-confirmation";
import { sendEmail } from "@/lib/email";
import {
  invoiceEmail,
  invoicePreviewEmail,
  invoicePreviewSms,
  invoiceSms,
  paidInvoiceEmail,
  paidInvoiceSms,
  revisedInvoiceEmail,
  revisedInvoiceSms,
  invoiceViewUrl,
  type DeliveryAttempt,
  type DeliveryChannel,
  type InvoiceFacts,
} from "@/lib/invoice-messages";
import { onlinePaymentsEnabled } from "@/lib/invoice-online-pay";
import { invoicePdf } from "@/lib/invoice-pdf-file";
import { invoiceSendCheck } from "@/lib/payment-plan-server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { sendSms } from "@/lib/twilio";

/**
 * Getting an invoice to the person who owes the money.
 *
 * Same shape as `notifyJobChange`, and for the same reasons: best effort, never
 * throws, and every attempt is written down — including the ones that are turned
 * away for want of a phone number. The public function validates channel names
 * at runtime because MCP/API inputs begin as strings even when in-app callers
 * have a narrower TypeScript union.
 */

export type { DeliveryAttempt, DeliveryChannel };

export async function deliverInvoice(input: {
  /** The row id, not the human invoice number. */
  invoiceId: string;
  organizationId: string;
  facts: InvoiceFacts;
  customerPhone: string;
  customerEmail: string;
  /** Which channels the sender asked for. Unknown channel strings are ignored. */
  channels: string[];
  /**
   * The bill, or a preview of it. A preview never makes the invoice sent: it
   * records only that the customer has seen what they will be billed.
   */
  kind?: "invoice" | "preview" | "paid" | "revised";
  /**
   * Whose invoice it is, when the caller already knows. Found from the
   * invoice otherwise, so sendSms can check STOP whoever started it.
   */
  customerId?: string;
}): Promise<DeliveryAttempt[]> {
  const preview = input.kind === "preview";
  // A paid invoice is the customer's record, never a bill: no pay link, and it never changes the invoice's status.
  const paidCopy = input.kind === "paid";
  // An invoice the customer already holds, sent again because what they owe changed.
  const revised = input.kind === "revised";
  const database = getSupabaseAdmin();

  // A bill sent before the job is complete may not ask for more than the work
  // done allows (B&P 7159.5): every sender (the screen, the assistant,
  // ChatGPT) comes through here. A preview or a paid copy asks for nothing.
  if (!preview && !paidCopy) {
    // The compliance engine: a lapsed license bills only work done while licensed (CA-LICENSE-ACTIVE).
    const { checkCompliance } = await import("@/lib/compliance/facts-server");
    const licenseHold = (await checkCompliance("send_invoice", input.organizationId, { invoiceId: input.invoiceId })).refusal;
    if (licenseHold) {
      const at = new Date().toISOString();
      const asked = [...new Set(input.channels.filter((channel): channel is DeliveryChannel => channel === "sms" || channel === "email"))];
      return (asked.length ? asked : (["sms"] as DeliveryChannel[])).map((channel) => ({ channel, to: "", ok: false, detail: licenseHold, at }));
    }
    const allowed = await invoiceSendCheck(asFlexibleClient(database), { organizationId: input.organizationId, invoiceId: input.invoiceId });
    const reserved = allowed.ok
      ? await asFlexibleClient(database).from("invoices")
          .update({ collection_requested_at: new Date().toISOString() })
          .eq("organization_id", input.organizationId).eq("id", input.invoiceId)
          .select("id").maybeSingle()
      : null;
    if (!allowed.ok || reserved?.error || !reserved?.data) {
      const at = new Date().toISOString();
      const asked = [...new Set(input.channels.filter((channel): channel is DeliveryChannel => channel === "sms" || channel === "email"))];
      return (asked.length ? asked : (["sms"] as DeliveryChannel[])).map((channel) => ({ channel, to: "", ok: false, detail: allowed.ok ? "Payment could not be reserved against the signed agreement. Review the job before sending." : allowed.error, at }));
    }
  }

  // Read off the invoice itself, so the link and the customer for the STOP check do not depend
  // on every caller (the screen, the assistant, ChatGPT) remembering them.
  const { data: owner, error: ownerError } = await database
    .from("invoices")
    .select("preview_token, jobs ( customer_id )")
    .eq("id", input.invoiceId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  const ownerRow = (owner ?? null) as Record<string, unknown> | null;
  const ownerJob = (Array.isArray(ownerRow?.jobs) ? ownerRow?.jobs[0] : ownerRow?.jobs) as { customer_id?: unknown } | null;
  const found =
    input.customerId || (typeof ownerJob?.customer_id === "string" ? ownerJob.customer_id : "")
      ? { id: input.customerId || String(ownerJob?.customer_id), unknown: false }
      : ownerError
        ? { id: "", unknown: true }
        : await customerByPhone(database, input.organizationId, input.customerPhone);
  const viewUrl =
    input.facts.viewUrl ??
    invoiceViewUrl(process.env.NEXT_PUBLIC_APP_URL ?? "", typeof ownerRow?.preview_token === "string" ? ownerRow.preview_token : "");
  const facts: InvoiceFacts = {
    ...input.facts,
    viewUrl,
    // The invoice link is where the customer pays, by bank or card, once the
    // business has its Stripe account set up; a Stripe-hosted invoice page,
    // where one exists, still wins.
    payUrl: paidCopy
      ? undefined
      : input.facts.payUrl || (!preview && viewUrl && (await onlinePaymentsEnabled(input.organizationId)) ? viewUrl : undefined),
  };
  const attempts: DeliveryAttempt[] = [];
  const note = (attempt: Omit<DeliveryAttempt, "at">) =>
    attempts.push({ ...attempt, at: new Date().toISOString() });

  const wants = new Set<DeliveryChannel>(
    input.channels.filter(
      (channel): channel is DeliveryChannel => channel === "sms" || channel === "email",
    ),
  );

  if (wants.has("sms")) {
    const { data: settings } = await database
      .from("messaging_settings")
      .select("messaging_service_sid")
      .eq("organization_id", input.organizationId)
      .maybeSingle();
    const messagingServiceSid = String(settings?.messaging_service_sid ?? "");

    if (!messagingServiceSid) {
      note({
        channel: "sms",
        to: input.customerPhone,
        ok: false,
        detail: "This business has no messaging service, so no text could be sent.",
      });
    } else if (!input.customerPhone) {
      note({ channel: "sms", to: "", ok: false, detail: "No phone number on this customer." });
    } else {
      // sendSms refuses a customer who replied STOP.
      const result = await sendSms({
        organizationId: input.organizationId,
        customerId: found.id,
        to: input.customerPhone,
        body: paidCopy ? paidInvoiceSms(facts) : preview ? invoicePreviewSms(facts) : revised ? revisedInvoiceSms(facts) : invoiceSms(facts),
        messagingServiceSid,
      });
      note({
        channel: "sms",
        to: input.customerPhone,
        ok: result.ok,
        detail: result.ok ? result.status : `${result.errorCode}: ${result.errorDetail}`,
      });
    }
  }

  if (wants.has("email")) {
    if (!looksLikeEmail(input.customerEmail)) {
      note({
        channel: "email",
        to: input.customerEmail,
        ok: false,
        detail: input.customerEmail
          ? "That address is not one mail can be sent to."
          : "No email address on this customer.",
      });
    } else {
      // The invoice itself goes with the bill or the paid copy, so the customer
      // has it to keep without opening a link. Best effort: if the PDF cannot
      // be read, the email still goes, and its link has the PDF too.
      const pdf = preview ? null : await invoicePdf(input.organizationId, input.invoiceId).catch(() => null);
      const attachable = pdf && pdf.bytes.byteLength <= 10 * 1024 * 1024 ? pdf : null;
      const withPdf = { ...facts, pdfAttached: Boolean(attachable) };
      const mail = paidCopy
        ? paidInvoiceEmail(withPdf)
        : preview
          ? invoicePreviewEmail(withPdf)
          : revised
            ? revisedInvoiceEmail(withPdf)
            : invoiceEmail(withPdf);
      const sent = await sendEmail({
        organizationId: input.organizationId,
        contactButtons: true,
        to: input.customerEmail,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        from: emailSender(input.facts.businessName, process.env.BOOKING_EMAIL_FROM ?? ""),
        ...(attachable ? { attachments: [{ filename: attachable.fileName, content: Buffer.from(attachable.bytes).toString("base64") }] } : {}),
      });
      note({
        channel: "email",
        to: input.customerEmail,
        ok: sent.ok,
        detail: sent.ok ? sent.id : `${sent.errorCode}: ${sent.errorDetail}`,
      });
    }
  }

  // Appended, never replaced. An invoice is often chased more than once, and
  // the earlier attempts are the record of how hard the business tried.
  try {
    const { data: existing } = await database
      .from("invoices")
      .select("deliveries, status")
      .eq("id", input.invoiceId)
      .maybeSingle();

    const previous = Array.isArray(existing?.deliveries)
      ? (existing.deliveries as unknown[])
      : [];

    const succeeded = attempts.some((attempt) => attempt.ok);
    // A draft that reached the customer is sent. Recording only the time left
    // the status at draft, so the job said Draft about a bill the customer
    // had in hand. Any later status (part paid, paid) is left as it is.
    const nowSent = !preview && succeeded && existing?.status === "draft";
    const recorded = attempts.map((attempt) =>
      preview ? { ...attempt, kind: "preview" } : paidCopy ? { ...attempt, kind: "paid" } : revised ? { ...attempt, kind: "revised" } : attempt,
    );
    await database
      .from("invoices")
      .update({
        deliveries: [...previous, ...recorded],
        ...(succeeded && !preview ? { last_sent_at: new Date().toISOString() } : {}),
        ...(succeeded && preview ? { preview_sent_at: new Date().toISOString() } : {}),
        ...(nowSent ? { status: "sent" } : {}),
      })
      .eq("id", input.invoiceId);
  } catch {
    // The message may already be gone. Do not report a send failure merely
    // because the delivery audit trail could not be appended.
  }

  return attempts;
}

/** The business's customer with this number, for an invoice with no job to say whose it is. */
async function customerByPhone(
  database: ReturnType<typeof getSupabaseAdmin>,
  organizationId: string,
  phone: string,
): Promise<{ id: string; unknown: boolean }> {
  if (!phone) return { id: "", unknown: false };
  const { data, error } = await database
    .from("customers")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("phone", phone)
    .limit(1)
    .maybeSingle();
  if (error) return { id: "", unknown: true };
  return { id: typeof data?.id === "string" ? data.id : "", unknown: false };
}

export { describeDelivery } from "@/lib/invoice-messages";
