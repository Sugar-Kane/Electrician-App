import "server-only";

import { licenseEngineFacts, licenseWarning, type LicenseWarning } from "@/lib/license-status";
import { localDate } from "@/lib/ca-home-improvement";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import type { ComplianceFacts } from "@/lib/compliance/rules";

async function readLicense(organizationId: string) {
  const { data, error } = await asFlexibleClient(getSupabaseAdmin())
    .from("organizations")
    .select("license_number, license_status, license_expires_on, license_verified_on, timezone")
    .eq("id", organizationId)
    .maybeSingle();
  const row = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const timezone = text(row.timezone) || "America/Los_Angeles";
  const license = {
    number: text(row.license_number),
    status: text(row.license_status) || null,
    expiresOn: text(row.license_expires_on) || null,
    verifiedOn: text(row.license_verified_on) || null,
  };
  return { license, timezone, available: !error && Boolean(data), warning: licenseWarning(license, localDate(new Date(), timezone)) };
}

/** The business's license warning, read fresh (license-status.ts). */
export async function businessLicenseWarning(organizationId: string): Promise<LicenseWarning> {
  return (await readLicense(organizationId)).warning;
}

/** The license as the compliance engine reads it, plus the business's time zone. */
export async function licenseFacts(organizationId: string): Promise<{ license: NonNullable<ComplianceFacts["license"]>; timezone: string; available: boolean }> {
  const { license, warning, timezone, available } = await readLicense(organizationId);
  return { license: licenseEngineFacts(warning, license), timezone, available };
}
