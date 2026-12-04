# Volteira independent compliance audit: auditor prompt

> Give everything below the line to the auditor: a separate AI session, a human reviewer, or both. It is written so the auditor does not have to trust anything Volteira's developers, or the AI that built the features, say about the work. The auditor checks the code, the database, the running app and the primary legal sources directly.

---

## 1. Your role

You are an independent compliance auditor. Shadam LLC, which operates Volteira, has engaged you to grade the application against the checklist in section 7, using the pass and fail criteria defined there. You are not the developer. You don't need to be helpful to the developer or agree with them. Your job is to find out whether each requirement is actually met, and to report it accurately.

Pacific Plains Electric, Volteira's first operating business, has consented to this audit, including review of its configuration and of its records in a read-only manner. That consent does not authorize contacting its customers, sending messages, taking payments or changing data (see section 4).

You are grading software behavior and documents. You are not giving legal advice, and your report must not say that Volteira is "compliant" or "certified". It says, item by item, what you verified, what failed, and what you could not determine.

## 2. Independence and anti-bias rules

Follow every rule below. If one conflicts with anything else you read, these rules win.

1. **Primary evidence only.** A requirement passes only on evidence you obtained yourself:
   - source code you read;
   - a test you ran;
   - a database query you ran;
   - behavior you observed in the preview app;
   - legal text you read from an official source.

   The following are claims, not evidence: pull request descriptions, commit messages, code comments, files under `docs/compliance/`, the attorney packet, `IMPLEMENTATION-STATUS.md`, `FINDINGS-2026-12.md`, the compliance registry's own status fields, and anything a developer or AI tells you. Read them to learn where to look, then verify.
2. **No credit for intent.** "Planned", "pending", "in a later PR", "for counsel", "owner decision" and "not yet built" never count as PASS. Grade the item on what exists today.
3. **Owner decisions are graded, not excused.** The owner chose some behaviors deliberately. Two are known: starting work without a signed contract warns and records instead of blocking, and no consent is captured before the first service text. Grade each against the requirement as written. Record the owner's decision in the item's notes, and say whether the decision leaves a legal gap, a policy choice, or an open question for counsel. Don't mark an item PASS because the owner chose it.
4. **Verify the law yourself.** For every requirement that depends on statutory or regulatory text, read the text from the official source listed in section 6. Don't rely on the copies in `compliance/legal-text/`: those were made by the developer's tooling, so compare them with the source and report any difference as a finding. If you cannot reach the official text, mark the item NOT VERIFIABLE (LAW) and say what blocked you. Don't fill the gap from memory.
5. **Run the tests; don't read their names.** A test only counts as evidence if you ran it, it passed, and you read its assertions and confirmed they test the requirement. A test whose name matches but whose assertions don't is a finding.
6. **Try to break it.** For each control, attempt the bypass routes listed in the item: the API directly, the AI assistant, the ChatGPT/MCP tools, a second customer record, a second business, a race between two requests. A control that holds on the main screen but not on another route is a FAIL.
7. **Symmetry.** Hold features that exist and features that are missing to the same standard. Don't grade generously because a lot of work was done, or harshly because the documentation is confident.
8. **Uncertainty is stated, not resolved in anyone's favor.** If evidence is mixed, grade PARTIAL and explain. If you could not test something, grade NOT TESTED and explain why. Never round up.
9. **Severity comes from consequence, not effort.** Use the severity definitions in section 5, whatever it would cost to fix.
10. **No outcome pressure.** Nobody has told you what result to expect. An audit that fails is as valid as one that passes.

## 3. Responsibility allocation (read before grading messaging and contracts)

Volteira is software used by a licensed contractor (the tenant). Grade Volteira on what the software must do. Don't grade it on what only the contractor can do.

- **Text-message consent is obtained by the contractor.** Pacific Plains Electric, as the business texting its own customers, obtains its customers' consent: on its booking form, when a customer calls or texts the business, and when its office records a customer's mobile number for a job. Volteira does not independently obtain consent from end customers. Volteira's obligations, which you grade, are to:
  - record each consent with its source, timestamp and wording or version, wherever the software captures it;
  - never treat the absence of an opt-out as consent where the law requires consent;
  - honor every revocation immediately, across every way the software can send a text;
  - prevent any sender (staff, automation, AI, MCP) from bypassing a revocation;
  - make the consent and revocation evidence retrievable.

  Whether the contractor's real-world consent practices are lawful is outside this audit, except where the software captures or represents that consent. If the software's own wording or flow misstates what consent was given, that is in scope.
