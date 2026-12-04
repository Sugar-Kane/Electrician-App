import "server-only";

import { evaluate, refusalText } from "@/lib/compliance/engine";
import type { ComplianceFacts } from "@/lib/compliance/rules";
import type { ComplianceAction, Evaluation } from "@/lib/compliance/types";
import { licenseFacts } from "@/lib/license-status-server";
import { localDate } from "@/lib/ca-home-improvement";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { asFlexibleClient } from "@/lib/supabase/flexible";

/**
 * Loads the facts every rule needs for one business and asks the engine.
 * Callers pass the facts only they hold (a refusal they already computed, an
 * acknowledgement the person gave); the business's license is read here, so
 * the screen, the assistant, ChatGPT and the workers cannot skip it.
 */
export async function checkCompliance(
  action: ComplianceAction,
  organizationId: string,
  facts: ComplianceFacts & { invoiceId?: string } = {},
): Promise<Evaluation & { refusal: string }> {
  const { invoiceId, ...given } = facts;
  const { license, timezone } = await licenseFacts(organizationId);
  let workPerformedOn = given.workPerformedOn;
  if (workPerformedOn === undefined && invoiceId && license.level === "lapsed") {
    workPerformedOn = await invoiceWorkPerformedOn(organizationId, invoiceId, timezone);
  }
  const evaluation = evaluate(action, { ...given, license, workPerformedOn });
  return { ...evaluation, refusal: refusalText(evaluation) };
}

/** The day the invoice's job was finished, in the business's time zone, or null while unfinished. */
async function invoiceWorkPerformedOn(organizationId: string, invoiceId: string, timezone: string): Promise<string | null> {
  const { data } = await asFlexibleClient(getSupabaseAdmin())
    .from("invoices")
    .select("jobs ( completed_at )")
    .eq("id", invoiceId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  const row = (data ?? null) as Record<string, unknown> | null;
  const job = (Array.isArray(row?.jobs) ? row?.jobs[0] : row?.jobs) as { completed_at?: unknown } | null;
  const completedAt = typeof job?.completed_at === "string" ? job.completed_at : "";
  return completedAt ? localDate(new Date(completedAt), timezone) : null;
}
