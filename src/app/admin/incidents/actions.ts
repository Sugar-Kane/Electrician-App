"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { zonedWallClockToIso } from "@/lib/schedule-labels";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";
import { DATA_OWNERS, INCIDENT_CLASSIFICATIONS } from "@/lib/breach-clocks";

/**
 * Security incidents (docs/security/INCIDENT-RESPONSE-PLAN.md). Each goes
 * straight to an admin_incident_* function, which refuses anyone but the
 * platform owner and writes a timeline entry. Times are typed in Pacific time.
 */

const ZONE = "America/Los_Angeles";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(formData: FormData, key: string, max = 4000): string {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}
function when(formData: FormData, key: string): string | null {
  const local = field(formData, key, 20);
  return local ? zonedWallClockToIso(local, ZONE) || null : null;
}
function why(error: { code?: string; message?: string } | null): string {
  if (!error) return "That didn't save.";
  if (["PT409", "22023", "P0002"].includes(error.code ?? "")) return error.message ?? "That didn't save.";
  if (error.code === "42501") return "Only the platform owner can do that.";
  return "That didn't save.";
}

export async function declareIncident(formData: FormData): Promise<void> {
  const supabase = asFlexibleClient(await createClient());
  const { data, error } = await supabase.rpc("admin_incident_declare", {
    p_title: field(formData, "title", 200),
    p_discovered_at: when(formData, "discoveredAt"),
    p_discovery_method: field(formData, "discoveryMethod", 1000) || null,
  });
  if (error || typeof data !== "string") redirect(`/admin/incidents?error=${encodeURIComponent(why(error))}`);
  revalidatePath("/admin/incidents");
  redirect(`/admin/incidents/${data}`);
}

export async function updateIncident(formData: FormData): Promise<void> {
  const id = field(formData, "id", 64);
  if (!UUID.test(id)) redirect("/admin/incidents");
  const classification = field(formData, "classification", 30);
  const dataOwner = field(formData, "dataOwner", 20);
  const residents = field(formData, "caResidents", 12);
  const supabase = asFlexibleClient(await createClient());
  const { error } = await supabase.rpc("admin_incident_update", {
    p_id: id,
    p_expected_updated_at: field(formData, "updatedAt", 64),
    p_discovered_at: when(formData, "discoveredAt"),
    p_classification: (INCIDENT_CLASSIFICATIONS as readonly string[]).includes(classification) ? classification : "suspected",
    p_data_owner: (DATA_OWNERS as readonly string[]).includes(dataOwner) ? dataOwner : "tenant",
    p_affected_organization_ids: formData.getAll("organizations").map(String).filter((value) => UUID.test(value)),
    p_systems: field(formData, "systems", 2000) || null,
    p_data_types: field(formData, "dataTypes", 2000) || null,
    p_ca_residents: residents && /^\d+$/.test(residents) ? Number(residents) : null,
    p_law_enforcement_delay: field(formData, "lawEnforcementDelay", 2000) || null,
    p_notice_decision: field(formData, "noticeDecision", 4000) || null,
    p_tenants_notified_at: when(formData, "tenantsNotifiedAt"),
    p_residents_notified_at: when(formData, "residentsNotifiedAt"),
    p_ag_sample_sent_at: when(formData, "agSampleSentAt"),
  });
  revalidatePath(`/admin/incidents/${id}`);
  redirect(`/admin/incidents/${id}${error ? `?error=${encodeURIComponent(why(error))}` : "?saved=1"}`);
}

export async function noteIncident(formData: FormData): Promise<void> {
  const id = field(formData, "id", 64);
  if (!UUID.test(id)) redirect("/admin/incidents");
  const supabase = asFlexibleClient(await createClient());
  const { error } = await supabase.rpc("admin_incident_note", {
    p_id: id,
    p_entry: field(formData, "entry", 4000),
    p_close: field(formData, "close", 5) === "1",
  });
  revalidatePath(`/admin/incidents/${id}`);
  redirect(`/admin/incidents/${id}${error ? `?error=${encodeURIComponent(why(error))}` : ""}`);
}
