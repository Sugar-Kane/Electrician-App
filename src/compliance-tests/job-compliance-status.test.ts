/** CT-STATUS-001: the job's "deposit available" figure never exceeds the lawful pre-work deposit, and nothing is offered while the customer may cancel. */
import test from "node:test";
import assert from "node:assert/strict";

import { jobComplianceStatus, type JobStatusFacts } from "../lib/job-compliance-status.ts";

const base: JobStatusFacts = {
  closed: false,
  agreement: { signed: true, sent: true },
  rightToCancel: null,
  changeOrdersAwaiting: 0,
  totalCents: 2_000_00,
  collectedCents: 0,
  scheduled: false,
};

test("CT-STATUS-001: the deposit offered is 10% or $1,000, less what was already collected", () => {
  assert.equal(jobComplianceStatus(base)[0]?.label, "Deposit available: $200");
  assert.equal(jobComplianceStatus({ ...base, totalCents: 25_000_00 })[0]?.label, "Deposit available: $1,000");
  assert.equal(jobComplianceStatus({ ...base, collectedCents: 180_00 })[0]?.label, "Deposit available: $20");
  // Fully collected: no deposit offered, ready instead.
  assert.equal(jobComplianceStatus({ ...base, collectedCents: 200_00 })[0]?.label, "Ready to schedule");
});

test("CT-STATUS-001: no deposit is offered while unsigned or while the customer may cancel; a cancellation shows the refund", () => {
  const unsigned = jobComplianceStatus({ ...base, agreement: { signed: false, sent: false } });
  assert.equal(unsigned[0]?.label, "Customer signature needed");
  assert.ok(!unsigned.some((item) => item.label.startsWith("Deposit")));
  const cancellable = jobComplianceStatus({
    ...base,
    rightToCancel: { open: true, lastDayLabel: "Wed, Dec 9, 2026", cancelledLabel: "", refundDueLabel: "", refundOverdue: false, refundsCompleted: false },
  });
  assert.ok(cancellable.some((item) => item.label === "Customer can cancel until Wed, Dec 9, 2026"));
  assert.ok(!cancellable.some((item) => item.label.startsWith("Deposit")));
  const cancelled = jobComplianceStatus({
    ...base,
    rightToCancel: { open: false, lastDayLabel: "", cancelledLabel: "Dec 5", refundDueLabel: "Dec 15", refundOverdue: false, refundsCompleted: false },
  });
  assert.deepEqual(cancelled.map((item) => item.label), ["Refund due by Dec 15"]);
});
