import "server-only";

import { createClient } from "@/lib/supabase/server";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { currentContext } from "@/lib/request-context";
import { invoiceStatusLabel } from "@/lib/dashboard-metrics";
import type { InvoiceStanding } from "@/lib/job-billing";
import { jobStockLines, reservedStock, type JobStockLine } from "@/lib/job-billing-server";
import { jobLineTotals, type JobLine, type JobLineTotals } from "@/lib/job-lines";
import { invoiceLabel } from "@/lib/invoice-label";

/**
 * The hours and parts on a job, read from the database.
 *
 * Kept apart from `job-data.ts` because that file maps rows into the
 * `PilotJob` shape the demo fixtures use, and lines have no fixture — they are
 * either real or absent. A signed-out visitor looking at the marketing view
 * gets no lines rather than somebody else's parts list.
 */

export type JobLinesResult = {
  /** Null when the job cannot be resolved for this viewer. */
  jobId: string | null;
  lines: JobLine[];
  totals: JobLineTotals;
};

const EMPTY: JobLinesResult = {
  jobId: null,
  lines: [],
  totals: { laborCents: 0, materialCents: 0, subtotalCents: 0, lineCount: 0 },
};

async function resolveContext() {
  const context = await currentContext();
  if (!context) return null;

  return {
    database: asFlexibleClient(await createClient()),
    organizationId: context.organizationId,
  };
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number {
  // Postgres numeric arrives as a string over PostgREST, so `quantity` is
  // "1.500" rather than 1.5 and arithmetic on it would concatenate.
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The database id behind a job number.
 *
 * Pages link by `job_number`, which is per-organization and human-facing.
 * Everything that writes needs the uuid, and looking it up through the caller's
 * own client means RLS decides whether this job is theirs to see at all.
 */
export async function resolveJobId(jobNumber: string): Promise<string | null> {
  const context = await resolveContext();
  if (!context) return null;

  const numeric = Number(jobNumber);
  if (!Number.isFinite(numeric)) return null;

  const { data } = await context.database
    .from("jobs")
    .select("id")
    .eq("organization_id", context.organizationId)
    .eq("job_number", numeric)
    .maybeSingle();

  return str((data as Record<string, unknown> | null)?.id) || null;
}

export async function getJobLines(jobNumber: string): Promise<JobLinesResult> {
  const context = await resolveContext();
  if (!context) return EMPTY;

  const jobId = await resolveJobId(jobNumber);
  if (!jobId) return EMPTY;

  const { data, error } = await context.database
    .from("job_line_items")
    .select(
      "id, kind, description, quantity, unit, unit_price_cents, unit_cost_cents, pack_size, pack_unit, inventory_item_id, invoice_id, created_at, notes, admin_fee_cents, change_order_id",
    )
    .eq("organization_id", context.organizationId)
    .eq("job_id", jobId)
    .order("created_at", { ascending: true });

  // A job with no lines has no lines. Returning the job id regardless means the
  // add form still works on a job nobody has priced yet, which is every job the
  // first time somebody opens it.
  if (error) return { ...EMPTY, jobId };

  const lines: JobLine[] = (data ?? []).map((row: Record<string, unknown>) => ({
    id: str(row.id),
    kind: row.kind === "labor" ? "labor" : "material",
    description: str(row.description),
    quantity: num(row.quantity),
    unit: str(row.unit) || "each",
    unitPriceCents: num(row.unit_price_cents),
    // Null stays null: a cost nobody recorded is not a part that was free.
    unitCostCents: row.unit_cost_cents === null || row.unit_cost_cents === undefined ? null : num(row.unit_cost_cents),
    packSize: row.pack_size === null || row.pack_size === undefined ? null : num(row.pack_size),
    packUnit: str(row.pack_unit) || null,
    inventoryItemId: str(row.inventory_item_id) || null,
    invoiceId: str(row.invoice_id) || null,
    createdAt: str(row.created_at),
    notes: str(row.notes),
    adminFeeCents: num(row.admin_fee_cents),
    changeOrderId: str(row.change_order_id) || null,
  }));

  return { jobId, lines, totals: jobLineTotals(lines) };
}

/** The newest estimate that reached the customer, as "EST-4 · $1,040.00 · Nov 13". Empty when none has. */
export async function getJobLatestEstimate(jobNumber: string): Promise<string> {
  const context = await resolveContext();
  if (!context) return "";
  const jobId = await resolveJobId(jobNumber);
  if (!jobId) return "";
  const { data } = await context.database
    .from("estimates")
    .select("estimate_number, total_cents, last_sent_at")
    .eq("organization_id", context.organizationId)
    .eq("job_id", jobId)
    .not("last_sent_at", "is", null)
    .order("last_sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as Record<string, unknown> | null;
  if (!row) return "";
  const sent = new Date(str(row.last_sent_at));
  const day = Number.isNaN(sent.getTime()) ? "" : ` · ${sent.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(num(row.total_cents) / 100);
  return `EST-${String(row.estimate_number ?? "")} · ${money}${day}`;
}

/** Where the job's current estimate stands with the customer. */
export type EstimateStanding = {
  sent: boolean;
  approved: boolean;
  approvedAt: string | null;
  /** The customer's latest "Request changes" message on this estimate, and when. */
  changeMessage: string | null;
  changesRequestedAt: string | null;
};

/**
 * The newest estimate on the job, as the progress bar and the Estimate card
 * read it: sent, approved by the customer, or sent back with a message. Null
 * when the job has none. A newer estimate replaces the older ones, so only the
 * newest counts.
 */
export async function getJobEstimateStanding(jobNumber: string): Promise<EstimateStanding | null> {
  const context = await resolveContext();
  if (!context) return null;
  const jobId = await resolveJobId(jobNumber);
  if (!jobId) return null;
  const { data } = await context.database
    .from("estimates")
    .select("status, last_sent_at, approved_at, change_request_message, changes_requested_at")
    .eq("organization_id", context.organizationId)
    .eq("job_id", jobId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as Record<string, unknown> | null;
  if (!row) return null;
  const approved = str(row.status) === "approved";
  return {
    sent: approved || Boolean(str(row.last_sent_at)),
    approved,
    approvedAt: str(row.approved_at) || null,
    changeMessage: str(row.change_request_message) || null,
    changesRequestedAt: str(row.changes_requested_at) || null,
  };
}

/** One of a job's invoices, as the lines panel shows it and the billing rules read it. */
export type JobInvoiceSummary = InvoiceStanding & {
  /** "INV-9", as every other screen writes it. */
  label: string;
  /** What is still owed on it. */
  balanceDueCents: number;
  /** When a preview of this draft last went to the customer. */
  previewSentAt: string | null;
  /** "Draft", "Void", or what the Invoices list would say: Unpaid, Overdue, Paid. */
  statusLabel: string;
  /** A bank payment the customer made online that is still clearing. */
  onlineProcessingCents?: number;
};

/**
 * Every invoice on the job, newest first, whatever its status.
 *
 * All of them rather than the newest: each line now says which invoice billed
 * it, and a job billed twice — the work, then a part remembered afterwards —
 * has two invoices the panel has to be able to name. The same rows
 * `raiseInvoice` decides from, so the panel and the action agree on where the
 * next line goes.
 */
export async function getJobInvoices(jobNumber: string): Promise<JobInvoiceSummary[]> {
  const context = await resolveContext();
  if (!context) return [];

  const jobId = await resolveJobId(jobNumber);
  if (!jobId) return [];

  const { data, error } = await context.database
    .from("invoices")
    .select("id, invoice_number, number_label, status, total_cents, balance_due_cents, due_at, last_sent_at, paid_at, created_at, preview_sent_at")
    .eq("organization_id", context.organizationId)
    .eq("job_id", jobId)
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  const rows = data as Record<string, unknown>[];
  const processing = new Map<string, number>();
  if (rows.length > 0) {
    const { data: online } = await context.database
      .from("invoice_online_payments")
      .select("invoice_id, amount_cents")
      .eq("organization_id", context.organizationId)
      .eq("status", "processing")
      .in("invoice_id", rows.map((row) => str(row.id)));
    for (const payment of (online ?? []) as Record<string, unknown>[]) {
      processing.set(str(payment.invoice_id), (processing.get(str(payment.invoice_id)) ?? 0) + num(payment.amount_cents));
    }
  }

  return rows.map((row) => {
    const status = str(row.status) || "draft";
    const number = invoiceLabel(row);
    return {
      id: str(row.id),
      number,
      label: `INV-${number}`,
      status,
      totalCents: num(row.total_cents),
      balanceDueCents: num(row.balance_due_cents ?? row.total_cents),
      previewSentAt: str(row.preview_sent_at) || null,
      lastSentAt: str(row.last_sent_at) || null,
      paidAt: str(row.paid_at) || null,
      createdAt: str(row.created_at),
      onlineProcessingCents: processing.get(str(row.id)) ?? 0,
      // The same words as the Invoices list: a draft the customer has been
      // texted is sent, and one nobody has sent never reads as owed.
      statusLabel: invoiceStatusLabel({
        status,
        dueAt: str(row.due_at) || null,
        balanceDueCents: num(row.balance_due_cents ?? row.total_cents),
        lastSentAt: str(row.last_sent_at) || null,
      }),
    };
  });
}

export type StockOption = {
  id: string;
  name: string;
  /** The SKU or catalogue number, so a part can be found by it. */
  partNumber: string;
  unit: string;
  /** What one cost the business, to fill "Your cost each". Never the customer's price. */
  unitCostCents: number;
  quantityOnHand: number;
  /** Held for open jobs. */
  reserved: number;
  location: string;
};

/**
 * What the business already owns, for the material picker.
 *
 * Ordered by name rather than by quantity: somebody adding a part is looking
 * for a name they already have in mind, not browsing what they have most of.
 */
export async function getStockOptions(): Promise<StockOption[]> {
  const context = await resolveContext();
  if (!context) return [];

  const { data, error } = await context.database
    .from("inventory_items")
    .select("id, name, sku, unit, unit_cost_cents, quantity_on_hand, location")
    .eq("organization_id", context.organizationId)
    .is("archived_at", null)
    .order("name", { ascending: true })
    .limit(300);

  if (error) return [];

  const reserved = await reservedStock(context.database, context.organizationId);

  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: str(row.id),
    name: str(row.name),
    partNumber: str(row.sku),
    unit: str(row.unit) || "each",
    unitCostCents: num(row.unit_cost_cents),
    quantityOnHand: num(row.quantity_on_hand),
    reserved: reserved.get(str(row.id))?.reserved ?? 0,
    location: str(row.location),
  }));
}

/**
 * A job's parts that come from stock, with what each reserves and has taken.
 *
 * `open` is whether the job still holds its parts back — false once it is
 * completed or canceled, when nothing it lists is reserved any more.
 */
export async function getJobStock(jobId: string, open: boolean): Promise<JobStockLine[]> {
  const context = await resolveContext();
  if (!context) return [];
  return jobStockLines(context.database, { organizationId: context.organizationId, jobId, open });
}
