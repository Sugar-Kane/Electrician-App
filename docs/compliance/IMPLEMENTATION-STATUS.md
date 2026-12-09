# Implementation status: compliance restructuring

Updated 2026-12-04. "Done" means the code is merged or in the open PR and its tests ran. It does not mean a lawyer has approved it. "Proposed approval" marks Claude's recommendation for counsel to confirm.

| Area (spec §) | Status | Where | Notes |
|---|---|---|---|
| Central engine (§5) | In PR 1 | `src/lib/compliance/` | Outcomes, rule registry, `evaluate`, server facts loader; CT-ENGINE-001 |
| License (§20) | In PR 1 | rules.ts CA-LICENSE-ACTIVE | 7-day acknowledgement override removed; the `license_acknowledged_*` columns are kept for history and no longer read |
| Sign before work (§13) | Kept as warn-and-record (owner decision) | CA-HIC-SIGN-BEFORE-WORK | Proposed approval: keep as policy pending counsel's view of B&P 7159(d) |
| HIC notices and cancellation (§§8–12) | Merged (#310, #314) | `ca-home-improvement.ts` | Verbatim B&P 7159/7159.5 text from the 2026 CSLB Law Book; Civil Code text pending research |
| Pre-work payment cap (§15) | Merged | `payment-plan.ts`, `private.job_pre_work_room` | Will move behind the engine in PR 3 |
| Cancellation-period payments and work (§14) | Blanket hold today | `private.job_cancellation_hold` | PR 3 narrows it to the verified rule |
| Records kept, retention, legal holds (§29) | In PR 5 | `private.keep_financial_record`, `legal_holds`, Settings → Records | Retention periods are proposed policy for counsel; no automatic purge. See PRIVACY-AND-RETENTION.md |
| SMS opt-out (§§24–25) | Merged (#310); number-level suppression and wrong numbers in PR 4 | `messaging-rules.ts`, `twilio.ts` `sendSms`, `guard_consent_opt_out` | No hard consent requirement (owner decision: keep for counsel). See MESSAGING-COMPLIANCE.md |
| MFA (§31) | Merged (#310) | `mfa-policy.ts` | Optional, recommended for owners and admins (deadline removed 2026-12-09) |
| Classification, emergency, disaster, HIS, lien releases, translations | Not started | — | PRs 2–3, after the research session lands |
| Breach incident workflow (§26) | In PR | `/admin/incidents`, `security_incidents`, `breach-clocks.ts` | Deadlines from the register; 1798.82 text not yet read, so marked unverified |
| Tenant agreements (§27) | In PR: drafts for counsel, acceptance tracking (nothing published) | `docs/legal/drafts/`, `platform_agreements`, Settings → Volteira agreements | Publishing a version needs counsel's approval and a migration |
| Privacy deletion requests, tenant export | In PR | `privacy_erase_customer`, customer page, `/api/account/export` | Files and photos are flagged for review, not deleted |
| UX restructuring, onboarding, browser tests, final report | Not started | — | PR 6 |

## Verification of legal text

The research session (2026-12-04) put verbatim text in `compliance/legal-text/`, with its findings in `FINDINGS-2026-12.md`:

- **Read:** B&P 7027.1, 7028, 7031, 7111, 7150–7154, 7159.10, 7159.11 and 7159.14 (CSLB 2026 Law Book); 16 CFR 429; 47 CFR 64.1200 (selected paragraphs); 12 CFR 1026.1(c) and 1026.2(a)(17); 15 U.S.C. 7001(c); 5 U.S.C. 6103.
- **Not read:** every California Civil Code and Penal Code section (Civ 1632, 1633.7–1633.8, 1689.5–1689.14, 1798.81.5, 1798.82, 8132–8138; Penal 632, 632.7). leginfo answered with a Cloudflare bot check. These need to be pasted in from a browser, and every rule that depends on them stays `pending`.
- **Things the text read so far settles:**
  - A senior is 65 or older (B&P 7150(b)).
  - Service and repair needs all four of: $750 or less, customer-initiated, nothing beyond the problem, and no payment until the work is completed (7159.10(a)). This makes a prepaid diagnostic fee incompatible with a service-and-repair contract.
  - No B&P or federal text read prohibits work or a lawful downpayment during the cancellation period. The Civil Code is still unread.

## Final PR (workflow and write-ups)
- Job status line (spec §33): `job-compliance-status.ts`, `job-status-line.tsx`; CT-STATUS-001.
- Customer document cross-links (spec §6, owner chose cross-links): `job-document-links.ts`, `customer-document-links.tsx` on the estimate, contract, pay and invoice pages.
- Optional license number at onboarding (spec §34).
- Write-ups: COUNSEL-REVIEW-ITEMS, LEGAL-REQUIREMENTS-REGISTER, CALIFORNIA-CONTRACTOR-COMPLIANCE, FEDERAL-COMPLIANCE, USER-EXPERIENCE-REVIEW, PRODUCTION-READINESS, FINAL-REPORT-2026-12; the attorney packet now has a response for each item.
