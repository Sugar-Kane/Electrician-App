"use server";

import { revalidatePath } from "next/cache";

import { activeMembership } from "@/lib/request-context";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";

/**
 * Legal holds (records retention, compliance spec §29). An owner or admin
 * places a hold on the whole business or on one job while a dispute, claim or
 * investigation is open; nothing it covers can be deleted until it is
 * released. Written through the caller's session, so RLS and the database
 * guard decide too; the business comes from their membership, never the form.
 */

export type HoldState = { error: string; notice?: string };

function field(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

async function adminContext() {
  const { data: membership } = await activeMembership();
  const organizationId = typeof membership?.organization_id === "string" ? membership.organization_id : "";
  const role = typeof membership?.role === "string" ? membership.role : "";
  if (!organizationId) return { error: "You are not a member of a business." } as const;
  if (role !== "owner" && role !== "admin") return { error: "Only an owner or administrator can manage legal holds." } as const;
  const supabase = asFlexibleClient(await createClient());
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "You are not signed in." } as const;
  return { organizationId, supabase, userId: auth.user.id } as const;
}

export async function placeLegalHold(_previous: HoldState, formData: FormData): Promise<HoldState> {
  const context = await adminContext();
  if ("error" in context) return { error: context.error ?? "" };
  const reason = field(formData, "reason");
  if (reason.length < 3) return { error: "Say why the records are on hold (for example, the claim or dispute)." };
  if (reason.length > 500) return { error: "Keep the reason under 500 characters." };

  let jobId: string | null = null;
  if (field(formData, "scope") === "job") {
    const jobNumber = Number(field(formData, "jobNumber"));
    if (!Number.isInteger(jobNumber) || jobNumber <= 0) return { error: "Give the job number." };
    const { data: job } = await context.supabase
      .from("jobs")
      .select("id")
      .eq("organization_id", context.organizationId)
      .eq("job_number", jobNumber)
      .maybeSingle();
    if (!job) return { error: `Job ${jobNumber} could not be found.` };
    jobId = String((job as Record<string, unknown>).id);
  }

  const { error } = await context.supabase.from("legal_holds").insert({
    organization_id: context.organizationId,
    job_id: jobId,
    reason,
    placed_by: context.userId,
  });
  if (error) return { error: "The hold could not be placed." };
  revalidatePath("/settings/records");
  return { error: "", notice: jobId ? "Hold placed. That job's records can't be deleted until you release it." : "Hold placed. No records in the business can be deleted until you release it." };
}

export async function releaseLegalHold(_previous: HoldState, formData: FormData): Promise<HoldState> {
  const context = await adminContext();
  if ("error" in context) return { error: context.error ?? "" };
  const holdId = field(formData, "holdId");
  const note = field(formData, "note").slice(0, 500);
  if (!holdId) return { error: "That hold could not be found." };
  const { data, error } = await context.supabase
    .from("legal_holds")
    .update({ released_at: new Date().toISOString(), released_by: context.userId, release_note: note || null })
    .eq("id", holdId)
    .eq("organization_id", context.organizationId)
    .is("released_at", null)
    .select("id");
  if (error || !data?.length) return { error: "The hold could not be released." };
  revalidatePath("/settings/records");
  return { error: "", notice: "Released. Records it covered follow the normal retention periods again." };
}
