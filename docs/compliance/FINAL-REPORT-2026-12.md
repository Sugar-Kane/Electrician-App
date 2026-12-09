# Final implementation report: compliance restructuring (December 2026)

Prepared 2026-12-04 for the "Comprehensive Legal Compliance, Architecture and User Experience Restructuring" spec. Nothing here certifies that Volteira complies with any law. "Proposed" marks recommendations for counsel.

## 1. Executive summary
Volteira now makes its compliance decisions in one server-side engine, used by the web app, the assistant, ChatGPT (MCP) and the background workers alike.

**Built:**
- The license override is gone.
- An opt-out now holds on every customer record with that number.
- Records follow retention periods and legal holds instead of a blanket no-delete rule.
- Breach incidents are tracked with deadlines.
- Customers can have their data erased, and owners can export the business's data.
- Volteira's own agreements with contractors are drafted for counsel.
- The job page says in one line what a job needs next, and every customer link reaches the customer's other documents.

**Not done, and why:** the largest gap is the California Civil Code. leginfo blocked automated access, so the cancellation-period rule, emergency waiver, lien releases, business-day rules and breach deadlines are still unverified, or not built where they depend on that text.

## 2. Architecture before and after
- **Before:** rules sat in separate modules and call sites (invoice delivery, pay links, contract drafting, start work, texting), with database guards behind them.
- **After:** `src/lib/compliance/`, documented in [COMPLIANCE-ARCHITECTURE.md](COMPLIANCE-ARCHITECTURE.md):
  - outcomes from ALLOW to BLOCK;
  - a rule registry where each rule records its authority, source, verification status and tests;
  - `evaluate()`, which returns the strictest decision with the next step;
  - a server facts loader.
- **Unchanged:** the database guards stay as the last line.

## 3. Legal requirements addressed
See [LEGAL-REQUIREMENTS-REGISTER.md](LEGAL-REQUIREMENTS-REGISTER.md).

**Text read verbatim from official sources:**
- B&P 7027.1, 7028, 7031, 7111, 7150–7154, 7159, 7159.5, 7159.10, 7159.11, 7159.14;
- 16 CFR 429;
- 47 CFR 64.1200 (selected paragraphs);
- 12 CFR 1026.1(c) and 1026.2(a)(17);
- 15 U.S.C. 7001(c);
- 5 U.S.C. 6103.

**Not read:** any Civil Code or Penal Code section.

## 4. Features implemented
| Feature | PR |
|---|---|
| Compliance engine | #315 |
| Number-wide opt-out suppression, wrong-number handling, verified legal text extracts, the external audit prompt | #316 |
| Retention periods, legal holds, Settings → Records | #317 |
| Security incident tracking with breach clocks | #318 |
| Draft platform agreements, acceptance tracking | #319 |
| Privacy deletion requests, owner data export | #321 |
| Job status line, customer document cross-links, license number at onboarding | this PR |

## 5. Features modified
- **License:** no acknowledgement override. Invoices for work done while licensed still go.
- **License check:** the job completion date is now read from `job_technician_progress` (bug fixed in #317).
- **Record deletion:** allowed after the retention period, unless a hold applies.
- **START:** restores service texts on every record with the number, except records stopped as a wrong number.

## 6. Features removed
- The license "keep billing for 7 days" acknowledgement (button and action).

## 7. Database migrations
`20261204030000` · `040000` · `050000` · `050100` · `060000` · `070000`.

- Each was applied with `apply_migration`, renamed in the migration history to its file version and name, and verified with rolled-back checks on production.
- `050100` fixes a bug in `050000` that the rolled-back check found. A follow-up migration was used because the repo rule forbids editing a migration after it has run.

## 8. Security improvements
- **Legal holds:** no deletion of what they cover, even with the documented-deletion override.
- **Incidents:** platform-owner-only writes, append-only timeline.
- **Agreement acceptances:** server-stamped, can't be edited.
- **Data export:** owner only, behind two-step sign-in, filtered by business.
- **Erasure:** admin only, refused under a hold, and recorded.

## 9. Tenant isolation validation
- **Every new table** has row-level security, scoped by business membership or platform-admin role.
- **Rolled-back checks** confirmed that ordinary members see no incidents, and that owners see and act only on their own business.
- **Not testable:** cross-business attempts, because production has one business.

## 10. Automated test results
- `npm test`: see the PR for the final count. Every run in this series passed, ending at 1,580 or more with 0 failures.
- **Added:** CT-ENGINE-001, CT-SMS-003, CT-BREACH-001, CT-STATUS-001. **Updated:** CT-LICENSE-001 and CT-SMS-002.
- `tsc` clean. eslint clean on changed files. One error predates this work (section 11).

## 11. Remaining defects
- **Lint:** an existing error in `src/app/estimate/[token]/page.tsx`: `Date.now` called during render.
- **Stale e2e description:** `e2e/navigation.spec.ts` assumes a signed-out demo workspace. Signed-out visits now go to the login page.
- **Not viewed in a browser:** the new authenticated screens. There's no database here and the preview needs a login.

## 12. Remaining legal questions
See [COUNSEL-REVIEW-ITEMS.md](COUNSEL-REVIEW-ITEMS.md): 19 items, 10 of them blocked on the Civil Code and Penal Code.

## 13. Production deployment considerations
See [PRODUCTION-READINESS.md](PRODUCTION-READINESS.md):
- two-step sign-in is optional and recommended (the 2026-12-10 deadline was removed on 2026-12-09);
- counsel review before publishing agreements;
- reading the Civil Code;
- a click-through of the new screens.

## 14. Rollback procedures
Covered in PRODUCTION-READINESS.md: revert the squash commit for the PR, and restore the earlier `keep_financial_record` body. Privacy erasure is intentionally irreversible.

## 15. Electrician workflow improvements
See [USER-EXPERIENCE-REVIEW.md](USER-EXPERIENCE-REVIEW.md):
- one-line job status;
- no license override to manage;
- one-step privacy erasure;
- legal holds;
- license number at setup.

## 16. Customer workflow improvements
- Every link lists the customer's other documents for the job.
- A cancel link appears on every page while the customer can still cancel.

## 17. Before-and-after click counts
In USER-EXPERIENCE-REVIEW.md. They were counted from code paths, not measured live.

## 18. Remaining opportunities to reduce friction
- Automatic contract classification.
- A single combined customer page.
- Delivery evidence on signing.
- Automatic license lookup.
- Collecting the salesperson registration once.

## Decisions made without direct owner guidance
| Decision | Why | Type |
|---|---|---|
| Invoices on a lapsed license go only when the job finished on or before expiry; otherwise review | 7031(a) "licensed at all times during the performance"; the spec asked not to block lawful past work | Legal reading (proposed) |
| An opt-out holds across every customer record with the number | A person, not a record, revokes consent (64.1200(a)(10)) | Legal reading (proposed) |
| "Wrong number" blocks only its own record | The number's real owner may be a different customer | Product policy |
| Erasure anonymizes in place and keeps the phone of an opted-out customer | Deleting the customer row would erase the opt-out and let texts resume | Technical necessity |
| Retention periods of 10 and 7 years | The spec's proposed defaults | Product policy (for counsel) |
| Breach clocks shown as unverified | 1798.82 unread | Technical necessity |
| Incidents writable only by the platform owner | Seriousness and auditability | Product policy |
| Agreements stay as drafts; publishing needs a migration | Spec: never present unreviewed agreements as approved | Product policy |
| Customer link cross-links instead of a hub | Asked: Adam chose cross-links | Owner decision |
| Warn-and-record before work; no consent required before the first text | Asked: Adam's decisions | Owner decisions |
