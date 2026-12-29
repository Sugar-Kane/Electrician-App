"use server";

import { revalidatePath } from "next/cache";

import { createPublicClient } from "@/lib/supabase/public";

/**
 * The customer's answer to an estimate, from the page their link opens.
 *
 * Both go through security-definer functions keyed by the link's token, so the
 * browser never gets more than this one estimate: approving it, or sending the
 * business a message about what to change. The business sees either on the
 * job and on its timeline.
 */

export type EstimateResponseState = {
  done?: "approved" | "requested";
  error?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MESSAGE = 1000;

const REFUSED: Record<string, string> = {
  not_found: "We could not find that estimate. Call the business and they will send it again.",
  unavailable: "This estimate has been replaced. Use the latest link the business sent you.",
  lapsed: "This estimate has expired. Call the business for an up-to-date price.",
  empty: "Write what you would like changed.",
  too_long: `Keep the message under ${MAX_MESSAGE} characters.`,
};

export async function approveEstimate(token: string): Promise<EstimateResponseState> {
  if (!UUID.test(token)) return { error: REFUSED.not_found };
  const { data, error } = await createPublicClient().rpc("approve_estimate_by_link", { p_token: token });
  if (error) return { error: "The approval did not go through. Try again in a moment." };
  if (data !== "approved") return { error: REFUSED[String(data)] ?? REFUSED.not_found };
  revalidatePath(`/estimate/${token}`);
  return { done: "approved" };
}

export async function requestEstimateChanges(
  token: string,
  _previous: EstimateResponseState,
  formData: FormData,
): Promise<EstimateResponseState> {
  if (!UUID.test(token)) return { error: REFUSED.not_found };
  const message = String(formData.get("message") ?? "").trim();
  if (!message) return { error: REFUSED.empty };
  if (message.length > MAX_MESSAGE) return { error: REFUSED.too_long };
  const { data, error } = await createPublicClient().rpc("request_estimate_changes_by_link", {
    p_token: token,
    p_message: message,
  });
  if (error) return { error: "Your message did not go through. Try again in a moment." };
  if (data === "approved") return { error: "You already approved this estimate. Call the business to change it." };
  if (data !== "requested") return { error: REFUSED[String(data)] ?? REFUSED.not_found };
  return { done: "requested" };
}