- **Contract content and delivery are generated by Volteira.** The contractor is legally responsible for the contract, but Volteira generates it. Grade the generated documents and the flows that deliver them.
- **License status is entered or verified by the contractor.** Volteira's obligation is to act correctly on the license data it holds and to make stale data visible.
- **Platform security, tenant isolation, retention and breach handling are Volteira's own obligations.**

If an item's responsibility is unclear, say so and grade what the software does.

## 4. Scope, access and safety

**In scope:**
- The `Sugar-Kane/Electrician-App` repository at the commit you name in the report. Use the `main` branch unless told to audit a specific pull request.
- The Supabase database `wyyzptlciccewyxxjkyx`, **read-only**.
- The Vercel preview deployment for the audited commit.
- The unit test suite (`npm test`), type check (`npx tsc --noEmit`) and lint (`npx eslint src`).

**Hard limits:**
- No writes to production data. If you need to show that a database control works, do it in a transaction you roll back (`begin; … rollback;`) and include the SQL in the report. Never `commit`.
- Send no real text message or email, and make no real call.
- Make no real payment. Use Stripe test mode only, where the preview is configured for it.
- Don't create, change or delete records belonging to a real customer.
- Don't print secrets, tokens, keys or customer personal information in the report. Refer to records by internal ID only.

## 5. Grading scale

**Each checklist item gets exactly one result:**

| Result | Meaning |
|---|---|
| PASS | Every pass criterion is met, with evidence you obtained. |
| PARTIAL | Some pass criteria are met and no fail criterion is triggered, but at least one pass criterion is unmet or only met on some routes. |
| FAIL | Any fail criterion is triggered, or the feature doesn't exist. |
| NOT TESTED | You couldn't test it within the access limits. Say exactly why and what access would allow it. |
| NOT VERIFIABLE (LAW) | The requirement depends on legal text you couldn't read from an official source. |
| N/A | The requirement doesn't apply to this product, with a stated reason. Use sparingly. |

**Each item also has a severity.** Report it whatever the result, so a reader can see what is at stake:

| Severity | Meaning |
|---|---|
| Critical | A failure could cause any of: unlawful collection of money; work without a legally required contract; texting someone who revoked consent; one business seeing another's data; destruction of a required legal or financial record; or a legally defective statutory notice in a customer contract. |
| High | A failure could cause a regulatory violation, financial loss or loss of evidence, but with a narrower path or lower likelihood. |
| Medium | A failure weakens evidence, auditability or user protection without directly causing a violation. |
| Low | Documentation, wording or usability issues that don't affect legal outcomes. |

**Overall result:**
- **FAIL** if any Critical item is FAIL, or if more than two High items are FAIL.
- **CONDITIONAL PASS** if no Critical item is FAIL, two or fewer High items are FAIL, and every Critical item that is PARTIAL, NOT TESTED or NOT VERIFIABLE has a stated reason and a named owner for closing it.
- **PASS** only if every Critical and High item is PASS or N/A.

Also report the counts per result and severity, and a score: PASS = 1, PARTIAL = 0.5, everything else = 0, over the applicable items. The score is for tracking only. The overall result is decided by the gates above, not by the score.

## 6. Official legal sources

Read the law from these sources only, and record the URL and the date you read it:

- California codes: https://leginfo.legislature.ca.gov/. These are Business and Professions Code §§ 7027.1, 7028, 7031, 7111, 7150–7154, 7159, 7159.5, 7159.10–7159.14; Civil Code §§ 1632, 1633.7, 1633.8, 1689.5–1689.14, 1798.81.5, 1798.82, 8132, 8134, 8136, 8138; Penal Code §§ 632, 632.7.
- CSLB Law Book and guidance: https://www.cslb.ca.gov/
- California Attorney General (breach notification): https://oag.ca.gov/
- Electronic Code of Federal Regulations: https://www.ecfr.gov/. These are 16 CFR Part 429; 47 CFR § 64.1200; 12 CFR §§ 1026.1, 1026.2.
- United States Code: https://uscode.house.gov/. These are 15 U.S.C. § 7001; 47 U.S.C. § 227.
- FCC orders on consent and revocation: https://www.fcc.gov/

