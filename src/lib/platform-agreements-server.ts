import "server-only";

import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";

export type PlatformAgreement = { document: string; version: string; title: string; status: string; requiresAcceptance: boolean; sourcePath: string };

/** Every current agreement (the latest version of each), and which ones this business has accepted. */
export async function agreementsFor(organizationId: string): Promise<{ agreements: PlatformAgreement[]; pending: PlatformAgreement[] }> {
  const db = asFlexibleClient(await createClient());
  const [{ data: rows }, { data: accepted }] = await Promise.all([
    db.from("platform_agreements").select("document, version, title, status, requires_acceptance, source_path").neq("status", "retired").order("version", { ascending: false }),
    db.from("tenant_agreement_acceptances").select("document, version").eq("organization_id", organizationId),
  ]);
  const latest = new Map<string, PlatformAgreement>();
  for (const row of (rows ?? []) as Record<string, unknown>[]) {
    const document = String(row.document);
    // Prefer the newest published version; a newer draft doesn't replace it.
    const candidate: PlatformAgreement = {
      document,
      version: String(row.version),
      title: String(row.title),
      status: String(row.status),
      requiresAcceptance: row.requires_acceptance === true,
      sourcePath: String(row.source_path),
    };
    const current = latest.get(document);
    if (!current || (current.status !== "published" && candidate.status === "published")) latest.set(document, candidate);
  }
  const done = new Set(((accepted ?? []) as Record<string, unknown>[]).map((row) => `${row.document}@${row.version}`));
  const agreements = [...latest.values()];
  const pending = agreements.filter((agreement) => agreement.status === "published" && agreement.requiresAcceptance && !done.has(`${agreement.document}@${agreement.version}`));
  return { agreements, pending };
}
