import type { Metadata } from "next";
import { CustomerDocumentLinks } from "@/components/customer-document-links";
import { CheckCircle2, Clock, Download, Eye, FileText, Landmark, Phone, ReceiptText } from "lucide-react";

import { invoiceForPayment, type InvoiceForPayment } from "@/lib/invoice-online-pay";
import { discountFromRow, discountLabel } from "@/lib/invoice-math";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * The customer's invoice, by the link they were texted or emailed.
 *
 * One link, two moments. While the invoice is a draft it is a preview, sent
 * once the contract is signed: what they will be billed, with nothing due yet
 * and the final invoice to follow when the work is complete. Once sent it is
 * the bill itself, and once paid it says so.
 *
 * Reached by an unguessable token, not a session. It shows the customer their
 * own invoice and nothing that would help anyone find another.
 *
 * A sent bill can be paid from here, by bank transfer (ACH) or card, through
 * Stripe. A bank payment takes a few business days to clear, and the page says
 * so until it has.
 */

export const metadata: Metadata = {
  title: "Your invoice",
  robots: { index: false, follow: false },
};

type InvoiceByLink = {
  business_name: string;
  business_phone: string | null;
  customer_name: string | null;
  invoice_number: number;
  number_label?: string;
  status: string;
  subtotal_cents: number | null;
  diagnostic_credit_cents: number | null;
  tax_cents: number | null;
  total_cents: number | null;
  balance_due_cents: number | null;
  due_at: string | null;
  last_sent_at: string | null;
  paid_at: string | null;
  work_summary: string | null;
  time_zone: string | null;
};

/** The discount and change orders on the invoice (get_invoice_adjustments_by_link). */
type InvoiceAdjustments = {
  discount_type: string | null;
  discount_value: number | null;
  discount_cents: number | null;
  revision_number: number | null;
  change_orders: { number: number; amount_cents: number }[] | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);


const PAY_PROBLEMS: Record<string, string> = {
  processing: "A bank payment on this invoice is already on its way, so there is nothing to pay right now.",
  not_payable: "This invoice can't be paid online right now. Call the business and they will help.",
  unavailable: "Online payment isn't working right now. Try again in a few minutes, or call the business.",
};

