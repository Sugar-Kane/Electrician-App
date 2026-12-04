"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { Json } from "@/lib/database.types";
import { buildBusinessHours, DAY_KEYS, dayKeyFor } from "@/lib/business-hours";
import { WEEKDAYS } from "@/lib/electrician-hours";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";

export type OnboardingActionState = {
  error: string;
};

function getText(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function isValidTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export async function createOwnerWorkspace(
  _previousState: OnboardingActionState,
  formData: FormData,
): Promise<OnboardingActionState> {
  const businessName = getText(formData, "businessName");
  const ownerName = getText(formData, "ownerName");
  const phone = getText(formData, "phone");
  // Optional: the CSLB license number, printed on contracts. Status and expiry are checked later in Settings.
  const licenseNumber = getText(formData, "licenseNumber").replace(/\s+/g, "");
  const address = getText(formData, "address");
  const city = getText(formData, "city");
  const state = getText(formData, "state").toUpperCase();
  const postalCode = getText(formData, "postalCode");
  const startTime = getText(formData, "startTime");
  const endTime = getText(formData, "endTime");
  const radius = Number(getText(formData, "serviceRadius"));
  const workingDays = new Set(
    formData
      .getAll("workingDays")
      .map(String)
      .filter((day) => DAY_KEYS.includes(day)),
  );

  if (businessName.length < 2 || businessName.length > 120) {
    return { error: "Enter the electrical business name." };
  }
  if (ownerName.length < 2 || ownerName.length > 120) {
    return { error: "Enter the owner’s full name." };
  }
  if (phone.replace(/\D/g, "").length < 7 || phone.length > 30) {
    return { error: "Enter a valid business phone number." };
  }
  if (address.length < 3 || address.length > 160) {
    return { error: "Enter the street address used as the route starting point." };
  }
  if (city.length < 2 || city.length > 80) {
    return { error: "Enter a valid city." };
  }
  if (!/^[A-Z]{2}$/.test(state)) {
    return { error: "Use the two-letter state abbreviation." };
  }
  if (!/^\d{5}(?:-\d{4})?$/.test(postalCode)) {
    return { error: "Enter a valid ZIP code." };
  }
  if (!Number.isInteger(radius) || radius < 1 || radius > 100) {
    return { error: "Choose a service radius between 1 and 100 miles." };
  }
  if (licenseNumber && !/^[0-9]{5,10}$/.test(licenseNumber)) {
    return { error: "A California contractor license number is 5 to 10 digits. Leave it blank to add it later." };
  }
  if (workingDays.size === 0) {
    return { error: "Select at least one normal working day." };
  }
  if (!isValidTime(startTime) || !isValidTime(endTime) || startTime >= endTime) {
    return { error: "Choose working hours with an end time after the start time." };
  }

  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      return { error: "Your session expired. Sign in again to finish setup." };
    }

    const { data: workspaceId, error } = await supabase.rpc("create_owner_workspace", {
      p_automatic_booking_radius_miles: radius,
      p_base_address_line_1: address,
      p_base_city: city,
      p_base_postal_code: postalCode,
      p_base_state: state,
      // One start and finish across every day picked, which is all this step
      // asks for. The shape itself is `business-hours.ts`'s business, so the
      // day-name keys the booking SQL reads are defined in exactly one place.
      p_business_hours: buildBusinessHours(
        WEEKDAYS.filter((day) => workingDays.has(dayKeyFor(day.value))).map((day) => ({
          weekday: day.value,
          start: startTime,
          end: endTime,
        })),
      ) as Json,
      p_business_name: businessName,
      p_owner_display_name: ownerName,
      p_phone: phone,
      p_standard_pricing_radius_miles: radius,
    });

    if (error) {
      return {
        error:
          "We couldn’t set up your business. Nothing was saved, so please try again.",
      };
    }

    if (licenseNumber && typeof workspaceId === "string") {
      // Saved through the owner's own session; a failure here never undoes the setup.
      await asFlexibleClient(supabase).from("organizations").update({ license_number: licenseNumber }).eq("id", workspaceId);
    }

    await asFlexibleClient(supabase).from("user_profiles").upsert(
      {
        user_id: authData.user.id,
        display_name: ownerName,
        phone,
        job_title: "Owner",
        timezone: "America/Los_Angeles",
      },
      { onConflict: "user_id" },
    );
  } catch {
    return {
      error:
        "We couldn’t set up your business. Check your connection and try again.",
    };
  }

  revalidatePath("/");
  redirect("/");
}
