# Compliance architecture

Status: in progress (PR 1 of the 2026-12-04 restructuring). This is a description of how the code works, not a legal opinion. Nothing here certifies that Volteira complies with any law.

## One engine, every caller

```
screen / assistant / ChatGPT (MCP) / workers
        │
        ▼
server action or library call (deliverInvoice, sendPaymentRequest, advanceJob, generateContract)
        │  checkCompliance(action, organizationId, facts)      src/lib/compliance/facts-server.ts
        ▼
evaluate(action, facts) → { outcome, allowed, decisions, primary }  src/lib/compliance/engine.ts
        │
        ▼
RULES (data + check)                                          src/lib/compliance/rules.ts
        │ reuse the tested rule modules
        ▼
ca-home-improvement.ts · payment-plan.ts · license-status.ts · messaging-rules.ts · mfa-policy.ts
        │
        ▼
database guards (last line, cannot be skipped by any caller)
private.job_pre_work_room · private.job_cancellation_hold · private.keep_financial_record · guard_consent_opt_out
```

- **Facts are loaded on the server.** `checkCompliance` reads the business's license itself, so no caller can skip that rule. Callers add only what they already hold, such as a cancellation hold they computed or an acknowledgement the person gave.
- **The assistant and ChatGPT reach the same functions** (`assistant-confirmed.ts` calls `deliverInvoice` and `generateContract`; the MCP dispatch calls the same tools). They get the engine's message and next step as their reply.
- **The database guards stay.** The engine gives a clear reason and next step; the guards stop a write that skipped the engine.

## Outcomes

From least to most restrictive. The engine returns the most restrictive one any rule produced.

| Outcome | Meaning | Action goes ahead? |
|---|---|---|
| ALLOW | Nothing applies | yes |
| ALLOW_WITH_INFORMATION | Goes ahead, with a reminder shown | yes |
| REQUIRE_INFORMATION | Needs an answer or acknowledgement first | no, until given |
| REQUIRE_SIGNATURE | Needs a signature first | no |
| REQUIRE_EVIDENCE | Needs evidence first (e.g. an emergency waiver photo) | no |
| REQUIRE_REVIEW | A person must look before it goes | no |
| BLOCK | Not allowed | no |

## Rules (as of this PR)

| Rule | Authority | Verification | Actions | Effect |
|---|---|---|---|---|
| CA-LICENSE-ACTIVE | B&P 7028, 7031 | verified text (CSLB 2026 Law Book); application for counsel | draft/send contract, start work, request payment, send invoice, take payment | Lapsed license: BLOCK new contracts, new work, pay links. Invoice for work finished on or before the expiry date: allowed with information. Otherwise REQUIRE_REVIEW. Received money is always recorded. Unchecked or missing details: reminder only. **No acknowledgement override.** |
| CA-HIC-PREWORK-PAYMENT | B&P 7159.5(a)(3), (a)(5) | verified (2026 CSLB Law Book) | request/take payment, send invoice | BLOCK above the downpayment plus earned progress payments |
| CA-HIC-CANCELLATION-PERIOD | Civ 1689.6, 1689.7, 1689.10; B&P 7159(e)(6) | pending | request/take payment, start work | BLOCK while the buyer may cancel or after cancellation. To be narrowed to what the verified law requires (PR 3). |
| CA-HIC-SIGN-BEFORE-WORK | B&P 7159(d) | verified; enforced as **policy** | start work | REQUIRE_INFORMATION, then ALLOW_WITH_INFORMATION once acknowledged; recorded in activity. Adam chose warn-and-record (2026-12-04) over a block. |
| US-TCPA-REVOCATION | 47 CFR 64.1200(a)(10) | verified (eCFR 2026-12-02) | send text | BLOCK after any opt-out, on this record or any record with the same number |
| PLATFORM-MFA | Volteira security policy | policy | billing change, request payment, send invoice | BLOCK until two-step sign-in is finished (enforced from 2026-12-10) |

Each rule records `jurisdiction`, `authority`, `sourceUrl`, `effectiveFrom`, `version`, `verification` (verified · pending · counsel · policy), `kind` (statute · policy), a plain explanation and the tests that cover it. CT-ENGINE-001 fails if a rule is missing any of these.

## Where enforcement happens now

| Action | Call site | Engine action |
|---|---|---|
| Send an invoice (screen, assistant, ChatGPT) | `src/lib/invoice-delivery.ts` `deliverInvoice` | send_invoice |
| Send a pay link (manual and automatic) | `src/lib/job-prepayment-pay.ts` `sendPaymentRequest` | request_payment |
| Draft a contract (screen, assistant) | `src/app/jobs/[jobId]/contract-actions.ts` `generateContract` | draft_contract |
| Start work | `src/app/jobs/[jobId]/workflow-actions.ts` `advanceJob` | start_work |
| Send a text (every sender) | `src/lib/twilio.ts` `sendSms` | send_text |

Not yet routed through the engine: the pre-work payment check in `invoiceSendCheck` and the payment plan, and the MFA gate. Each still enforces its rule directly, and the registry already describes it. They move over in PR 3 without changing what they do.

## Adding a rule

1. Put the logic in a pure module, or reuse one, and test it if it touches money, consent, signatures, security or tenant data (AGENTS.md).
2. Add a `Rule` to `RULES` with its authority and a verification status. Use `pending` until the text has been read from an official source, and `counsel` when it needs a lawyer's call.
3. Supply the fact from `facts-server.ts` (when every caller needs it) or from the caller.
4. Call `checkCompliance` at the call site and return `refusal` to the person.