export default async function InvoiceByLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ paid?: string; pay?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;

  let invoice: InvoiceByLink | null = null;
  let adjustments: InvoiceAdjustments | null = null;
  if (UUID.test(token)) {
    const client = createPublicClient();
    const [{ data }, { data: label }, { data: adjusted }] = await Promise.all([
      client.rpc("get_invoice_by_link", { p_token: token }),
      // The number after the job (INV-24); absent until that migration runs.
      client.rpc("get_invoice_label_by_link", { p_token: token }),
      // The discount and change orders; absent until that migration runs.
      client.rpc("get_invoice_adjustments_by_link", { p_token: token }),
    ]);
    invoice = Array.isArray(data) && data.length > 0 ? (data[0] as InvoiceByLink) : null;
    if (invoice && typeof label === "string" && label.trim()) invoice = { ...invoice, number_label: label.trim() };
    adjustments = adjusted && typeof adjusted === "object" ? (adjusted as InvoiceAdjustments) : null;
  }

  if (!invoice) {
    return (
      <main id="main-content" className="grid min-h-screen place-items-center bg-canvas px-4 py-10 text-white">
        <section className="w-full max-w-lg rounded-[28px] border border-line bg-[#081925] p-6 text-center sm:p-8">
          <h1 className="text-2xl font-semibold">We could not find that invoice</h1>
          <p className="mt-3 text-sm leading-6 text-ink-muted">
            The link may be old, or it may have been copied incompletely. Call the business and they will send it again.
          </p>
        </section>
      </main>
    );
  }

  const timeZone = invoice.time_zone || "America/Los_Angeles";
  const paid = invoice.status === "paid" || Boolean(invoice.paid_at);
  const preview = !paid && invoice.status === "draft" && !invoice.last_sent_at;
  const total = invoice.total_cents ?? 0;
  const owed = invoice.balance_due_cents ?? total;
  const dueLabel = invoice.due_at
    ? new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(new Date(invoice.due_at))
    : "";
  const tel = (invoice.business_phone ?? "").replace(/[^\d+]/g, "");

  // Paying online: only a sent, unpaid bill, and only once the business has
  // its own Stripe account set up to take it.
  const subtotal = invoice.subtotal_cents ?? total;
  const changeOrders = Array.isArray(adjustments?.change_orders) ? adjustments.change_orders : [];
  const changeOrderCents = changeOrders.reduce((sum, entry) => sum + (entry.amount_cents ?? 0), 0);
  const discountCents = adjustments?.discount_cents ?? 0;
  const discountName = discountLabel(
    discountFromRow({ discount_type: adjustments?.discount_type, discount_value: adjustments?.discount_value }),
  );
  // Changed after it was first sent: the customer is told this is the current version.
  const revised = (adjustments?.revision_number ?? 0) > 0 && Boolean(invoice.last_sent_at) && !preview;

  const online: InvoiceForPayment | null = !paid && !preview ? await invoiceForPayment(token) : null;
  const canPay = Boolean(online?.check.ok);
  const processingCents = online && !online.check.ok && online.check.reason === "processing" ? online.check.processingCents ?? 0 : 0;
  const lastFailed = online?.latest?.status === "failed";
  const justPaid = query.paid === "1" && !paid;
  const problem = query.pay ? PAY_PROBLEMS[query.pay] : undefined;

  return (
    <main id="main-content" className="grid min-h-screen place-items-center bg-canvas px-4 py-10 text-white">
      <section className="w-full max-w-lg rounded-[28px] border border-line bg-[#081925] p-6 sm:p-8">
        <span
          className={`grid h-14 w-14 place-items-center rounded-full ${
            paid ? "bg-positive-bg text-positive" : preview ? "bg-info-bg text-info" : "bg-caution-bg text-caution"
          }`}
        >
          {paid ? <CheckCircle2 className="h-7 w-7" aria-hidden /> : preview ? <Eye className="h-7 w-7" aria-hidden /> : <ReceiptText className="h-7 w-7" aria-hidden />}
        </span>

        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
          {preview ? "Invoice preview" : `Invoice INV-${invoice.number_label || invoice.invoice_number}`}
        </p>
        <h1 className="mt-1 text-2xl font-semibold">
          {paid ? "Paid, thank you" : preview ? `Estimated total ${money(total)}` : `${money(owed)} due${dueLabel ? ` ${dueLabel}` : ""}`}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {invoice.business_name}
          {invoice.customer_name ? ` · for ${invoice.customer_name}` : ""}
        </p>

        {revised ? (
          <p className="mt-5 rounded-control border border-info/40 bg-info-bg/40 p-3 text-sm leading-6">
            This invoice was updated after the work changed. It replaces any earlier copy you were sent.
          </p>
        ) : null}

        {preview ? (
          <p className="mt-5 rounded-control border border-info/40 bg-info-bg/40 p-3 text-sm leading-6">
            This is a preview, not a bill. Nothing is due yet: the final invoice will be sent when the work is complete.
          </p>
        ) : null}

        {invoice.work_summary ? (
          <p className="mt-5 text-sm leading-6 text-ink-muted">{invoice.work_summary}</p>
        ) : null}

        {/* The customer is billed for the work, not the parts list: the
            electrician keeps the line items, and the customer sees the total. */}
        <div className="mt-5 flex items-start justify-between gap-3 border-y border-line py-3 text-sm">
          <span className="min-w-0">
            <span className="block font-semibold">{changeOrders.length > 0 ? "Original work" : "Electrical work"}</span>
            <span className="text-xs text-ink-faint">Labor and materials</span>
          </span>
          <span className="shrink-0 font-semibold">{money(subtotal - changeOrderCents)}</span>
        </div>
        {/* Each change the customer approved, so the price can be followed from what was first agreed. */}
        {changeOrders.map((entry) => (
          <div key={entry.number} className="flex items-start justify-between gap-3 border-b border-line py-3 text-sm">
            <span className="min-w-0 font-semibold">Change order #{entry.number}</span>
            <span className="shrink-0 font-semibold">
              {entry.amount_cents < 0 ? `−${money(-entry.amount_cents)}` : `+${money(entry.amount_cents)}`}
            </span>
          </div>
        ))}

        <dl className="mt-4 space-y-1.5 text-sm">
          {changeOrders.length > 0 || discountCents > 0 ? (
            <div className="flex justify-between text-ink-muted">
              <dt>Subtotal</dt>
              <dd>{money(subtotal)}</dd>
            </div>
          ) : null}
          {/* Only when there is one: no discount means no discount line at all. */}
          {discountCents > 0 ? (
            <div className="flex justify-between text-ink-muted">
              <dt>{discountName}</dt>
              <dd>−{money(discountCents)}</dd>
            </div>
          ) : null}
          {invoice.diagnostic_credit_cents ? (
            <div className="flex justify-between text-ink-muted">
              <dt>Diagnostic fee already paid</dt>
              <dd>−{money(invoice.diagnostic_credit_cents)}</dd>
            </div>
          ) : null}
          {invoice.tax_cents ? (
            <div className="flex justify-between text-ink-muted">
              <dt>Tax</dt>
              <dd>{money(invoice.tax_cents)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between text-base font-semibold">
            <dt>{preview ? "Estimated total" : "Total"}</dt>
            <dd>{money(total)}</dd>
          </div>
          {!preview && !paid && owed !== total ? (
            <div className="flex justify-between font-semibold text-caution">
              <dt>Still owed</dt>
              <dd>{money(owed)}</dd>
            </div>
          ) : null}
        </dl>

        {/* The invoice itself, to keep: opens in the browser, or saves. */}
        <div className="mt-5 flex flex-wrap gap-2">
          <a
            href={`/invoice/${token}/pdf`}
            target="_blank"
            rel="noopener"
            className="tap-target inline-flex min-h-11 items-center gap-2 rounded-control border border-line px-4 text-sm font-semibold text-white hover:bg-white/5"
          >
            <FileText className="h-4 w-4" aria-hidden />
            View PDF
          </a>
          <a
            href={`/invoice/${token}/pdf?download=1`}
            className="tap-target inline-flex min-h-11 items-center gap-2 rounded-control border border-line px-4 text-sm font-semibold text-white hover:bg-white/5"
          >
            <Download className="h-4 w-4" aria-hidden />
            Download PDF
          </a>
        </div>

        {processingCents > 0 ? (
          <p className="mt-6 flex gap-3 rounded-control border border-info/40 bg-info-bg/40 p-3 text-sm leading-6">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-info" aria-hidden />
            <span>
              Your bank payment of {money(processingCents)} is on its way. Bank transfers usually take 3–5 business days to
              clear, and this page will say paid once it has.
            </span>
          </p>
        ) : justPaid && canPay ? (
          <p className="mt-6 flex gap-3 rounded-control border border-info/40 bg-info-bg/40 p-3 text-sm leading-6">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-info" aria-hidden />
            <span>Thank you. Your payment is being confirmed; refresh in a minute to see it.</span>
          </p>
        ) : null}

        {lastFailed && canPay ? (
          <p className="mt-6 rounded-control border border-caution/40 bg-caution-bg/40 p-3 text-sm leading-6">
            Your last bank payment didn&apos;t go through, so nothing was taken. You can try again, with another account or
            a card.
          </p>
        ) : null}

        {problem && !justPaid ? (
          <p className="mt-6 rounded-control border border-caution/40 bg-caution-bg/40 p-3 text-sm leading-6">{problem}</p>
        ) : null}

        {canPay && online?.check.ok ? (
          <form action={`/invoice/${encodeURIComponent(token)}/pay`} method="post" className="mt-8">
            <button
              type="submit"
              className="tap-target flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 py-2 text-center font-semibold text-on-brand"
            >
              <Landmark className="h-5 w-5" aria-hidden />
              Pay {money(online.check.amountCents)} online
            </button>
            <p className="mt-2 text-center text-xs leading-5 text-ink-muted">
              By bank transfer (ACH) or card, securely through Stripe.
            </p>
          </form>
        ) : null}

        {invoice.business_phone ? (
          <a
            href={`tel:${tel}`}
            className={`tap-target ${canPay ? "mt-3 border border-line text-white" : "mt-8 bg-brand text-on-brand"} flex min-h-12 items-center justify-center gap-2 rounded-control px-5 py-2 text-center font-semibold`}
          >
            <Phone className="h-5 w-5" aria-hidden />
            <span>
              {canPay ? "Or call " : preview ? "Questions? Call " : "Call "}
              {/* The number never breaks across lines. */}
              <span className="whitespace-nowrap">{invoice.business_phone}</span>
              {!paid && !preview && !canPay && processingCents === 0 ? " to pay" : ""}
            </span>
          </a>
        ) : null}
        <CustomerDocumentLinks kind="invoice" token={token} />
      </section>
    </main>
  );
}
