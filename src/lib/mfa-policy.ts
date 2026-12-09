/**
 * Two-step sign-in (compliance SEC-001-002). Anyone can turn it on: a password
 * plus a code from an authenticator app. It is optional for everyone (Adam's
 * decision, 2026-12-09, removing the 2026-12-10 deadline set on 2026-11-26).
 * Owners, admins and Volteira's own platform staff see a gentle reminder until
 * they turn it on; nobody is blocked for not having it.
 *
 * Anyone who has set it up is always asked for the code at sign-in, and their
 * money and admin actions wait until they have entered it.
 *
 * Import-free, so the rule is tested directly.
 */

export type MfaStep =
  /** Nothing to do. */
  | "none"
  /** Set up, but this session has not entered its code yet. */
  | "verify"
  /** Not set up, and recommended for this person: a reminder they can ignore. */
  | "recommend";

/** Whether two-step sign-in is recommended for this person (owners, admins, platform staff). */
export function mfaRecommendedFor(input: { role: string; platformAdmin: boolean }): boolean {
  return input.platformAdmin || input.role === "owner" || input.role === "admin";
}

export function mfaStep(input: {
  recommended: boolean;
  /** The session's assurance level: "aal1" after a password, "aal2" after the code. */
  aal: string | null;
  /** A verified authenticator factor exists. */
  hasFactor: boolean;
}): MfaStep {
  if (input.hasFactor) return input.aal === "aal2" ? "none" : "verify";
  return input.recommended ? "recommend" : "none";
}

/** Whether a step stops owner/admin actions and the admin area: only an unentered code. */
export function mfaBlocks(step: MfaStep): boolean {
  return step === "verify";
}

/** A six-digit code from an authenticator app, spaces allowed. */
export function readTotpCode(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\s+/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}
