import Link from "next/link";

import { Banner } from "@/components/ui/banner";
import { businessLicenseWarning } from "@/lib/license-status-server";
import { currentContext } from "@/lib/request-context";

/**
 * The contractor license reminder on every page, for owners and admins
 * (compliance CSLB-001-002): a reminder when it hasn't been entered or checked
 * in 90 days, and a plain warning when it is recorded as lapsed (new contracts,
 * work and pay links wait until it is active: rule CA-LICENSE-ACTIVE).
 */
export async function LicenseNotice() {
  const context = await currentContext();
  if (!context || (context.role !== "owner" && context.role !== "admin")) return null;
  const warning = await businessLicenseWarning(context.organizationId);
  if (warning.level === "none") return null;
  const blocking = warning.level === "lapsed";
  return (
    <div className="mb-2">
      <Banner tone={blocking ? "critical" : "caution"}>
        {warning.message}
        {blocking ? " New contracts, new work and pay links wait until it is active again. " : " "}
        <Link href="/settings/business" className="font-semibold underline">
          {blocking ? "Review it" : "Update it"}
        </Link>
      </Banner>
    </div>
  );
}
