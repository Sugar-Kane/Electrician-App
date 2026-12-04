"use server";

import { revalidatePath } from "next/cache";

import { agreementsFor } from "@/lib/platform-agreements-server";
import { activeMembership } from "@/lib/request-context";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";

export type AcceptState = { error: string; notice?: string };

/** The owner accepts every published agreement still pending, in one step. RLS refuses drafts and non-owners. */
export async function acceptAgreements(_previous: AcceptState, formData: FormData): Promise<AcceptState> {
  const { data: membership } = await activeMembership();
  const organizationId = typeof membership?.organization_id === "string" ? membership.organization_id : "";
  if (!organizationId) return { error: "You are not a member of a business." };
  if (membership?.role !== "owner") return { error: "Only the business owner can accept Volteira's terms." };
  if (formData.get("agree") !== "on") return { error: "Tick the box to confirm you've read them." };
  const { pending } = await agreementsFor(organizationId);
  if (!pending.length) return { error: "", notice: "There's nothing to accept." };
  const supabase = asFlexibleClient(await createClient());
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase.from("tenant_agreement_acceptances").insert(
    pending.map((agreement) => ({ organization_id: organizationId, document: agreement.document, version: agreement.version, accepted_by: auth.user?.id ?? null })),
  );
  if (error) return { error: "That couldn't be saved. Try again." };
  revalidatePath("/", "layout");
  return { error: "", notice: "Accepted. Thank you." };
}
