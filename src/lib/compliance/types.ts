/**
 * Volteira's compliance engine: shared types. See docs/compliance/COMPLIANCE-ARCHITECTURE.md.
 * Import-free, so rules and the engine are tested directly.
 */

/** Least to most restrictive. The engine returns the most restrictive decision any rule makes. */
export const OUTCOMES = [
  "ALLOW",
  "ALLOW_WITH_INFORMATION",
  "REQUIRE_INFORMATION",
  "REQUIRE_SIGNATURE",
  "REQUIRE_EVIDENCE",
  "REQUIRE_REVIEW",
  "BLOCK",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Everything the platform does that a rule may govern. Every enforcement point names one. */
export type ComplianceAction =
  | "draft_contract"
  | "send_contract"
  | "start_work"
  | "request_payment"
  | "take_payment"
  | "send_invoice"
  | "collect_invoice"
  | "send_text"
  | "billing_change";

/**
 * How sure we are of the rule's legal basis:
 * - verified: the controlling text was read from an official source (cited);
 * - pending: the text is being verified (see compliance/legal-text);
 * - counsel: interpretation is open and listed for counsel;
 * - policy: not a legal rule but a Volteira or tenant choice.
 */
export type Verification = "verified" | "pending" | "counsel" | "policy";

export type RuleMeta = {
  id: string;
  jurisdiction: "CA" | "US" | "platform";
  /** Citation, e.g. "Cal. Bus. & Prof. Code § 7159.5(a)(3)". */
  authority: string;
  sourceUrl: string;
  /** "2026-01-01": from when the rule applies. */
  effectiveFrom: string;
  version: string;
  verification: Verification;
  /** statute: cannot be turned off by a tenant. policy: a Volteira or tenant choice. */
  kind: "statute" | "policy";
  /** What the rule is for, in plain words, for "Why?" and the docs. */
  explain: string;
  actions: readonly ComplianceAction[];
  /** Compliance test IDs (compliance/tests/manifest.json) that pin it down. */
  tests: readonly string[];
};

export type Decision = {
  outcome: Outcome;
  ruleId: string;
  /** Short and plain, for the screen, the assistant and ChatGPT. */
  message: string;
  /** The next lawful step, offered instead of a dead end ("I can send the change order now."). */
  nextAction?: string;
  /** Set when the person may go on by acknowledging; the acknowledgement is recorded. */
  acknowledgement?: string;
};

export type Evaluation = {
  outcome: Outcome;
  /** True unless the outcome is BLOCK, REQUIRE_REVIEW, or an unmet REQUIRE_* without an acknowledgement path. */
  allowed: boolean;
  decisions: Decision[];
  /** The decision that set the outcome, for a one-line reply. */
  primary: Decision | null;
};