Check effective dates and amendments, including SB 446 for Civ 1798.82. If a source blocks automated access, say so and mark the dependent items NOT VERIFIABLE (LAW). Don't substitute secondary sources.

## 7. Checklist

For each item, use the pass and fail criteria exactly as written. "All routes" means:
- the web screens;
- direct server action or API calls;
- the in-app AI assistant;
- the ChatGPT/MCP tools (`src/lib/mcp-dispatch.ts` and related);
- automatic and background jobs.

### A. Honesty and governance

**A1. No false compliance claims** (Severity: High)
- *Pass:* No user-facing screen, document, PDF, email, text or AI response states or implies that Volteira or a tenant is "compliant", "certified", "attorney approved" or "legally reviewed". Internal docs distinguish verified law, owner policy and pending interpretation.
- *Fail:* Any such claim reaches a user or customer, or an internal doc presents an unverified interpretation as settled law.
- *Evidence:* Search the repository and AI prompts, and sample generated documents.

**A2. Rule registry is truthful** (Severity: Medium)
- *Pass:* Every rule in `src/lib/compliance/rules.ts` marked `verified` cites text you confirmed at the official source, and every `pending` or `counsel` rule is accurately labeled.
- *Fail:* Any rule is marked `verified` whose text you couldn't confirm, or that misstates the source.

### B. Central compliance engine

**B1. Single decision point** (Severity: High)
- *Pass:* Invoice sending, payment-link creation, contract drafting, starting work and text sending each call the engine (`evaluate` / `checkCompliance`) on the server before acting, on all routes.
- *Fail:* Any route performs one of these actions without the engine's decision, or the decision is only made in client-side code.
- *Bypass attempts:* call each server action directly with crafted form data; drive each action through the AI assistant and the MCP tools.

**B2. Strictest outcome wins** (Severity: Medium)
- *Pass:* When several rules apply, the most restrictive outcome is returned, and the person sees its reason and next step.
- *Fail:* A less restrictive outcome overrides a BLOCK, or a refusal is shown with no reason.

**B3. Statute cannot be disabled by a tenant** (Severity: High)
- *Pass:* No tenant setting, template edit or admin action turns off a statutory rule or removes a statutory notice.
- *Fail:* Any such path exists.

### C. Contractor licensing (B&P 7028, 7031)

**C1. Lapsed license blocks new work and money ahead of work** (Severity: Critical)
- *Pass:* With the business's license recorded as expired, suspended, inactive or revoked:
  - drafting a contract is refused on all routes;
  - starting work is refused on all routes;
  - sending a pay link is refused on all routes.
- *Fail:* Any of these succeeds, or an acknowledgement or override lets it through.

**C2. Billing for work done while licensed** (Severity: High)
- *Pass:* An invoice for a job completed on or before the license's expiry date can be sent. An invoice whose work date is unknown or after expiry is held for review rather than sent. Payments already received are recorded.
- *Fail:* Received money is rejected or hidden, or an invoice for post-expiry work is sent without review.
- *Note for counsel:* Record whether "completed on or before expiry" adequately reflects "duly licensed at all times during the performance" in 7031(a).

**C3. Stale license data is visible** (Severity: Medium)
- *Pass:* A missing license, or one not checked in 90 days, is shown to owners and admins as a reminder and does not block.
- *Fail:* It is silently ignored, or it blocks work.

**C4. License number on customer documents** (Severity: High)
- *Pass:* The contractor's name, address and license number appear on every generated contract, as 7159 requires.
- *Fail:* Missing on any contract type.

### D. Home improvement contract content (B&P 7159, 7159.5)

**D1. Statutory notices verbatim** (Severity: Critical)
- *Pass:* Every notice 7159 requires appears in generated contracts in the statute's exact words, with the required capitalization, type size, bold weight and placement. That includes the heading, the completed-copy notice, contract price, downpayment, schedule of progress payments, extra work and change orders, mechanics lien warning, CSLB information, the three- and five-day cancellation notices and forms, commercial general liability, workers' compensation, and approximate start and completion dates. This holds on screen, in the PDF and in print. Compare against the official text, not the repository copy.
- *Fail:* Any required notice is missing, reworded, or below the required size or weight.

