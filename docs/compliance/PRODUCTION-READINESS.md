# Production readiness

Updated 2026-12-04. This is about readiness to run the software, not a statement of legal compliance.

## In production now
**Merged:** PRs #315–#321.

**Migrations, all applied and in the migration history under their file versions and names:**
- `20261204030000` wrong number
- `20261204040000` retention and holds
- `20261204050000` and `20261204050100` incidents
- `20261204060000` agreements
- `20261204070000` privacy requests

## Before relying on it
1. **Counsel review:** the items in [COUNSEL-REVIEW-ITEMS.md](COUNSEL-REVIEW-ITEMS.md). The cancellation hold, breach clocks and retention periods are proposals until then.
2. **Read the Civil Code** from leginfo in a browser and add it to `compliance/legal-text/ca-civil-code-2026.json`.
3. **Two-step sign-in** is enforced from 2026-12-10. Make sure every owner and admin has set it up before then.
4. **Click through the new screens on the preview** at phone size: Records and legal holds, Volteira agreements, the erase control, the incident console, and the customer document links.
5. **Publish agreements only after approval.** A migration flips the version to `published`; owners then see one acceptance prompt.

## Rollback
- **App changes:** revert the squash commit for the PR on main. Each PR is a single commit.
- **Migrations:** each one is additive (new tables and functions), apart from the replaced `private.keep_financial_record` and the widened opt-out constraint. To roll back:
  - restore the previous function body from `20261204020000_keep_financial_records.sql`;
  - drop the new tables (`legal_holds`, `record_retention_policies`, `security_incidents`, `security_incident_events`, `platform_agreements`, `tenant_agreement_acceptances`, `privacy_requests`). The incident, privacy and agreement tables are append-only records, so export them first.
- **Keep:** the data written by privacy erasure is intentionally irreversible.

## Known gaps
- Not testable with one business: cross-business attempts on the new tables. The policies require membership or platform-admin roles, and the tables use RLS like the rest.
- Pre-existing lint error in `src/app/estimate/[token]/page.tsx` (`Date.now` during render), not introduced here.
