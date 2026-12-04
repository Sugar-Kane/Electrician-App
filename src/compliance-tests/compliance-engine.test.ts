/** CT-ENGINE-001: one engine decides every money, contract and work action; the strictest rule wins, and each rule names its authority. */
import test from "node:test";
import assert from "node:assert/strict";

import { evaluate, refusalText } from "../lib/compliance/engine.ts";
import { RULES } from "../lib/compliance/rules.ts";
import { OUTCOMES } from "../lib/compliance/types.ts";

const lapsed = { level: "lapsed" as const, status: "expired", expiresOn: "2026-11-27", message: "Your contractor license is recorded as expired." };

test("CT-ENGINE-001: with no facts against it, every action is allowed", () => {
  for (const action of ["draft_contract", "send_contract", "start_work", "request_payment", "take_payment", "send_invoice", "collect_invoice", "send_text", "billing_change"] as const) {
    const result = evaluate(action, {});
    assert.equal(result.outcome, "ALLOW", action);
    assert.equal(result.allowed, true);
    assert.equal(refusalText(result), "");
  }
});

test("CT-ENGINE-001: the strictest decision wins and carries its next step", () => {
  const result = evaluate("start_work", { license: lapsed, homeImprovementUnsigned: true, cancellationHold: "The customer can still cancel." });
  assert.equal(result.outcome, "BLOCK");
  assert.equal(result.decisions.length, 3);
  assert.ok(["CA-LICENSE-ACTIVE", "CA-HIC-CANCELLATION-PERIOD"].includes(result.primary!.ruleId));
  assert.notEqual(refusalText(result), "");
});

test("CT-ENGINE-001: an unsigned home improvement contract asks for an acknowledgement, then lets work start (warn and record)", () => {
  const asked = evaluate("start_work", { homeImprovementUnsigned: true });
  assert.equal(asked.outcome, "REQUIRE_INFORMATION");
  assert.equal(asked.allowed, false);
  assert.ok(asked.primary?.acknowledgement);
  const acknowledged = evaluate("start_work", { homeImprovementUnsigned: true, acknowledged: ["CA-HIC-SIGN-BEFORE-WORK"] });
  assert.equal(acknowledged.outcome, "ALLOW_WITH_INFORMATION");
  assert.equal(acknowledged.allowed, true);
});

test("CT-ENGINE-001: payments ahead of the work, the cancellation period, an opt-out and unfinished two-step sign-in block", () => {
  assert.equal(evaluate("request_payment", { preWorkRefusal: "More than the downpayment." }).outcome, "BLOCK");
  assert.equal(evaluate("request_payment", { cancellationHold: "The customer can still cancel." }).outcome, "BLOCK");
  assert.equal(evaluate("send_text", { textRefusal: "They texted STOP." }).outcome, "BLOCK");
  assert.equal(evaluate("billing_change", { mfaRefusal: "Finish two-step sign-in." }).outcome, "BLOCK");
  // A rule only governs its own actions.
  assert.equal(evaluate("send_text", { preWorkRefusal: "x", cancellationHold: "y", license: lapsed }).outcome, "ALLOW");
});

test("CT-ENGINE-001: every rule is registered with an authority, a verification status and a test", () => {
  const ids = new Set<string>();
  for (const rule of RULES) {
    assert.ok(!ids.has(rule.id), `duplicate ${rule.id}`);
    ids.add(rule.id);
    assert.ok(rule.authority && rule.sourceUrl && rule.explain, rule.id);
    assert.ok(["verified", "pending", "counsel", "policy"].includes(rule.verification), rule.id);
    assert.ok(rule.actions.length > 0 && rule.tests.length > 0, rule.id);
  }
  assert.equal(OUTCOMES[0], "ALLOW");
  assert.equal(OUTCOMES.at(-1), "BLOCK");
});
