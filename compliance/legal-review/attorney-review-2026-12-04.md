# Volteira: California attorney review packet

Prepared 2026-12-04 for review by California counsel (Adam). Everything below is something Volteira currently does, or prints to customers, on a legal basis that hasn't been confirmed by counsel. For each item, please mark it **Approve**, **Change** (with the replacement wording or rule) or **Remove**.

The app is Volteira, a multi-tenant field-service app for California electrical contractors. Its first tenant is Pacific Plains Electric. Each item cites the code that implements it, so changes go straight to the right place.

**Where the text came from.** Statutory text was extracted from the official *California Contractors License Law & Reference Book, 2026 Edition* (CSLB): https://www.cslb.ca.gov/Resources/GuidesAndPublications/2026/2026_CSLB_Law_Book.pdf, retrieved 2026-11-26. The extraction, with page numbers, is in `compliance/legal-text/ca-home-improvement-2026.json`. A test checks every reproduced passage against that file word for word. Civil Code §§ 1689.6, 1689.7 and 1689.10 aren't printed in the Law Book, and leginfo was blocked from our build environment, so **no Civil Code text has been read from an official source**. Every rule below that rests on the Civil Code is our understanding only.

---

## Part A: Home improvement contracts (B&P 7159, 7159.5; Civ. 1689.5 et seq.)

Code: `src/lib/ca-home-improvement.ts`. It is rendered on screen by `src/components/contract-paper.tsx` and in the PDF by `src/lib/pdf/contract-document.tsx`.

