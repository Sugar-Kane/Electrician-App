import Link from "next/link";
import { redirect } from "next/navigation";

import { Banner } from "@/components/ui/banner";
import { currentMfaStep } from "@/lib/mfa-server";

/**
 * Two-step sign-in, on every signed-in page: someone who has it set up but
 * hasn't entered the code this session is sent to enter it; an owner or admin
 * without it sees a gentle reminder. It is optional, so nothing is blocked.
 */
export async function MfaNotice() {
  const step = await currentMfaStep();
  if (step === "verify") redirect("/mfa");
  if (step !== "recommend") return null;
  return (
    <div className="mb-2">
      <Banner tone="caution">
        Recommended: turn on two-step sign-in so a stolen password alone can&apos;t open your business.{" "}
        <Link href="/settings/security" className="font-semibold underline">
          Set it up
        </Link>
      </Banner>
    </div>
  );
}
