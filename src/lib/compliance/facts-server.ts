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
  const { license, timezone, available } = await licenseFacts(organizationId);
  let workPerformedOn = given.workPerformedOn;
  if (workPerformedOn === undefined && invoiceId && license.level === "lapsed") {
    workPerformedOn = await invoiceWorkPerformedOn(organizationId, invoiceId, timezone);
  }
  const evaluation = evaluate(action, { ...given, license, licenseUnavailable: !available, workPerformedOn });
  return { ...evaluation, refusal: refusalText(evaluation) };
}

/**
 * The day the invoice's job was finished, in the business's time zone, or null
 * while unfinished. Completion is recorded on job_technician_progress (the
 * latest finish when more than one technician closed it out).
 */
async function invoiceWorkPerformedOn(organizationId: string, invoiceId: string, timezone: string): Promise<string | null> {
  const database = asFlexibleClient(getSupabaseAdmin());
  const { data: invoice } = await database
    .from("invoices")
    .select("job_id")
    .eq("id", invoiceId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  const jobId = typeof (invoice as Record<string, unknown> | null)?.job_id === "string" ? String((invoice as Record<string, unknown>).job_id) : "";
  if (!jobId) return null;
  const { data: progress } = await database
    .from("job_technician_progress")
    .select("completed_at")
    .eq("organization_id", organizationId)
    .eq("job_id", jobId)
    .not("completed_at", "is", null)
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const completedAt = typeof (progress as Record<string, unknown> | null)?.completed_at === "string" ? String((progress as Record<string, unknown>).completed_at) : "";
  return completedAt ? localDate(new Date(completedAt), timezone) : null;
}
