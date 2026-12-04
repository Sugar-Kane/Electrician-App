/**
 * The rule registry: every rule Volteira enforces, as data with its authority,
 * verification status and the actions it governs, and its check. The checks
 * reuse the tested rule modules (ca-home-improvement, payment-plan,
 * license-status, messaging-rules, mfa-policy) rather than restating them.
 *
 * Import-free apart from those pure modules, so it is tested directly.
 */
import type { ComplianceAction, Decision, RuleMeta } from "./types.ts";

/** What the engine is told about the action, loaded once by the server (facts-server.ts). */
export type ComplianceFacts = {
  licenseUnavailable?: boolean;
  /** The business's license as recorded (license-status.ts). */
  license?: {
    level: "none" | "stale" | "lapsed";
    status: string | null;
    expiresOn: string | null;
    message: string;
  };
  /** For an invoice: the last day work on the job was performed ("2026-12-01"), if known. */
  workPerformedOn?: string | null;
  /** The pre-work payment allowance refused this amount (B&P 7159.5), with its reason. */
  preWorkRefusal?: string;
  /** The buyer may still cancel, or has cancelled (Civ 1689.6 et seq.), with the reason. */
  cancellationHold?: string;
  /** Two-step sign-in is unfinished for a person who must use it. */
  mfaRefusal?: string;
  /** Starting home improvement work with no contract signed by both parties. */
  homeImprovementUnsigned?: boolean;
  /** The customer opted out of texts (TCPA revocation), with the reason. */
  textRefusal?: string;
  /** Rule IDs the person has acknowledged for this action (recorded by the caller). */
  acknowledged?: readonly string[];
};

export type Rule = RuleMeta & { check: (action: ComplianceAction, facts: ComplianceFacts) => Decision | null };

const SETTINGS_LICENSE = "Update your license in Settings → Business.";

