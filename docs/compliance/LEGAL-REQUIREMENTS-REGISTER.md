# Legal requirements register (index)

Updated 2026-12-04. One row per rule the app enforces or shows. Verified means the text was read from an official source and is held in `compliance/legal-text/`. The full requirement registers (599 requirements across 9 registers) live in `compliance/registry/*.json`; this index covers what the restructuring touched.

| Rule | Authority | Text | Enforced where | Test |
|---|---|---|---|---|
| CA-LICENSE-ACTIVE | B&P 7028, 7031 | Verified | Compliance engine: contracts, start work, pay links, invoices | CT-LICENSE-001, CT-ENGINE-001 |
| CA-HIC-PREWORK-PAYMENT | B&P 7159.5(a)(3), (a)(5) | Verified | `payment-plan.ts`, `private.job_pre_work_room` | CT-DEPOSIT-*, CT-STATUS-001 |
| CA-HIC-CANCELLATION-PERIOD | Civ 1689.6, 1689.7, 1689.10; B&P 7159(e)(6) | B&P verified, Civ unread | Engine and `private.job_cancellation_hold` | CT-HIC-006 |
| CA-HIC-SIGN-BEFORE-WORK | B&P 7159(d) | Verified; enforced as policy | Engine (warn and record) | CT-HIC-008, CT-ENGINE-001 |
| HIC notices and forms | B&P 7159, 7159.5 | Verified | `ca-home-improvement.ts`, contract PDF | CT-HIC-001…011 |
| Senior five-day | B&P 7150(b) | Verified | Contract drafting | CT-HIC-* |
| US-TCPA-REVOCATION | 47 CFR 64.1200(a)(10) | Verified | `sendSms` through the engine; per number | CT-SMS-002, CT-SMS-003 |
| PLATFORM-MFA | Volteira policy | n/a | `mfa-policy.ts` | CT-MFA-001 |
| Breach clocks | Civ 1798.82 | Unread; register values | `breach-clocks.ts` | CT-BREACH-001 |
| Retention and legal holds | Policy | n/a | `private.keep_financial_record`, `legal_holds` | Rolled-back SQL checks |
| Privacy deletion | CCPA [verify] | Unread | `privacy_erase_customer` | Rolled-back SQL checks |