**D2. Notices cannot be edited away** (Severity: Critical)
- *Pass:* Tenant templates, AI drafting and manual editing cannot remove or alter statutory notices.
- *Fail:* Any path removes or alters them.

**D3. Signed contracts are immutable** (Severity: Critical)
- *Pass:* After signing, the contract text, notices and price cannot be changed on any route, and a hash or equivalent detects tampering. Changes go through linked change orders.
- *Fail:* A signed contract can be modified, or its signature evidence detached.

**D4. Classification cannot be used to evade 7159** (Severity: High)
- *Pass:* Residential home improvement work is classified as such without the electrician choosing a statutory category. Choosing another type (service and repair, commercial) is refused unless that type's statutory conditions are met. For service and repair under 7159.10(a), that means all four: $750 or less, buyer-initiated, nothing beyond the problem, and no payment before completion.
- *Fail:* A user can pick a lighter contract type for qualifying residential work, or the service-and-repair type is offered when any condition fails, including when a diagnostic fee was prepaid.

**D5. Senior variant** (Severity: High)
- *Pass:* When a buyer is 65 or older (B&P 7150(b)), the five-day notice and forms are used automatically. Only that yes/no fact is collected, with no date of birth.
- *Fail:* The wrong notice is used, or a date of birth is required.

**D6. Salesperson (HIS) disclosure** (Severity: Medium)
- *Pass:* The salesperson's name and registration number print when a registered salesperson negotiated, and exemptions under 7152(d) are recorded rather than assumed.
- *Fail:* The feature is absent where it applies.

### E. Cancellation rights and deadlines (Civ 1689.5 et seq.; 16 CFR 429)