export const RULES: readonly Rule[] = [
  {
    id: "CA-LICENSE-ACTIVE",
    jurisdiction: "CA",
    authority: "Cal. Bus. & Prof. Code §§ 7028, 7031",
    sourceUrl: "compliance/legal-text/ca-bp-contractors-2026.json#bp-7031",
    effectiveFrom: "2026-01-01",
    version: "2",
    // Text read verbatim (CSLB 2026 Law Book, 2026-12-04). Whether "licensed at all
    // times during the performance" is met by the completion date is for counsel.
    verification: "verified",
    kind: "statute",
    explain:
      "An unlicensed contractor may not contract for or perform work and cannot recover payment for it. New contracts, new work and requests for money ahead of work wait for an active license; billing for work done while licensed goes on; anything unclear goes to review.",
    actions: ["draft_contract", "send_contract", "start_work", "request_payment", "send_invoice", "collect_invoice", "take_payment"],
    tests: ["CT-LICENSE-001", "CT-ENGINE-001"],
    check(action, facts) {
      if (facts.licenseUnavailable && action !== "take_payment") {
        return {
          outcome: "REQUIRE_REVIEW", ruleId: "CA-LICENSE-ACTIVE",
          message: "The contractor license could not be checked.", nextAction: "Try again before continuing.",
        };
      }
      const license = facts.license;
      if (!license || license.level === "none") return null;
      if (license.level === "stale") {
        return { outcome: "ALLOW_WITH_INFORMATION", ruleId: "CA-LICENSE-ACTIVE", message: license.message, nextAction: SETTINGS_LICENSE };
      }
      // Lapsed: recorded as not active, or past its expiry.
      if (action === "take_payment") {
        // Money already received is always recorded (never hide a financial record).
        return { outcome: "ALLOW_WITH_INFORMATION", ruleId: "CA-LICENSE-ACTIVE", message: `${license.message} The payment is recorded.` };
      }
      if (action === "send_invoice" || action === "collect_invoice") {
        const doneWhileLicensed = Boolean(license.expiresOn && facts.workPerformedOn && facts.workPerformedOn <= license.expiresOn);
        return doneWhileLicensed
          ? {
              outcome: "ALLOW_WITH_INFORMATION",
              ruleId: "CA-LICENSE-ACTIVE",
              message: "The recorded work date falls within the recorded license period.",
            }
          : {
              outcome: "REQUIRE_REVIEW",
              ruleId: "CA-LICENSE-ACTIVE",
              message: `${license.message} Billing for this job needs a look first: it isn't clear the work was done while licensed.`,
              nextAction: SETTINGS_LICENSE,
            };
      }
      return {
        outcome: "BLOCK",
        ruleId: "CA-LICENSE-ACTIVE",
        message: `${license.message} New contracts, new work and payment requests wait until it is active.`,
        nextAction: SETTINGS_LICENSE,
      };
    },
  },
  {
    id: "CA-HIC-PREWORK-PAYMENT",
    jurisdiction: "CA",
    authority: "Cal. Bus. & Prof. Code § 7159.5(a)(3), (a)(5)",
    sourceUrl: "https://www.cslb.ca.gov/Resources/GuidesAndPublications/2026/2026_CSLB_Law_Book.pdf",
    effectiveFrom: "2026-01-01",
    version: "1",
    verification: "verified",
    kind: "statute",
    explain:
      "Before the work, a home improvement contractor may take only the downpayment (10% of the price or $1,000, whichever is less) plus progress payments for work actually done.",
    actions: ["request_payment", "take_payment", "send_invoice", "collect_invoice"],
    tests: ["CT-DEPOSIT-006", "CT-DEPOSIT-007"],
    check(action, facts) {
      if (!facts.preWorkRefusal) return null;
      return {
        outcome: "BLOCK",
        ruleId: "CA-HIC-PREWORK-PAYMENT",
        message: facts.preWorkRefusal,
        nextAction: "Mark the finished work as done on the payment plan, then ask for that payment.",
      };
    },
  },
  {
    id: "CA-HIC-CANCELLATION-PERIOD",
    jurisdiction: "CA",
    authority: "Cal. Civ. Code §§ 1689.6, 1689.7, 1689.10; Cal. Bus. & Prof. Code § 7159(e)(6)",
    sourceUrl: "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1689.6",
    effectiveFrom: "2026-01-01",
    version: "1",
    // Civil Code text could not be read (leginfo bot check, 2026-12-04). No B&P or
    // federal text read prohibits work or a lawful downpayment during the period
    // (compliance/legal-text/FINDINGS-2026-12.md A5.4); the hold stays until 1689.5 et seq. is read.
    verification: "pending",
    kind: "statute",
    explain:
      "While the buyer may still cancel, Volteira holds payment requests and the start of work (to be narrowed to what the verified law requires); after a cancellation nothing more is collected and everything paid is refunded.",
    actions: ["request_payment", "take_payment", "start_work", "collect_invoice"],
    tests: ["CT-HIC-006"],
    check(action, facts) {
      if (!facts.cancellationHold) return null;
      return {
        outcome: "BLOCK",
        ruleId: "CA-HIC-CANCELLATION-PERIOD",
        message: facts.cancellationHold,
        nextAction: "Review the contract's cancellation status on the job.",
      };
    },
  },
  {
    id: "CA-HIC-SIGN-BEFORE-WORK",
    jurisdiction: "CA",
    authority: "Cal. Bus. & Prof. Code § 7159(d)",
    sourceUrl: "https://www.cslb.ca.gov/Resources/GuidesAndPublications/2026/2026_CSLB_Law_Book.pdf",
    effectiveFrom: "2026-01-01",
    version: "1",
    verification: "verified",
    kind: "policy",
    explain:
      "A home improvement contract is signed by both parties before covered work starts. By Adam's decision (2026-12-04) Volteira warns and records an acknowledgement rather than blocking; diagnostics, estimates and buying materials are never asked.",
    actions: ["start_work"],
    tests: ["CT-HIC-008"],
    check(action, facts) {
      if (!facts.homeImprovementUnsigned) return null;
      const acknowledged = facts.acknowledged?.includes("CA-HIC-SIGN-BEFORE-WORK") ?? false;
      return {
        outcome: acknowledged ? "ALLOW_WITH_INFORMATION" : "REQUIRE_INFORMATION",
        ruleId: "CA-HIC-SIGN-BEFORE-WORK",
        message: "This job has no contract signed by you and the customer. California requires a signed home improvement contract before work starts.",
        nextAction: "Send the contract for signature from the Contract card.",
        acknowledgement: "I understand, start work anyway",
      };
    },
  },
  {
    id: "US-TCPA-REVOCATION",
    jurisdiction: "US",
    authority: "47 CFR § 64.1200(a)(10)",
    sourceUrl: "compliance/legal-text/federal-2026.json#cfr-47-64-1200-a-10",
    effectiveFrom: "2025-04-11",
    version: "1",
    // eCFR as of 2026-12-02. Volteira honors every means of revoking, not only a designated one.
    verification: "verified",
    kind: "statute",
    explain: "Honor revocation by any reasonable means. Volteira uses a customer's START text as one way to record renewed service-text permission.",
    actions: ["send_text"],
    tests: ["CT-SMS-002"],
    check(action, facts) {
      if (!facts.textRefusal) return null;
      return { outcome: "BLOCK", ruleId: "US-TCPA-REVOCATION", message: facts.textRefusal, nextAction: "Email them instead, or call." };
    },
  },
  {
    id: "PLATFORM-MFA",
    jurisdiction: "platform",
    authority: "Volteira security policy (compliance SEC-001-002)",
    sourceUrl: "docs/security/MFA.md",
    effectiveFrom: "2026-12-10",
    version: "1",
    verification: "policy",
    kind: "policy",
    explain: "Owners, admins and platform staff finish two-step sign-in before money and admin actions.",
    actions: ["billing_change", "request_payment", "send_invoice"],
    tests: ["CT-MFA-001"],
    check(action, facts) {
      if (!facts.mfaRefusal) return null;
      return { outcome: "BLOCK", ruleId: "PLATFORM-MFA", message: facts.mfaRefusal, nextAction: "Open Settings → Two-step sign-in." };
    },
  },
];

export function ruleById(id: string): Rule | undefined {
  return RULES.find((rule) => rule.id === id);
}
