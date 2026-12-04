import { mfaRefusal } from "@/lib/mfa-server";
import { currentContext } from "@/lib/request-context";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";

/**
 * The business's own data, as one JSON file (compliance spec §29: tenant
 * export, including on leaving Volteira). Owners only, after two-step sign-in
 * where it is required. Read through the owner's session, so RLS limits it to
 * their business; every table is also filtered by the business explicitly.
 */

const TABLES = [
  "customers",
  "properties",
  "jobs",
  "job_line_items",
  "contracts",
  "invoices",
  "invoice_payments",
  "invoice_refunds",
  "job_prepayments",
  "job_prepayment_refunds",
  "messaging_consent",
  "booking_requests",
] as const;

const LIMIT = 50_000;

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const context = await currentContext();
  if (!context) return Response.json({ error: "Authentication required." }, { status: 401, headers });
  if (context.role !== "owner") return Response.json({ error: "Only the business owner can export the business's data." }, { status: 403, headers });
  const mfa = await mfaRefusal();
  if (mfa) return Response.json({ error: mfa }, { status: 403, headers });

  const db = asFlexibleClient(await createClient());
  const data: Record<string, unknown> = {};
  const truncated: string[] = [];
  const failed: string[] = [];
  for (const table of TABLES) {
    const { data: rows, error } = await db.from(table).select("*").eq("organization_id", context.organizationId).limit(LIMIT);
    if (error) {
      failed.push(table);
      continue;
    }
    data[table] = rows ?? [];
    if ((rows ?? []).length >= LIMIT) truncated.push(table);
  }

  const exportedAt = new Date().toISOString();
  const body = JSON.stringify({ exportedAt, organizationId: context.organizationId, tables: data, truncated, failed }, null, 2);
  return new Response(body, {
    headers: {
      ...headers,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="volteira-export-${exportedAt.slice(0, 10)}.json"`,
    },
  });
}
