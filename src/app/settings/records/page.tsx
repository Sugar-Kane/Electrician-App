import type { Metadata } from "next";

import { FieldPageShell } from "@/components/field-page-shell";
import { LegalHolds, type HoldRow } from "@/components/legal-holds";
import { currentContext, DEFAULT_TIME_ZONE } from "@/lib/request-context";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Records and legal holds | Volteira" };

/**
 * How long money and contract records are kept, and legal holds (compliance
 * spec §29). The periods are Volteira's proposed defaults for counsel's
 * review; nothing is deleted automatically when one ends.
 */
export default async function RecordsSettingsPage() {
  const context = await currentContext();
  const isAdmin = context?.role === "owner" || context?.role === "admin";
  const db = asFlexibleClient(await createClient());
  const timeZone = context?.timeZone ?? DEFAULT_TIME_ZONE;
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });

  const [{ data: policies }, { data: holdRows }] = await Promise.all([
    db.from("record_retention_policies").select("category, years, starts_from").order("years", { ascending: false }),
    isAdmin && context
      ? db
          .from("legal_holds")
          .select("id, reason, placed_at, jobs ( job_number )")
          .eq("organization_id", context.organizationId)
          .is("released_at", null)
          .order("placed_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const labels: Record<string, string> = { contract: "Signed contracts", invoice: "Sent invoices", payment: "Payments", refund: "Refunds" };
  const holds: HoldRow[] = ((holdRows ?? []) as Record<string, unknown>[]).map((row) => {
    const job = (Array.isArray(row.jobs) ? row.jobs[0] : row.jobs) as { job_number?: unknown } | null;
    return {
      id: String(row.id),
      scope: job?.job_number ? `Job ${job.job_number}` : "Everything in the business",
      reason: String(row.reason ?? ""),
      placedOn: row.placed_at ? day.format(new Date(String(row.placed_at))) : "",
    };
  });

  return (
    <FieldPageShell
      title="Records and legal holds"
      eyebrow="Settings"
      backHref="/settings"
      description="Contracts and money records are kept for a set time. A legal hold keeps everything it covers until you release it."
    >
      <section className="rounded-panel border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-sm font-semibold">How long records are kept</h2>
        <ul className="mt-3 divide-y divide-line">
          {((policies ?? []) as Record<string, unknown>[]).map((policy) => (
            <li key={String(policy.category)} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="text-sm font-medium">{labels[String(policy.category)] ?? String(policy.category)}</span>
              <span className="text-sm text-ink-muted">
                {String(policy.years)} years from {String(policy.starts_from)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-ink-muted">
          Until then they can&apos;t be deleted. Drafts can be deleted any time. Nothing is deleted automatically when a period ends. These periods are Volteira&apos;s proposed defaults and are being reviewed by counsel.
        </p>
      </section>

      {context?.role === "owner" ? (
        <section className="mt-4 rounded-panel border border-line bg-surface p-4 sm:p-6">
          <h2 className="text-sm font-semibold">Export your data</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Download your customers, jobs, contracts, invoices, payments and texting consent records as one file. It holds personal information, so keep it somewhere safe.
          </p>
          <a
            href="/api/account/export"
            className="tap-target mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-control border border-line px-5 text-sm font-semibold sm:w-auto"
          >
            Download export
          </a>
        </section>
      ) : null}

      <section className="mt-4 rounded-panel border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-sm font-semibold">Legal holds</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Place a hold when there&apos;s a dispute, a claim or an investigation. While it&apos;s on, nothing it covers can be deleted, by anyone.
        </p>
        <div className="mt-4">
          {isAdmin ? <LegalHolds holds={holds} /> : <p className="text-sm text-ink-muted">Only an owner or administrator can see and manage legal holds.</p>}
        </div>
      </section>
    </FieldPageShell>
  );
}
