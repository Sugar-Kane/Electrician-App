/** CT-MFA-001: two-step sign-in is optional; anyone who set it up is always asked for the code before money and admin actions. */
import test from "node:test";
import assert from "node:assert/strict";

import { mfaBlocks, mfaRecommendedFor, mfaStep, readTotpCode } from "../lib/mfa-policy.ts";

test("CT-MFA-001: recommended for owners, admins and platform staff, never required", () => {
  assert.equal(mfaRecommendedFor({ role: "owner", platformAdmin: false }), true);
  assert.equal(mfaRecommendedFor({ role: "admin", platformAdmin: false }), true);
  assert.equal(mfaRecommendedFor({ role: "technician", platformAdmin: true }), true);
  assert.equal(mfaRecommendedFor({ role: "technician", platformAdmin: false }), false);

  // Not set up: a reminder at most, and nothing is blocked.
  assert.equal(mfaStep({ recommended: true, aal: "aal1", hasFactor: false }), "recommend");
  assert.equal(mfaStep({ recommended: false, aal: "aal1", hasFactor: false }), "none");
  assert.equal(mfaBlocks("recommend"), false);
  assert.equal(mfaBlocks("none"), false);
});

test("CT-MFA-001: anyone who set it up enters the code before money and admin actions", () => {
  assert.equal(mfaStep({ recommended: true, aal: "aal1", hasFactor: true }), "verify");
  assert.equal(mfaStep({ recommended: false, aal: "aal1", hasFactor: true }), "verify");
  assert.equal(mfaStep({ recommended: true, aal: "aal2", hasFactor: true }), "none");
  assert.equal(mfaBlocks("verify"), true);
});

test("CT-MFA-001: a code is exactly six digits", () => {
  assert.equal(readTotpCode("123 456"), "123456");
  assert.equal(readTotpCode("12345"), null);
  assert.equal(readTotpCode("12345a"), null);
});
