import "server-only";

import type { Json } from "@/lib/database.types";
import { readServiceCounties } from "@/lib/service-county";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createPublicClient } from "@/lib/supabase/public";

export type PublicBookingPage = {
  organization_id: string;
  slug: string;
  display_name: string;
  business_phone: string | null;
  timezone: string;
  base_city: string;
  base_state: string;
  base_postal_code: string;
  automatic_booking_radius_miles: number;
  diagnostic_fee_cents: number;
  diagnostic_minutes: number;
  credit_diagnostic_to_repair: boolean;
  emergency_fee_cents: number;
  after_hours_fee_cents: number;
  cancellation_fee_cents: number;
  free_reschedule_hours: number;
  business_hours: Json;
  /** Empty until the tenant uploads one; the page falls back to a wordmark. */
  logo_path: string | null;
  /** Empty until the tenant picks one; the page falls back to the product's. */
  brand_color: string | null;
  /**
   * The counties the business serves, when it lists any (service-county.ts).
   * Empty means the automatic booking radius decides.
   */
  service_counties: string[];
};

/** A row as the public booking-page functions return it. */
type BookingPageRow = Omit<PublicBookingPage, "service_counties">;

export type PublicBookingSlot = {
  slot_start: string;
  slot_end: string;
  fee_cents: number;
  priority: string;
};

export type PublicBookingConfirmation = {
  display_name: string;
  customer_first_name: string;
  job_number: number;
  booking_status: string;
  arrival_window_start: string;
  arrival_window_end: string;
  service_city: string;
  service_state: string;
  amount_paid_cents: number;
  timezone: string;
  business_phone: string | null;
};

export async function getPublicBookingPage(slug: string) {
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("get_public_booking_page", {
    p_slug: slug,
  });

  if (error) return null;
  const row = (data as BookingPageRow[] | null)?.[0] ?? null;
  if (!row) return null;

  /*
   * Read here, on the server, rather than added to the public function: its
   * columns are fixed, and widening them means dropping and recreating it for
   * every caller. The page says the counties out loud, so nothing is revealed
   * that the page itself does not show.
   */
  const { data: settings } = await getSupabaseAdmin()
    .from("service_settings")
    .select("service_counties")
    .eq("organization_id", row.organization_id)
    .maybeSingle();

  return { ...row, service_counties: readServiceCounties(settings?.service_counties) } satisfies PublicBookingPage;
}

/**
 * The booking page for a hostname a tenant pointed at us.
 *
 * Reads the header the middleware set rather than the raw `Host`, so the
 * normalisation rules — case, port, trailing dot, forwarded lists — live in one
 * place and cannot disagree between the routing decision and the lookup.
 *
 * Null for a host nobody has claimed, which the route turns into a 404. That is
 * the honest answer: somebody has pointed DNS at us for a name we have never
 * heard of.
 */
export async function getBookingPageByHost(host: string) {
  if (!host) return null;

  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("get_booking_page_by_host", {
    p_host: host,
  });

  if (error) return null;
  return ((data as BookingPageRow[] | null)?.[0] ?? null);
}

export async function getPublicBookingSlots(slug: string, days = 21) {
  const supabase = createPublicClient();
  /*
   * No date, on purpose.
   *
   * This passed `new Date().toISOString().slice(0, 10)` — the UTC date — which
   * from five in the afternoon Pacific is already tomorrow, so the page quietly
   * dropped the rest of the working day every evening. Only the function knows
   * the business's timezone, so only the function can say what "today" is; null
   * asks it to.
   */
  const { data, error } = await supabase.rpc("list_public_booking_slots", {
    p_slug: slug,
    p_from_date: null,
    p_days: days,
  });

  if (error) return [];
  return (data as PublicBookingSlot[] | null) ?? [];
}

