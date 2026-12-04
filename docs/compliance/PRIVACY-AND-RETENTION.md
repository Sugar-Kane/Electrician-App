# Records retention and legal holds

Updated 2026-12-04. This describes what the software does. The retention periods are Volteira's **proposed platform policy for counsel's review**. They are not statutory periods, and nothing here says what any law requires.

## What is kept, and for how long

The table `record_retention_policies` is readable by every signed-in user; only a migration can change it.

| Records | Kept for | Counted from |
|---|---|---|
| Signed contracts, and cancellation evidence on the contract | 10 years | the job's latest completion; if never completed, cancellation, signing or creation |
| Sent invoices, or invoices with money against them | 7 years | payment, else last sending, else creation |
| Payments and prepayments | 7 years | receipt |
| Refunds | 7 years | settlement, else creation |

The trigger `private.keep_financial_record` refuses to delete any of these before its period ends. Drafts are different: an unsigned contract, or a draft invoice with no money against it, can be deleted at any time. **Nothing is deleted automatically** when a period ends. The record simply becomes deletable by the normal paths. An automatic purge would need counsel to approve the periods first.

## Legal holds

- **Who and what:** an owner or admin places a hold on the whole business or on one job from Settings → Records and legal holds. A customer-level hold exists in the database but has no screen yet.
- **While a hold is open, nothing it covers can be deleted by anyone.** That includes jobs, customers, contracts, invoices, payments and refunds, plus everything that cascades from them: photos, messages and documents. The documented-deletion override (`volteira.allow_record_deletion`) does not get past a hold.
- **A hold is released, never deleted or edited.** The release records who did it, when, and an optional note (`private.guard_legal_hold`).
- **The admin removal tools go through the same triggers,** so they obey holds and retention too.

## Verified on production (2026-12-04)

These checks ran in transactions that were rolled back:

- A signed contract inside its period is refused.
- A payment back-dated past its period can be deleted.
- A job under a hold cannot be deleted.
- A contract under a job hold is refused, even with the override on.
- A hold cannot be changed or deleted, and can be released only once.
- An owner signed in through RLS can read and place holds for their own business and cannot delete them.

**Not testable:** placing a hold on another business, because production has only one business. The insert policy requires `private.is_org_admin` for the hold's business.

## Privacy deletion requests

An owner or admin opens the customer page and uses **Customer asked to delete their information**, typing ERASE to confirm. The database function `public.privacy_erase_customer` does the work in one transaction and records the request in `privacy_requests`, including what was removed, what was kept and why.

**Removed:**
- text conversations and messages;
- inbound conversations;
- AI call records and transcripts;
- notes and email;
- access and safety notes;
- the free-text parts of booking requests;
- the phone number.

**Kept:**
- **The name and service address,** only when a contract, invoice or payment that must be kept refers to them. Otherwise they are replaced with "Erased customer".
- **The phone number,** only when the customer opted out of texts, so the opt-out keeps being honored.
- **Consent and opt-out evidence, deposit and payment records.**

**How it is done:**
- **Anonymized in place, never deleted.** Deleting the customer row would cascade away the opt-out record.
- **Refused while a legal hold covers the customer.**
- **Attached files and photos are counted** and the person is told to review them. They are not deleted automatically.

Verified on production in a transaction that was rolled back (2026-12-04): a customer with kept invoices, a customer with no jobs, and a refusal under a legal hold.

## Tenant data export

Settings → Records and legal holds → **Download export** (`/api/account/export`), for owners only. Two-step sign-in is required where the MFA policy requires it.
- **Contents:** one JSON file with customers, properties, jobs, line items, contracts, invoices, payments, refunds, prepayments, texting consent and booking requests.
- **How it reads:** through the owner's session, so RLS applies, and every table is also filtered by the business.
- **Limits:** each table is capped at 50,000 rows. Any table that hits the cap is listed as truncated.

## Not built yet
- Retention periods for messages, photos, leads, call recordings and security logs.
- Retention for consent and opt-out evidence. Today it is kept with the customer.
