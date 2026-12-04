/** CT-BREACH-001: breach notification clocks run from discovery, by whose data it is, and pause only for a law-enforcement delay. */
import test from "node:test";
import assert from "node:assert/strict";

import { breachClocks, nextClock, type IncidentFacts } from "../lib/breach-clocks.ts";

const base: IncidentFacts = {
  discoveredAt: "2026-12-01T18:00:00.000Z",
  classification: "confirmed_breach",
  dataOwner: "both",
  caResidents: 800,
  lawEnforcementDelay: false,
  tenantsNotifiedAt: null,
  residentsNotifiedAt: null,
  agSampleSentAt: null,
};
const byId = (facts: IncidentFacts, now = new Date("2026-12-02T00:00:00Z")) =>
  Object.fromEntries(breachClocks(facts, now).map((clock) => [clock.id, clock]));

test("CT-BREACH-001: a confirmed breach of tenant data means telling the businesses now", () => {
  assert.equal(byId(base).tell_tenants.status, "overdue");
  assert.equal(byId({ ...base, tenantsNotifiedAt: "2026-12-01T19:00:00Z" }).tell_tenants.status, "done");
  assert.equal(byId({ ...base, classification: "suspected" }).tell_tenants.status, "waiting");
  assert.equal(byId({ ...base, dataOwner: "volteira" }).tell_tenants.status, "not_applicable");
});

test("CT-BREACH-001: residents are due 30 calendar days from discovery, for Volteira's own data only", () => {
  const clocks = byId(base);
  assert.equal(clocks.notify_residents.dueAt, "2026-12-31T18:00:00.000Z");
  assert.equal(clocks.notify_residents.status, "due");
  assert.equal(byId(base, new Date("2027-01-01T00:00:00Z")).notify_residents.status, "overdue");
  // A tenant notifies its own customers.
  assert.equal(byId({ ...base, dataOwner: "tenant" }).notify_residents.status, "not_applicable");
  // A written law-enforcement delay pauses it.
  assert.equal(byId({ ...base, lawEnforcementDelay: true }, new Date("2027-01-05T00:00:00Z")).notify_residents.status, "paused");
  assert.equal(byId({ ...base, classification: "not_a_breach" }).notify_residents.status, "not_applicable");
});

test("CT-BREACH-001: the Attorney General sample is due 15 days after residents are notified, above 500 residents", () => {
  assert.equal(byId(base).ag_sample.status, "waiting");
  const notified = byId({ ...base, residentsNotifiedAt: "2026-12-10T18:00:00.000Z" });
  assert.equal(notified.ag_sample.dueAt, "2026-12-25T18:00:00.000Z");
  assert.equal(notified.ag_sample.status, "due");
  assert.equal(byId({ ...base, caResidents: 500 }).ag_sample.status, "not_applicable");
  assert.equal(byId({ ...base, caResidents: null }).ag_sample.status, "waiting");
});

test("CT-BREACH-001: every clock is marked unverified until Civ 1798.82 is read, and the most urgent comes first", () => {
  const clocks = breachClocks(base, new Date("2026-12-02T00:00:00Z"));
  assert.ok(clocks.every((clock) => clock.verification === "pending"));
  assert.equal(nextClock(clocks)?.id, "tell_tenants");
});
