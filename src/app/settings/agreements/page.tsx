import type { Metadata } from "next";

import { AcceptAgreements } from "@/components/accept-agreements";
import { FieldPageShell } from "@/components/field-page-shell";
import { agreementsFor } from "@/lib/platform-agreements-server";
import { currentContext } from "@/lib/request-context";

export const metadata: Metadata = { title: "Volteira agreements | Volteira" };

/** Volteira's own agreements with the business, their status, and the one-step acceptance. */
export default async function AgreementsSettingsPage() {
  const context = await currentContext();
  const { agreements, pending } = context ? await agreementsFor(context.organizationId) : { agreements: [], pending: [] };
  const anyPublished = agreements.some((agreement) => agreement.status === "published");
  return (
    <FieldPageShell title="Volteira agreements" eyebrow="Settings" backHref="/settings" description="The terms between your business and Volteira.">
      <section className="rounded-panel border border-line bg-surface p-4 sm:p-6">
        {anyPublished ? null : (
          <p className="text-sm text-ink-muted">These are being reviewed by counsel. There&apos;s nothing to accept yet.</p>
        )}
        <ul className="mt-3 divide-y divide-line">
          {agreements.map((agreement) => (
            <li key={agreement.document} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="text-sm font-medium">{agreement.title}</span>
              <span className="text-sm text-ink-muted">
                {agreement.status === "published" ? `Version ${agreement.version}` : "In review"}
                {pending.some((each) => each.document === agreement.document) ? " · needs your acceptance" : ""}
              </span>
            </li>
          ))}
        </ul>
        {pending.length && context?.role === "owner" ? (
          <div className="mt-4">
            <AcceptAgreements />
          </div>
        ) : pending.length ? (
          <p className="mt-4 text-sm text-ink-muted">The business owner needs to accept the updated terms.</p>
        ) : null}
      </section>
    </FieldPageShell>
  );
}