export async function attachCheckoutToBooking(
  bookingToken: string,
  checkoutSessionId: string,
) {
  // This is a mutation, reached only from our server after Stripe created the
  // session. Never give the anonymous browser key authority to attach money to
  // a booking.
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("attach_public_booking_checkout", {
    p_booking_token: bookingToken,
    p_checkout_session_id: checkoutSessionId,
  });

  return !error && data === true;
}

/** Give a newly submitted web booking the same clock as its Checkout session. */
export async function prepareBookingCheckout(bookingToken: string, expiresAt: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("booking_requests")
    .update({ expires_at: expiresAt })
    .eq("public_token", bookingToken)
    .eq("status", "awaiting_payment")
    .is("deposit_checkout_session_id", null)
    .select("id")
    .maybeSingle();

  return !error && Boolean(data);
}

/** Release a web slot when Stripe could not produce or attach its checkout. */
export async function releaseBookingCheckoutSetup(bookingToken: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("booking_requests")
    .update({ status: "expired" })
    .eq("public_token", bookingToken)
    .eq("status", "awaiting_payment")
    .is("deposit_checkout_session_id", null)
    .select("id")
    .maybeSingle();

  return !error && Boolean(data);
}

export type BookingPaymentIntent = {
  organization_id: string;
  organization_slug: string;
  business_name: string;
  status: string;
  fee_cents: number;
  email: string | null;
  diagnostic_minutes: number;
  priority: string;
  already_paid: boolean;
  checkout_session_id: string | null;
  expires_at: string | null;
};

/**
 * What a payment page may know about a booking it holds the token for.
 *
 * Deliberately thin. The page is reached from a link in a text message by
 * somebody with no account, so the token is the whole of the authorisation and
 * the answer carries nothing that would help a guesser learn about another
 * booking.
 */
export async function getBookingPaymentIntent(
  bookingToken: string,
): Promise<BookingPaymentIntent | null> {
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("get_booking_payment_intent", {
    p_booking_token: bookingToken,
  });

  if (error) return null;
  return ((data as BookingPaymentIntent[] | null)?.[0] ?? null);
}

export async function confirmPublicBookingPayment(input: {
  bookingToken: string;
  checkoutSessionId: string;
  paymentIntentId: string;
  amountCents: number;
  currency: string;
  /** When the customer paid, by Stripe's clock; judged against the window, not when this runs. */
  paidAt?: string;
}) {
  // Only a signature-verified Stripe event (or a server-side retrieval of the
  // completed session) reaches this helper. The database permission mirrors
  // that boundary: service role, never anon/authenticated.
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("confirm_public_booking_payment", {
    p_booking_token: input.bookingToken,
    p_checkout_session_id: input.checkoutSessionId,
    p_payment_intent_id: input.paymentIntentId,
    p_amount_cents: input.amountCents,
    p_currency: input.currency,
    ...(input.paidAt ? { p_paid_at: input.paidAt } : {}),
  });

  if (error) throw new Error("Unable to confirm the paid booking.");
  return data as string;
}

export async function expirePublicBookingCheckout(
  bookingToken: string,
  checkoutSessionId: string,
) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("expire_public_booking_checkout", {
    p_booking_token: bookingToken,
    p_checkout_session_id: checkoutSessionId,
  });

  if (error) throw new Error("Unable to release the expired booking hold.");
  return data === true;
}

/** Mark an elapsed hold expired even when an older row never received a session. */
export async function expirePublicBookingHold(bookingToken: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("expire_public_booking_hold", {
    p_booking_token: bookingToken,
  });

  if (error) throw new Error("Unable to release the expired booking hold.");
  return data === true;
}

export async function getPublicBookingConfirmation(
  bookingToken: string,
  checkoutSessionId: string,
) {
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc("get_public_booking_confirmation", {
    p_booking_token: bookingToken,
    p_checkout_session_id: checkoutSessionId,
  });

  if (error) return null;
  return ((data as PublicBookingConfirmation[] | null)?.[0] ?? null);
}
