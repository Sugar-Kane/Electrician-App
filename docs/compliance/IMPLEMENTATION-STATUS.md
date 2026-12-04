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
| Records kept (§33) | Merged (#314) | `private.keep_financial_record` | PR 5 replaces the blanket rule with retention and legal holds |
| SMS opt-out (§§24–25) | Merged (#310) | `messaging-rules.ts`, `guard_consent_opt_out` | No hard consent requirement (owner decision: keep for counsel) |
| MFA (§31) | Merged (#310) | `mfa-policy.ts` | Enforced from 2026-12-10 |
| Classification, emergency, disaster, HIS, lien releases, translations | Not started | — | PRs 2–3, after the research session lands |
| Retention, breach workflow, tenant agreements | Not started | — | PR 5 |
| UX restructuring, onboarding, browser tests, final report | Not started | — | PR 6 |

## Verification of legal text

A separate research session (in the Volteira environment, which can reach leginfo, eCFR and CSLB) is extracting the Civil Code, B&P service-and-repair, federal (16 CFR 429, 47 CFR 64.1200, Reg Z) and privacy text verbatim into `compliance/legal-text/`. Until it lands, rules that rely on that text stay `verification: "pending"`.
