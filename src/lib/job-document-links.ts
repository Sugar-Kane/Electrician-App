import "server-only";

import { withinCancellationPeriod } from "@/lib/ca-home-improvement";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { asFlexibleClient } from "@/lib/supabase/flexible";

/**
 * The customer's other documents for the same job, so any one link reaches
 * all of them (compliance spec §6, owner's choice: cross-link the existing
 * pages rather than a new portal). Resolved on the server from the token the
 * customer already holds; only documents already sent to them are listed, and
 * only for that one job of that one business.
 */

export type DocumentKind = "estimate" | "contract" | "pay" | "invoice";
export type DocumentLink = { kind: DocumentKind; href: string; label: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SOURCE: Record<DocumentKind, { table: string; column: string }> = {
  estimate: { table: "estimates", column: "preview_token" },
  contract: { table: "contracts", column: "public_token" },
  pay: { table: "job_payment_plan_items", column: "pay_token" },
  invoice: { table: "invoices", column: "preview_token" },
};

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function jobDocumentLinks(kind: DocumentKind, token: string, timeZone = "America/Los_Angeles"): Promise<{ links: DocumentLink[]; cancelUntil: string; contractHref: string }> {
  const empty = { links: [], cancelUntil: "", contractHref: "" };
  if (!UUID.test(token)) return empty;
  try {
    const db = asFlexibleClient(getSupabaseAdmin());
    const source = SOURCE[kind];
    const { data: own } = await db.from(source.table).select("organization_id, job_id").eq(source.column, token).maybeSingle();
    const organizationId = text((own as Row | null)?.organization_id);
    const jobId = text((own as Row | null)?.job_id);
    if (!organizationId || !jobId) return empty;

    const [estimates, contracts, payItems, invoices] = await Promise.all([
      db.from("estimates").select("preview_token, estimate_number, last_sent_at").eq("organization_id", organizationId).eq("job_id", jobId).not("last_sent_at", "is", null).order("created_at", { ascending: false }).limit(1),
      db.from("contracts").select("public_token, kind, status, signature_sent_at, signed_at, cancel_deadline, cancelled_at, legal_notices").eq("organization_id", organizationId).eq("job_id", jobId).eq("kind", "agreement").neq("status", "void").not("signature_sent_at", "is", null).order("created_at", { ascending: false }).limit(1),
      db.from("job_payment_plan_items").select("pay_token, requested_at").eq("organization_id", organizationId).eq("job_id", jobId).not("pay_token", "is", null).not("requested_at", "is", null).order("requested_at", { ascending: false }).limit(1),
      db.from("invoices").select("preview_token, invoice_number, status, last_sent_at").eq("organization_id", organizationId).eq("job_id", jobId).not("last_sent_at", "is", null).neq("status", "void").order("created_at", { ascending: false }).limit(1),
    ]);

    const links: DocumentLink[] = [];
    let cancelUntil = "";
    let contractHref = "";
    const estimate = ((estimates.data ?? []) as Row[])[0];
    if (estimate && text(estimate.preview_token)) links.push({ kind: "estimate", href: `/estimate/${text(estimate.preview_token)}`, label: "Estimate" });
    const contract = ((contracts.data ?? []) as Row[])[0];
    if (contract && text(contract.public_token)) {
      contractHref = `/contract/${text(contract.public_token)}`;
      links.push({ kind: "contract", href: contractHref, label: "Contract" });
      const hasRight = Boolean((contract.legal_notices as Row | null)?.cancellationForm);
      const deadline = text(contract.cancel_deadline);
      if (
        hasRight &&
        withinCancellationPeriod({ cancellable: true, signedAt: text(contract.signed_at) || null, cancelDeadline: deadline || null, cancelledAt: text(contract.cancelled_at) || null }, new Date()) &&
        deadline
      ) {
        cancelUntil = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" }).format(new Date(Date.parse(deadline) - 1));
      }
    }
    const pay = ((payItems.data ?? []) as Row[])[0];
    if (pay && text(pay.pay_token)) links.push({ kind: "pay", href: `/pay/${text(pay.pay_token)}`, label: "Payment" });
    const invoice = ((invoices.data ?? []) as Row[])[0];
    if (invoice && text(invoice.preview_token)) links.push({ kind: "invoice", href: `/invoice/${text(invoice.preview_token)}`, label: "Invoice" });
    return { links, cancelUntil, contractHref };
  } catch (error) {
    console.error("document links could not be read", { message: String(error).slice(0, 200) });
    return empty;
  }
}