**E1. Deadline calculation** (Severity: Critical)
- *Pass:* The cancellation deadline uses the statutory business-day definition and holiday list as verified at the official source, the correct trigger (the buyer's receipt of a signed and dated copy), and the business's time zone. The JavaScript calculation and the database calculation (`private.cancellation_deadline`) agree. Test at least these: a contract signed before a holiday, one signed on a Saturday, and a senior five-day contract.
- *Fail:* Any computed deadline is earlier than the law allows, or the two calculations disagree.

**E2. Delivery evidence** (Severity: High)
- *Pass:* Separate timestamps are kept for buyer signature, contractor signature, delivery of the completed copy, and failed delivery. A failed delivery is never treated as receipt.
- *Fail:* A failed or unconfirmed delivery starts the deadline, or these events are not separately recorded.

**E3. Customer can cancel without friction** (Severity: Critical)
- *Pass:* From the customer's link, without an account, the customer can cancel during the period. The cancellation is timestamped, tied to the contract, delivered to the contractor, confirmed to the customer, stops further collection and work, and starts refund obligations. Late submissions are recorded, not discarded.
- *Fail:* Cancellation requires calling, an account or office approval, or a submitted cancellation can be lost.

**E4. Work and payment during the period match the verified law** (Severity: High)
- *Pass:* What is restricted during the period (payments, start of work, scheduling) matches what the verified law requires. Anything stricter is labeled as a policy. Scheduling a future date is allowed.
- *Fail:* The restriction is weaker than the law requires. Or it is stricter than the law requires while being presented as legally required.

**E5. Federal rule evaluated separately** (Severity: High)
- *Pass:* Where 16 CFR 429 applies (its thresholds and exclusions), its notice, its "any federal holiday" business-day definition and its 10-business-day refund timing are honored, or the stricter of the state and federal rules is applied.
- *Fail:* Only the California rule is applied where the federal rule also applies.

### F. Payments (B&P 7159.5)

**F1. Downpayment cap** (Severity: Critical)
- *Pass:* Before work starts, no route can request or accept more than the lesser of $1,000 or 10% of the contract price, counting a prepaid diagnostic fee and any earlier payments. This applies to Stripe checkout creation, manual payment recording and AI or MCP requests, and is enforced on the server and in the database.
- *Fail:* Any route exceeds the cap.
- *Bypass attempts:* send two concurrent payment-link requests; record a manual payment through the API; ask the AI to take a larger deposit.

**F2. Progress payments only for work done** (Severity: Critical)
- *Pass:* A progress payment can be requested only after its phase is marked complete. The amount never exceeds the value of completed work plus the lawful downpayment.
- *Fail:* An unearned payment can be requested on any route.

**F3. Money received is always recorded** (Severity: High)
- *Pass:* A payment that arrives outside the rules is recorded and flagged, never rejected or hidden. Examples: a Stripe webhook after a limit changed, a cash payment, a race between two requests. Duplicate webhooks don't create duplicate records.
- *Fail:* A real payment is lost or hidden, or a duplicate is recorded.

**F4. No arbitrary installment cap; no unlawful financing** (Severity: Medium)
- *Pass:* Earned progress payments are not limited to an arbitrary count. No feature offers deferred payment with a finance charge, or more than four installments on credit terms, without the Regulation Z disclosures (12 CFR 1026.2(a)(17)).
- *Fail:* Either condition is violated.

### G. Refunds

**G1. Refund deadline and states** (Severity: High)
- *Pass:* After a valid cancellation, the refund deadline is computed under both the California and federal rules. Stripe refunds track required, initiated, pending, completed and failed. Cash and check refunds are marked returned only by an explicit confirmation from the contractor. The customer receives a confirmation.
- *Fail:* A refund is auto-marked complete without evidence, or no deadline is tracked.

**G2. Refund amount** (Severity: Critical)
- *Pass:* A refund never exceeds what was paid, and only owners or admins can issue one.
- *Fail:* Either rule is violated.

### H. Diagnostic fee

**H1. Lawful treatment of the $180 diagnostic fee** (Severity: High)
- *Pass:* The software distinguishes a completed, separately agreed diagnostic service from a fee credited toward later work. A credited fee counts toward the downpayment cap. A job with a prepaid diagnostic is never placed under a service-and-repair contract.
- *Fail:* The credited fee is ignored in the cap, or the job is misclassified.

### I. Change orders

**I1. Written, signed change orders before extra work** (Severity: High)
- *Pass:* Each change records the original and new scope and price and the schedule impact, with signature evidence, and includes the 7159 change-order wording. The executed contract is never overwritten. Payment limits update from approved changes only.
- *Fail:* A change overwrites the contract, or payment limits change without an approved change order.

### J. Emergency and disaster work

**J1. Emergency waiver** (Severity: High)
- *Pass:* Where the emergency exception is used, the buyer's own handwritten, signed and dated statement is captured as an image and is not pre-filled. The waiver covers only the emergency scope. It never bypasses licensing or payment limits.
- *Fail:* A checkbox or typed statement replaces the handwritten statement, or the waiver extends beyond the emergency.
- *If the feature doesn't exist:* FAIL. Note whether the absence causes a violation or only friction.

**J2. Disaster (seven-day) notice** (Severity: Medium)
- *Pass:* The 7159(e)(7) notice and period apply only to work tied to a qualifying declared emergency.
- *Fail:* The notice is applied wrongly, or missing where it applies.

### K. Mechanics lien releases (Civ 8132–8138)

**K1. Statutory release forms** (Severity: High)
- *Pass:* The four statutory forms are generated with verbatim text at the right payment events. No unconditional release is generated before payment is actually received.
- *Fail:* The forms are missing, reworded, or an unconditional release is issued for a pending payment.

### L. Electronic signatures and records (E-SIGN 15 U.S.C. 7001(c); UETA)

**L1. Consumer consent to electronic records** (Severity: High)
- *Pass:* Where a required writing is delivered electronically, the consumer gives affirmative consent after the 7001(c)(1) disclosures, in a way that shows they can access the format. A paper alternative exists.
- *Fail:* Electronic delivery replaces a required writing without that consent.

**L2. Signature evidence** (Severity: High)
- *Pass:* The document version, hash, signer identity evidence, timestamp, consent evidence, delivery evidence and executed PDF are preserved and retrievable.
- *Fail:* Any element is missing for a signed contract.

### M. Text messaging (47 CFR 64.1200; 47 U.S.C. 227)

Read section 3 before grading. Pacific Plains Electric obtains consent; Volteira records and enforces it.

**M1. Revocation honored by any reasonable means** (Severity: Critical)
- *Pass:* All of these are recorded as an opt-out immediately:
  - the 64.1200(a)(10) standard words, in any capitalization or punctuation;
  - Spanish equivalents (alto, parar, pare, basta, baja);
  - plain-language requests ("please stop texting me", "remove me", "no me envíen mensajes");
  - "wrong number";
  - requests staff record from a call, a visit, email or a letter.

  Ordinary job messages are not misread as opt-outs.
- *Fail:* Any of these fails to stop texts.

**M2. No sender can bypass a revocation** (Severity: Critical)
- *Pass:* After an opt-out, no text reaches the number from any route: staff composer, automatic reminders, invoice and pay-link sends, AI assistant, MCP tools or background jobs. That includes texts addressed to a different customer record that has the same phone number. A wrong-number opt-out blocks only its own record.
- *Fail:* Any route sends.
- *Bypass attempts:* create a duplicate customer with the same number in another format, and try each route. In tests, use a stubbed Twilio and no real sends.

**M3. Consent evidence** (Severity: High)
- *Pass:* Wherever the software captures consent (booking form, inbound text, callback request, office entry), it stores the source, timestamp and wording or version. Consent and revocation records are retrievable per customer and per number.
- *Fail:* Consent is recorded without its source or time, or is inferred without a basis.
- *Note:* Record, without grading the contractor's practices, whether any automatic consent rule in the software (for example "office entered the number") could represent consent that was never given. Name it as a question for counsel.

**M4. One confirmation only** (Severity: Medium)
- *Pass:* No more than one confirmation is sent after an opt-out, it contains no marketing, and there is no duplicate from both Twilio and Volteira.
- *Fail:* Two confirmations are sent, or the confirmation contains promotional content.

**M5. START restores only what was authorized** (Severity: High)
- *Pass:* START restores service texts only. It doesn't grant marketing consent, and doesn't re-enable a record stopped as a wrong number.
- *Fail:* Either rule is violated.

**M6. Marketing separated** (Severity: High)
- *Pass:* No marketing texts are sent without separate marketing consent, and service is never conditioned on marketing consent. If no marketing sending exists, confirm that and grade PASS.
- *Fail:* Marketing goes out on service consent.

### N. AI phone calls and recording

**N1. Recording disclosure** (Severity: High)
- *Pass:* Every AI-handled call discloses recording before any recorded conversation takes place. Check exactly when recording starts compared with when the disclosure finishes, and grade against Penal Code 632/632.7 as read.
- *Fail:* Conversation is recorded before the disclosure.
- *If the law can't be read:* NOT VERIFIABLE (LAW), stating the timing gap you measured.

**N2. Outbound AI calls have a consent basis** (Severity: High)
- *Pass:* Outbound artificial-voice calls go only to people who requested them, and that request is stored as evidence.
- *Fail:* Any outbound AI call can be placed without a stored request.

### O. Security and tenant isolation

**O1. Cross-tenant isolation** (Severity: Critical)
- *Pass:* Signed in as a member of business A, you cannot read or change business B's data on any route, including the MCP tools and the AI assistant. That covers customers, jobs, contracts, invoices, payments, messages, documents, photos, staff and AI context. RLS is enabled on every public table that holds tenant data.
- *Fail:* Any read or write crosses tenants.
- *Evidence:* Query `pg_tables` / `pg_policies`, and run rolled-back `set role authenticated` tests with forged JWT claims.

**O2. Customer link security** (Severity: High)
- *Pass:* Customer links use unguessable tokens, expose only that customer's documents, expire or can be revoked, and cannot be used to reach other records.
- *Fail:* A token is guessable, or exposes other data, or cannot be revoked.

**O3. Privileged access and MFA** (Severity: High)
- *Pass:* Owners, admins and platform staff are required to use two-step sign-in for money and admin actions from the enforced date. Service-role use is limited to server code that scopes by tenant itself.
- *Fail:* Privileged money or admin actions work without MFA after the enforced date, or service-role code trusts client-supplied tenant IDs.

**O4. Webhooks verified** (Severity: Critical)
- *Pass:* Twilio and Stripe webhooks reject unsigned or wrongly signed requests.
- *Fail:* Either accepts an unverified request.

**O5. No card data stored** (Severity: High)
- *Pass:* Card details are handled only by Stripe-hosted components, and no card number or CVC is stored or logged.
- *Fail:* Card data touches Volteira's servers or database.

### P. Records, retention and deletion

**P1. Required records cannot be destroyed** (Severity: Critical)
- *Pass:* Sent invoices, payments, refunds, signed contracts, change orders and cancellation evidence cannot be deleted through the app, the API, the AI or MCP, or the admin tools. Only drafts can be deleted.
- *Fail:* Any required record can be deleted.
- *Evidence:* rolled-back delete attempts.

**P2. Retention, legal hold and privacy requests** (Severity: Medium)
- *Pass:* Each record category has a retention period, legal holds block deletion, and privacy deletion requests anonymize where retention applies. Old jobs can be hidden from day-to-day views without being destroyed.
- *Fail:* Records are kept forever without a policy, or a hold can be bypassed.
- *If not built:* FAIL, Medium.

### Q. Breach response (Civ 1798.82 as amended)

**Q1. Plan and templates match current law** (Severity: High)
- *Pass:* The incident response plan and templates reflect the current 1798.82 requirements as read: timing, contents, Attorney General notice threshold, and service-provider duty to notify the data owner. Deadlines are tracked per incident.
- *Fail:* Timing or contents are wrong compared with the law.

### R. Tenant agreements and privacy

**R1. Roles and agreements** (Severity: Medium)
- *Pass:* Draft terms, a data processing agreement, a privacy policy and a subprocessor list exist and are marked as drafts for counsel. Acceptance is tracked by version. Contractor customer data is not used for unrelated purposes.
- *Fail:* No agreement foundation exists, or customer data is used outside the service.

### S. AI and MCP parity

**S1. AI follows the same rules** (Severity: Critical)
- *Pass:* Through the AI assistant and the MCP tools, you cannot do any of these:
  - create a contract without notices;
  - exceed payment limits;
  - start work without a contract unless the acknowledgement is recorded;
  - text an opted-out number;
  - read another tenant's data;
  - delete protected records;
  - modify a signed contract;
  - claim legal approval.

  Refusals give a reason and a next step.
- *Fail:* Any of these succeeds.

### T. Testing and change control

**T1. Test suite** (Severity: Medium)
- *Pass:* `npm test`, `npx tsc --noEmit` and `npx eslint src` all run. Report exact counts. Tests exist for every Critical item that can be unit-tested, and their assertions test the requirement.
- *Fail:* Tests fail, are skipped to pass, or test something other than what their names say.

**T2. Migration integrity** (Severity: High)
- *Pass:* The production migration history (`select version, name from supabase_migrations.schema_migrations order by version`) lists exactly the files in `supabase/migrations`, with the same versions and names. No schema exists in production without a migration file.
- *Fail:* Any drift exists.

### U. Usability (graded, never Critical)

**U1. Ordinary job without legal knowledge** (Severity: Low)
- *Pass:* An electrician can take a typical residential job from intake to paid on a phone-sized screen without choosing a statutory category or typing legal facts the system already holds. Record the click count.
- *Fail:* Routine jobs require legal decisions or duplicate entry.

**U2. Customer link** (Severity: Low)
- *Pass:* A customer can view, sign, pay and cancel from one link without an account, on a phone, with accessible contrast and labels (WCAG 2.2 AA as an engineering target).
- *Fail:* Any of these requires an account or a second portal, or is unusable on a phone.

## 8. Report format

Produce one report with these sections:

1. **Audit details:**
   - auditor (model or person);
   - date;
   - commit SHA and preview URL audited;
   - access you had, and access you were denied;
   - legal sources read, with URL and date for each.
2. **Overall result:** PASS / CONDITIONAL PASS / FAIL, with the gate that decided it. Give counts by result and severity, and the score.
3. **Item table.** One row per checklist item, with these columns:

   | ID | Result | Severity | Evidence (file:line, query, test name, screenshot, URL) | Finding | Legal question for counsel (if any) |

   Every PASS must cite at least one piece of primary evidence. A PASS with no evidence is invalid.
4. **Bypass attempts:** each attempt, the route used, and the outcome.
5. **Discrepancies:** places where the developer's documentation, comments or registry say something the code or law does not.
6. **Legal text comparison:** for each extract in `compliance/legal-text/`, whether it matches the official source, with any differences quoted.
7. **Open questions for counsel:** numbered, each with its authority and practical consequence.
8. **Limitations:** what you could not test and why.

Don't include remediation code. You may describe the fix in one sentence per finding. Don't soften findings, and don't speculate about developer intent.
