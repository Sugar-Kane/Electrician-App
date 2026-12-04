import Link from "next/link";

import { Banner } from "@/components/ui/banner";
import { agreementsFor } from "@/lib/platform-agreements-server";
import { currentContext } from "@/lib/request-context";

/**
 * Asks the owner, once, to accept Volteira's published agreements. Shown only
 * while a published version hasn't been accepted. Drafts never appear.
 */
export async function AgreementNotice() {
  const context = await currentContext();
  if (!context || context.role !== "owner") return null;
  const { pending } = await agreementsFor(context.organizationId);
  if (!pending.length) return null;
  return (
    <div className="mb-2">
      <Banner tone="caution">
        Volteira&apos;s terms have been updated.{" "}
        <Link href="/settings/agreements" className="font-semibold underline">
          Review and accept
        </Link>
      </Banner>
    </div>
  );
}