### A1. Which jobs get a home improvement contract
- Residential customers default to a **home improvement** contract (Adam's business decision, 2026-11-26).
- The office can choose instead **Service and repair**, **Commercial** or **New construction**. Those types carry none of the notices below.
- Our UI text for Service and repair says: *"Choose only when counsel has confirmed it is outside the home improvement rules."* The 7159.10–7159.14 service-and-repair regime isn't built yet.
- **Question:** Is defaulting all residential electrical work to 7159 correct? Should the app offer service-and-repair only under the 7159.10 conditions (price ≤ $750, customer-initiated, and so on)?

### A2. Home solicitation by default
- Every home improvement contract is treated as a home solicitation contract. It carries the right-to-cancel notice unless the office ticks "Agreed at our own place of business", which relies on 7159(e)(6)(A)(i).
- **Question:** Is that tick box an adequate basis for omitting the notice? Is anything else needed, such as a record of where negotiation happened, or a remote-negotiation rule?

### A3. Statutory text reproduced word for word (the outer quotation marks the statute prints are omitted)
| Item | Citation | Type treatment in app |
|---|---|---|
| "Home Improvement" heading | 7159(d)(3) | Bold, about 11 pt |
| "You are entitled to a completely filled in copy of this agreement…" | 7159(d)(4) | 12 pt bold, first page |
| "Contract Price" heading + amount | 7159(d)(5) | |
| "Downpayment" heading + amount + "THE DOWNPAYMENT MAY NOT EXCEED $1,000 OR 10 PERCENT…" | 7159(d)(8) | Statement in 12 pt bold |
| "Schedule of Progress Payments" + each payment with its phase + statement | 7159(d)(9) | Statement in 12 pt bold |
| "Note About Extra Work and Change Orders" + statement | 7159(d)(13) | |
| Mechanics Lien Warning | 7159(e)(4) | 10 pt, bold heading |
| Information about the CSLB | 7159(e)(5) | 12 pt |
| Three-Day Right to Cancel (Five-Day for a senior) | 7159(e)(6)(B) | 12 pt bold, directly above the signatures |
| Notice of Cancellation form, printed twice, each on its own detachable page | 7159(e)(6)(C)(vi) | 10 pt |
| CGL heading + the applicable statement (A)–(D) | 7159(e)(1) | 10 pt, bold heading |
| Workers' Compensation heading + statement (A)/(B) | 7159(e)(2) | 10 pt, bold heading |
| Subcontractor Yes/No box + disclaimer | 7159(c)(7) | 10 pt; box printed "[X] Yes  [  ] No" as chosen at drafting |
| "Approximate Start Date" / "Approximate Completion Date" headings | 7159(d)(10)–(11) | 10 pt, bold heading |

Reproduction choices that need your eye:
- **Mechanics Lien Warning.** The Law Book prints ".REMEMBER" with the period at the start of a line. We attach that period to the end of the previous sentence ("…call CSLB at 800-321-CSLB (2752).").
- **Five-day versions.** These are produced by replacing "three"/"third" with "five"/"fifth" in the notice, and "three" with "five" in the form, as 7159(e)(6)(B)(ii) and (C)(vi)(II) direct. The title becomes "Five-Day Right to Cancel" per (e)(6)(A).
- **The cancellation form's own words.** The form still says "mail or deliver … or send a telegram" and doesn't mention email, while the notice above it says "emailing, mailing, faxing, or delivering". We print both exactly as written.
- **Signature placement.** The right-to-cancel notice sits immediately above a single signature block, which serves as both the contract signature and the acknowledgement. **Question:** Does 7159(e)(6)(C)(iii) require a separate signature and date in the notice form?
- **Type size.** The on-screen sizes equal the PDF's (1 pt = 1.5 px). The PDF uses 10 pt body text, 12 pt where required, and an 11 pt bold heading style. **Question:** Is the 12 pt bold rendering of the downpayment and progress payment statements sufficient within a block that otherwise uses smaller type?

### A4. Wording Volteira wrote, where the statute describes the content but prints no words (marked `VOLTEIRA_WORDING` in code)
Please approve or replace each of these.

1. **Lien release, 7159(c)(4).** "Upon satisfactory payment being made for any portion of the work performed, the contractor, prior to any further payment being made, shall furnish to you a full and unconditional release from any potential lien claimant claim or mechanics lien authorized pursuant to Sections 8400 and 8404 of the Civil Code for that portion of the work for which payment has been made."
2. **Bond notice, 7159(c)(6), placed above the signatures.** "You, the owner or tenant, have the right to require the contractor to have a performance and payment bond."
3. **Extra-work rights, 7159(e)(3)(A)–(C).**
   - "You may not require the contractor to perform extra or change-order work without providing written authorization prior to the commencement of work covered by the new change order."
   - "Extra work or a change order is not enforceable against you unless the change order also identifies all of the following in writing prior to the commencement of work covered by the new change order: (i) the scope of work encompassed by the order; (ii) the amount to be added or subtracted from the contract; and (iii) the effect the order will make in the progress payments or the completion date."
   - "The contractor's failure to comply with these requirements does not preclude the recovery of compensation for work performed based upon legal or equitable remedies designed to prevent unjust enrichment."
4. **Substantial commencement, 7159(d)(10)(A).** "Work is substantially commenced when the contractor or its workers arrive at the property and begin performing the work described in this contract, including delivering materials to the property for that work."
5. **First-page cancellation block, 7159(c)(3)(B)(i)–(iii).**
   - It shows "Date you signed:" (filled at signing).
   - Then: "You may send the "Notice of Cancellation" to the contractor at the address or email address below."
   - Then the name, address and email, and: "For help locating and filling out the "Notice of Cancellation," call [phone]."
   - The email used is the tenant's job-alert email (`organizations.owner_notification_email`). **Question:** Is that an acceptable source for the cancellation email address?
6. **Customer-link cancellation (UI text, not statutory).** "You can cancel until midnight on [day], without any penalty. Anything you paid is returned within 10 days." The customer ticks "I want to cancel this contract" and presses "Cancel the contract". **Question:** Does this satisfy the "written notice" by email or delivery? Does the confirmation text need to change?
7. **Senior notice on the signing page (UI text).** "This contract gives you three business days to cancel. If you are 65 or older you are entitled to five: ask [business] for a corrected contract before you sign."

### A5. Rules the app enforces (please confirm)
1. **Who counts as a senior.** The buyer is a senior if aged **65 or older**, as entered by the office when drafting. The Law Book's § 7159 doesn't define "senior citizen". **Question:** Which definition governs (Civ. 1689.5)? Should the buyer attest to it rather than the office?
2. **Business days for the cancellation deadline.** Every day except Sunday and these holidays: New Year's Day, Washington's Birthday (third Monday in February), Memorial Day (last Monday in May), Independence Day, Labor Day, Columbus Day (second Monday in October), Veterans Day (Nov 11), Thanksgiving (fourth Thursday in November) and Christmas. A holiday is skipped on its actual date; there is no observed-day shift. **Question:** Is that list right under Civ. 1689.5(e)? Should a Saturday or Sunday holiday move to an observed day?
3. **When the deadline ends.** Midnight at the end of the 3rd business day (5th for a senior) after the day the buyer signed, in the tenant's time zone. We treat signing in the app as receipt of the signed copy, because the copy is emailed and texted at the moment of signing. **Question:** Is that receipt assumption sound when the email or text fails or is delayed?
4. **During the cancellation period:**
   - no deposit or progress-payment link is sent, and no pay link can be paid;
   - hand-recorded cash and check payments are refused;
   - starting work is refused.

   Card or bank money Stripe has already taken is still recorded. **Question:** Is a full hold on payments and work during the period what you want? Should an emergency-repair waiver (Civ. 1689.13) be supported?
5. **After a cancellation:**
   - The tenant sees a deadline of **10 calendar days** from receipt.
   - "Refund all payments" returns card and bank payments through Stripe and marks cash and checks as returned.
   - Work can't start.
   - **Question:** Is it calendar days or business days, and when does the clock start (Civ. 1689.10)? Is anything needed about goods delivered or trade-ins?
6. **Downpayment cap and progress payments (7159.5).**
   - The downpayment is capped at min(10% of the contract price, $1,000).
   - The pay-before-work allowance is that cap, plus progress payments whose work is marked done, minus money already taken (including any diagnostic fee paid toward the job).
   - Progress payments can be requested only after the work is marked done.
   - **Question:** Should a paid diagnostic fee credited to the job count toward the downpayment cap?
7. **No signed contract.** Starting home improvement work without a contract signed by both parties requires an "I understand, start work anyway" acknowledgement, which is recorded. It is not blocked (Adam's choice). **Question:** Comfortable with warn-and-record rather than block?
8. **Seven-Day Right to Cancel** (7159(e)(7), declared emergencies) is **not implemented**. **Question:** Is it needed for electrical repair after a declared disaster?

### A6. Contractor license (B&P 7031; CSLB-001-002)
- The owner enters the license status, expiry and last-checked date from CSLB's lookup.
- A reminder shows if the license hasn't been checked in 90 days.
- If it's recorded as not active or expired, invoices and pay links are held until an owner or admin acknowledges it. The acknowledgement lets billing continue for 7 days.
- **Question:** Is letting billing continue after acknowledging a lapsed license defensible, or should billing be blocked outright?

---

## Part B: Texting (TCPA, 47 CFR 64.1200)
Code: `src/lib/messaging-rules.ts`, `src/app/api/twilio/inbound/route.ts`.

1. **What counts as opting out.**
   - Any of these words: STOP, STOPALL, UNSUBSCRIBE, CANCEL, END, QUIT, REVOKE, OPT OUT, and the Spanish ALTO, PARAR, PARE, BASTA, BAJA.
   - Phrases such as "stop texting", "don't text me", "no more texts", "remove me from your list", "wrong number", "leave me alone", "no me envíen".
   - Staff can record a request made by phone, in person, by letter or by email.
   - Only the customer texting START turns texts back on.
   - **Question:** Is "wrong number" correctly treated as a revocation?
2. **Confirmation text.** It is sent only for phrase opt-outs; Twilio confirms keyword opt-outs. The text is: "You won't get any more texts from us. Reply START if you change your mind." **Question:** Is the wording acceptable under the 2025 revocation rule's one-confirmation allowance?
3. **No recorded consent (open, parked for you).** Today a text can go to a customer who has no consent on file, as long as they never opted out. The theory is that transactional texts go to a number the customer gave for the service. **Question:** What consent standard applies to these informational, non-marketing texts? Must sending be refused without a recorded opt-in?

---

## Part C: Breach notification (Civ. 1798.82) and security
Documents: `docs/security/INCIDENT-RESPONSE-PLAN.md` and `compliance/templates/breach/`.

1. **Clocks taken from our research register** (the enacted text was not read):
   - affected tenants notified immediately;
   - residents notified within 30 calendar days of discovery (SB 446);
   - an AG sample copy within 15 days of notifying residents, when more than 500 California residents are affected.
   - **Question:** Are these correct as of 2026?
2. **Notice of Data Breach template.** It uses the statutory headings, and the definitions of personal information and encryption follow our reading. Please review the template text.
3. **Service provider vs. data owner.** Volteira treats itself as a service provider for the tenants' customer data. The tenant notifies its customers; Volteira notifies its own users. **Question:** Should this allocation go in tenant terms? (There's no tenant agreement or DPA yet.)
4. **Two-step sign-in.** It's optional and recommended for owners, admins and platform staff. The 2026-12-10 requirement was removed on 2026-12-09. This is a security control, not a legal rule; it's listed for awareness only.

---

## Part D: Records (built 2026-12-04)
- **Built:** the database refuses to delete signed contracts, sent invoices, and any payment or refund record. Deleting a job or customer that has payments is refused too. The only override is a deliberate service-role setting for documented legal deletions. Volteira's own admin removal tools are now refused while such records exist.
- **Question:** What retention period should Volteira hold these for, given B&P/CSLB recordkeeping, IRS and CCPA deletion rights? Should the app expose a "legal hold / deletion request" workflow?

---

## Not yet built (for awareness)
- The service-and-repair contract regime (7159.10–14).
- HIS salesperson name and registration (7159(d)(2)).
- The "List of Documents to be Incorporated" heading (7159(d)(12)).
- The statutory unconditional waiver and release forms (Civ. 8132/8134/8136/8138).
- Tenant terms and a DPA, a subprocessor list, and an AI data-flow inventory.
- The installment limits/TILA question (no finance charge; Volteira caps nothing at four installments).

---

## Responses after the restructuring (updated 2026-12-04, PRs #315–#321 and the final PR)

"Proposed" means Claude's recommendation for you to confirm, not an attorney's approval.

**Verified** means the text was read from an official source in `compliance/legal-text/`:
- the CSLB 2026 Law Book;
- eCFR as of 2026-12-02;
- uscode.house.gov.

No Civil Code or Penal Code text has been read: leginfo blocked automated access. Every item that rests on those codes is still **open**.

| Item | Proposed | Authority (status) | What the app does now | Files / tests | Open uncertainty |
|---|---|---|---|---|---|
| A1 Which jobs get an HIC | Approve the default; Change the picker to automatic classification (not built) | B&P 7151, 7151.2, 7159.10(a)–(b) (verified) | Residential jobs default to the home improvement contract. The office can still pick a type. | `ca-home-improvement.ts`, `contract-actions.ts`; CT-HIC-* | Service and repair needs all four 7159.10(a) conditions, so a **prepaid diagnostic fee rules it out** ("No payment is due, or accepted… until the work is completed"). Automatic classification is the next contract PR. |
| A2 Home solicitation | Change: record negotiation facts instead of a checkbox (not built) | B&P 7159(e)(6)(A)(i) (verified); Civ 1689.5 (unread); 16 CFR 429.0(a), (d) (verified) | Unchanged: notices are shown unless the "place of business" box is ticked | `job-contract.tsx` | What record supports "negotiated at the contractor's place of business" |
| A3 Statutory text | Approve; the text matches the Law Book word for word | B&P 7159, 7159.5 (verified) | Unchanged | CT-HIC-001…011 | Whether one signature block next to the notice satisfies 7159(e)(6)(C)(iii) "signing and dating" |
| A4 Volteira wording | Keep, marked VOLTEIRA_WORDING, for your edit | No statute prints these words | Unchanged | `ca-home-improvement.ts` | Lien-release workflow (see "Not yet built") |
| A5.1 Senior | Approve 65+ | B&P 7150(b) "65 years of age or older" (verified) | Unchanged: the office enters it | n/a | Whether Civ 1689.5 uses the same definition (unread) |
| A5.2 Business days and holidays | Open | Civ 1689.5 (unread); 16 CFR 429.0(f) "any federal holiday" (verified); 5 USC 6103 (verified) | Unchanged list, no observed-day shift | `cancellationDeadline`, `private.cancellation_deadline` | Where the FTC rule applies, its "any federal holiday" brings in MLK Day and Juneteenth, which the current list omits. **Proposed:** apply the stricter of the two once you confirm. |
| A5.3 Deadline trigger | Open | B&P 7159(e)(6)(B)(i) "after you received a signed and dated copy" (verified); E-SIGN 7001(c) (verified) | Signing counts as receipt | n/a | Whether a failed email or text delivery defeats receipt. Delivery evidence is planned for the contract PR. |
| A5.4 Hold during the period | Change once the Civil Code is read | No B&P or federal text read prohibits work or a lawful downpayment during the period (FINDINGS A5.4) | Blanket hold kept (rule CA-HIC-CANCELLATION-PERIOD, pending) | `rules.ts`, `private.job_cancellation_hold` | **Proposed:** allow the lawful downpayment with automatic refund, and restrict work only as 1689.x requires. Emergency waiver: the federal rule needs a handwritten, signed, dated statement (16 CFR 429.0(a)(3)). Civ 1689.13 is unread. |
| A5.5 Refund timing | Open | 7159 notice "10 days" (verified); 16 CFR 429.1(g) "10 business days" (verified); Civ 1689.10 (unread) | 10 calendar days, which is the earlier of the two | `cancellation-refunds.ts` | Calendar or business days under 1689.10 |
| A5.6 Downpayment cap | Approve; credited diagnostic fee counts toward the cap | B&P 7159.5(a)(3) (verified) | Unchanged. The job page now shows "Deposit available: $X". | `payment-plan.ts`; CT-DEPOSIT-*, CT-STATUS-001 | n/a |
| A5.7 No signed contract | Keep warn-and-record (your decision) | B&P 7159(d) (verified) | Now rule CA-HIC-SIGN-BEFORE-WORK in the engine | CT-ENGINE-001 | Whether warn-and-record is defensible |
| A5.8 Seven-day disaster | Not built | B&P 7159(e)(7) (verified) | n/a | n/a | Whether it's needed for electrical repair after a declared disaster |
| A6 License | **Changed:** the 7-day acknowledgement override is removed | B&P 7031(a), (b), (e); 7028 (verified) | A lapsed license blocks new contracts, starting work and pay links. An invoice for a job completed on or before expiry goes; anything unclear goes to review. | `rules.ts` CA-LICENSE-ACTIVE; CT-LICENSE-001 | Whether "completed on or before expiry" satisfies "licensed at all times during the performance" |
| B1 Opt-outs | Approve, with additions | 47 CFR 64.1200(a)(10) (verified) | Standard words, Spanish words, plain phrases and staff-recorded requests. **New:** an opt-out holds on every customer record with that number. **New:** "wrong number" is its own reason and blocks only that record. | `messaging-rules.ts`, `twilio.ts`; CT-SMS-002, CT-SMS-003 | Volteira honors every reasonable means and designates no exclusive one: a product choice |
| B2 Confirmation | Approve | 64.1200(a)(10) (verified) | Unchanged: one neutral confirmation, never two | n/a | n/a |
| B3 Consent before first text | Open (parked by you) | 47 CFR 64.1200(a)(1)–(2) (verified) | Unchanged. The draft Terms say the contractor obtains consent; Volteira records it and enforces opt-outs. | `docs/legal/drafts/TERMS-OF-SERVICE.md` | The consent standard for informational texts |
| C1 Breach clocks | Open | Civ 1798.82 (unread) | **New:** incident tracking in the support console computes the register's clocks, marked unverified | `breach-clocks.ts`, `/admin/incidents`; CT-BREACH-001 | Verify the periods and SB 446 |
| C2 Notice template | Open | Civ 1798.82(d) (unread) | Unchanged | `compliance/templates/breach/` | Statutory headings |
| C3 Service provider vs. owner | Proposed allocation drafted | CCPA service-provider terms [verify] | **New:** draft DPA and Terms, marked drafts for counsel, with acceptance tracking (nothing published) | `docs/legal/drafts/`, `platform_agreements` | Your review before anything is published |
| C4 Two-step sign-in | n/a (security control) | n/a | Optional since 2026-12-09 (deadline removed); anyone who set it up enters the code before money actions and the data export | `mfa-policy.ts` | n/a |
| D Records | Change from blanket no-delete to retention plus legal holds | Policy (periods proposed) | **New:** contracts kept 10 years, money records 7 years; legal holds; privacy deletion that anonymizes in place; owner data export | `20261204040000`, `20261204070000`, PRIVACY-AND-RETENTION.md | The retention periods; recordkeeping statutes not yet read |

### Not yet built: status
| Item | Status | Authority |
|---|---|---|
| Service-and-repair contracts | Text verified (7159.10, .11, .14); not built. A prepaid diagnostic fee rules it out. | B&P 7159.10–7159.14 |
| HIS salesperson | Text verified (7152–7154, exemptions in 7152(d)); not built | B&P 7152(b), (d) |
| List of Documents to be Incorporated | Not built | B&P 7159(d)(12) |
| Lien release forms | Blocked: Civ 8132–8138 unread | Civ 8132, 8134, 8136, 8138 |
| Tenant terms, DPA, subprocessors, AI inventory | **Drafted for counsel** | n/a |
| Installments and TILA | No finance charge is offered. The creditor definition needs "more than four installments" or a finance charge *and* more than 25 credit extensions a year (1026.2(a)(17)(i), (v), verified). Earned progress payments for work done are not proposed to be capped. | 12 CFR 1026.2(a)(17) |
| Translation | Blocked: Civ 1632 unread. 7159(e)(6)(C)(iv) and 16 CFR 429.1(a) require the notice in the sales-presentation language (verified). | Civ 1632 |
