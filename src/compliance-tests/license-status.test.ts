/** CT-LICENSE-001: a lapsed or unchecked contractor license is surfaced, and a lapsed one stops new work and money ahead of work, with no override. */
import test from "node:test";
import assert from "node:assert/strict";

import { licenseEngineFacts, licenseWarning } from "../lib/license-status.ts";
import { evaluate } from "../lib/compliance/engine.ts";

const today = "2026-11-28";
const good = { number: "1162180", status: "active", expiresOn: "2027-06-30", verifiedOn: "2026-11-01" };
const facts = (license: typeof good | Record<string, unknown>) => {
  const l = license as typeof good;
  return { license: licenseEngineFacts(licenseWarning(l, today), l) };
};

test("CT-LICENSE-001: an active, recently checked license warns of nothing and billing goes on", () => {
  assert.deepEqual(licenseWarning(good, today), { level: "none" });
  for (const action of ["draft_contract", "start_work", "request_payment", "send_invoice"] as const) {
    assert.equal(evaluate(action, facts(good)).outcome, "ALLOW", action);
  }
});

test("CT-LICENSE-001: missing details or a check older than 90 days is a reminder, never a block", () => {
  for (const license of [
    { ...good, status: null },
    { ...good, expiresOn: null },
    { ...good, verifiedOn: null },
    { ...good, verifiedOn: "2026-08-29" },
    { ...good, number: "" },
  ]) {
    assert.equal(licenseWarning(license as typeof good, today).level, "stale", JSON.stringify(license));
    for (const action of ["draft_contract", "start_work", "request_payment", "send_invoice"] as const) {
      const result = evaluate(action, facts(license));
      assert.equal(result.outcome, "ALLOW_WITH_INFORMATION", `${action} ${JSON.stringify(license)}`);
      assert.equal(result.allowed, true);
    }
  }
  assert.equal(licenseWarning({ ...good, verifiedOn: "2026-08-30" }, today).level, "none");
});

test("CT-LICENSE-001: a lapsed license blocks new contracts, new work and pay links, and nothing overrides it", () => {
  for (const license of [{ ...good, status: "expired" }, { ...good, status: "suspended" }, { ...good, expiresOn: "2026-11-27" }]) {
    assert.equal(licenseWarning(license, today).level, "lapsed", JSON.stringify(license));
    for (const action of ["draft_contract", "send_contract", "start_work", "request_payment"] as const) {
      const result = evaluate(action, { ...facts(license), acknowledged: ["CA-LICENSE-ACTIVE"] });
      assert.equal(result.outcome, "BLOCK", `${action} ${JSON.stringify(license)}`);
      assert.equal(result.primary?.ruleId, "CA-LICENSE-ACTIVE");
    }
  }
  // Expiring today is still valid today.
  assert.equal(licenseWarning({ ...good, expiresOn: today }, today).level, "none");
});

test("CT-LICENSE-001: on a lapsed license, an invoice for work done while licensed goes; anything unclear waits for review", () => {
  const expired = facts({ ...good, expiresOn: "2026-11-27" });
  assert.equal(evaluate("send_invoice", { ...expired, workPerformedOn: "2026-11-20" }).outcome, "ALLOW_WITH_INFORMATION");
  assert.equal(evaluate("send_invoice", { ...expired, workPerformedOn: "2026-11-27" }).outcome, "ALLOW_WITH_INFORMATION");
  assert.equal(evaluate("send_invoice", { ...expired, workPerformedOn: "2026-11-28" }).outcome, "REQUIRE_REVIEW");
  assert.equal(evaluate("send_invoice", { ...expired, workPerformedOn: null }).outcome, "REQUIRE_REVIEW");
  // Recorded as suspended with no expiry to compare: review.
  assert.equal(evaluate("send_invoice", { ...facts({ ...good, status: "suspended", expiresOn: null }), workPerformedOn: "2026-11-01" }).outcome, "REQUIRE_REVIEW");
  // Money received is always recorded.
  assert.equal(evaluate("take_payment", expired).allowed, true);
});
