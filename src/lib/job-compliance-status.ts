/**
 * The one-line answer to "what does this job need from me?" (compliance spec
 * §33). Display only: it restricts nothing, it reads facts the job page
 * already has and names the next thing to do in plain words, with the rule
 * behind it for "Why?". Import-free, so it is tested directly.
 */
import { maxDownPaymentCents } from "./payment-plan.ts";

export type StatusTone = "action" | "waiting" | "good";

export type StatusItem = {
  label: string;
  tone: StatusTone;
  /** One plain sentence, shown under "Why?". */
  detail: string;
  /** The compliance rule behind it, when there is one (src/lib/compliance/rules.ts). */
  ruleId?: string;
};

export type JobStatusFacts = {
  closed: boolean;
  /** The current agreement, if any. */
  agreement: { signed: boolean; sent: boolean } | null;
  /** Home improvement contract cancellation, when the contract has one. */
  rightToCancel: {
    open: boolean;
    lastDayLabel: string;
    cancelledLabel: string;
    refundDueLabel: string;
    refundOverdue: boolean;
    refundsCompleted: boolean;
  } | null;
  changeOrdersAwaiting: number;
  /** The job's priced total, and what has been collected or credited ahead of the work. */
  totalCents: number;
  collectedCents: number;
  scheduled: boolean;
};

const money = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 });

/** At most three items, most urgent first. */
export function jobComplianceStatus(facts: JobStatusFacts): StatusItem[] {
  if (facts.closed) return [];
  const items: StatusItem[] = [];
  const cancel = facts.rightToCancel;

  if (cancel?.cancelledLabel && !cancel.refundsCompleted) {
    items.push({
      label: cancel.refundOverdue ? `Refund overdue (was due ${cancel.refundDueLabel})` : `Refund due by ${cancel.refundDueLabel}`,
      tone: "action",
      detail: `The customer cancelled on ${cancel.cancelledLabel}. Everything they paid goes back within 10 days of the cancellation notice.`,
      ruleId: "CA-HIC-CANCELLATION-PERIOD",
    });
    return items;
  }

  if (facts.agreement && !facts.agreement.signed) {
    items.push({
      label: facts.agreement.sent ? "Waiting for the customer's signature" : "Customer signature needed",
      tone: facts.agreement.sent ? "waiting" : "action",
      detail: "California requires a home improvement contract signed by you and the customer before the work starts.",
      ruleId: "CA-HIC-SIGN-BEFORE-WORK",
    });
  }

  if (cancel?.open && cancel.lastDayLabel) {
    items.push({
      label: `Customer can cancel until ${cancel.lastDayLabel}`,
      tone: "waiting",
      detail: "Payment requests and the start of work wait until the customer's right to cancel ends. You can schedule the work for after that day.",
      ruleId: "CA-HIC-CANCELLATION-PERIOD",
    });
  }

  if (facts.changeOrdersAwaiting > 0) {
    items.push({
      label: facts.changeOrdersAwaiting === 1 ? "Change order awaiting approval" : `${facts.changeOrdersAwaiting} change orders awaiting approval`,
      tone: "waiting",
      detail: "Extra work starts once the customer approves the change in writing.",
    });
  }

  // Money ahead of the work: the lawful deposit that is still available (B&P 7159.5).
  if (facts.agreement?.signed && !cancel?.open && facts.totalCents > 0) {
    const available = Math.max(0, maxDownPaymentCents(facts.totalCents) - Math.max(0, facts.collectedCents));
    if (available > 0) {
      items.push({
        label: `Deposit available: ${money(available)}`,
        tone: "good",
        detail: "Before the work, California allows a deposit of 10% of the price or $1,000, whichever is less. Later payments follow finished work.",
        ruleId: "CA-HIC-PREWORK-PAYMENT",
      });
    }
  }

  if (!items.length && facts.agreement?.signed) {
    items.push({ label: facts.scheduled ? "Ready for the work" : "Ready to schedule", tone: "good", detail: "Nothing is waiting on the customer." });
  }
  return items.slice(0, 3);
}
