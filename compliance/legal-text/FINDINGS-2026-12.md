# Findings for the attorney review packet (December 2026)

> **Not legal advice.** This note quotes official text and says what the words say. It does not say how a court would read them or what Volteira should do. Every "interpretation for counsel" line is a question for California counsel, not an answer.

Prepared 2026-12-04 for `compliance/legal-review/attorney-review-2026-12-04.md`. All quotes are copied from the extracts in this folder, which record the source URL, retrieval date and amendment history for each one:

- `ca-home-improvement-2026.json`: B&P 7159 and 7159.5 (CSLB 2026 Law Book, retrieved 2026-11-26)
- `ca-bp-contractors-2026.json`: B&P 7027.1, 7028, 7031, 7111, 7150, 7151, 7151.2, 7152–7154, 7159.10, 7159.11, 7159.14 (CSLB 2026 Law Book, retrieved 2026-12-04)
- `federal-2026.json`: 16 CFR Part 429, 47 CFR 64.1200 (selected paragraphs), 12 CFR 1026.1(c) and 1026.2(a)(17) (eCFR as of 2026-12-02); 15 U.S.C. 7001(c) and 5 U.S.C. 6103(a)–(b) (uscode.house.gov)
- `ca-civil-code-2026.json`: **nothing found** (see below)

## The main gap: no California Civil Code or Penal Code text was read

Every `leginfo.legislature.ca.gov` page returned **HTTP 403** (a Cloudflare bot check, `cf-mitigated: challenge`) on 2026-12-04, with curl and with headless Chromium. That covers Civ 1632, 1633.7, 1633.8, 1689.5–1689.14, 1798.81.5, 1798.82, 8132–8138, Penal Code 632 and 632.7, and the SB 446 bill page. The CSLB 2026 Law Book doesn't print any of these sections. It only names Civ 1689.5–1689.14 in a publisher's cross-reference "in Appendix", and that appendix isn't part of the 2026 PDF.

So **every answer below that depends on the Civil Code is marked NOT FOUND.** Where B&P or federal text covers the same ground, it is quoted. It is not a substitute for the Civil Code. Someone needs to open leginfo in a normal browser, add the Civil Code text to `ca-civil-code-2026.json`, and then revisit these answers.

---

## Part A: Home improvement contracts

### A1. Which jobs get a home improvement contract; service and repair

**"Home improvement"**, B&P 7151(a) (Law Book p. 365), reads in part:

> "Home improvement" means the repairing, remodeling, altering, converting, or modernizing of, or adding to, residential property, … and shall include, but not be limited to, the construction, erection, installation, replacement, or improvement of … and other improvements of the structures or land which is adjacent to a dwelling house. "Home improvement" shall also mean the installation of home improvement goods or the furnishing of home improvement services.

**"Home improvement contract"**, B&P 7151.2 (p. 365), reads in part:

> "Home improvement contract" means an agreement, whether oral or written, or contained in one or more documents, between a contractor and an owner or between a contractor and a tenant, … for the performance of a home improvement as defined in Section 7151, and includes all labor, services, and materials to be furnished and performed thereunder.

**Service and repair thresholds.** B&P 7159.10(a)(1) (p. 391) defines a "service and repair contract" as one that "conforms to the following requirements":

> (A) The contract amount is seven hundred fifty dollars ($750) or less.
> (B) The prospective buyer initiated contact with the contractor to request the work.
> (C) The contractor does not sell the buyer goods or services beyond those reasonably necessary to take care of the particular problem that caused the buyer to contact the contractor.
> (D) No payment is due, or accepted by the contractor, until the work is completed.

7159.10(a)(2): "the work is completed" means "all of the conditions that caused the buyer to contact the contractor for service and repairs have been fully corrected and, if applicable, the building department has accepted and approved the corrective work."

7159.10(b) says what happens when the conditions aren't all met:

> For any contract written pursuant to subdivision (a) or otherwise presented to the buyer as a service and repair contract, unless all of the conforming requirements for service and repair contracts specified in subdivision (a) are met, the contract requirements for home improvements set forth in subdivisions (c), (d), and (e) of Section 7159 shall be applicable, including any rights to rescind the contract as set forth in Section 1689.6 or 1689.7 of the Civil Code, regardless of the aggregate contract price.

B&P 7159.14(a) (operative July 1, 2021, p. 396) repeats the limits: "(1) The contract shall not exceed seven hundred fifty dollars ($750)." "(5) The prospective buyer shall have initiated contact with the contractor to request work." "(7) Payment shall not be due before the project is completed." "(8) A service and repair contractor shall charge only one service charge. For purposes of this chapter, a service charge includes charges such as a service or trip charge, or an inspection fee." Under 7159.14(b), breaking paragraphs (1)–(6) or (8) is a misdemeanor.

Required wording for service and repair contracts, all in 7159.10(e):

- the notice "Service and Repair." in at least 10-point bold, (e)(1);
- the buyer-signed "Notice to the Buyer" listing conditions (A)–(D), in at least 12-point bold, (e)(2);
- "Notice to the Buyer: You are entitled to a completely filled in and signed copy of this agreement before any work may be started.", (e)(3);
- the replaced-parts statement and the "OK for contractor to take replaced parts." checkbox, (e)(9)–(10);
- the service-charge heading and sentence, (e)(11);
- the full "YOUR RIGHTS TO CANCEL BEFORE WORK BEGINS" statement, dated and signed by the buyer, in at least 12-point bold, with "three" changed to "five" for a senior citizen, (e)(12).

The verbatim text is in `bp-7159-10`.

**B&P 7159.12 and 7159.13: NOT FOUND.** The Law Book goes from § 7159.11 straight to § 7159.14, with no repealed-section placeholder, and leginfo was blocked. Whether these sections exist couldn't be confirmed.

*Interpretation for counsel:* whether defaulting all residential electrical work to 7159 is right, and how the four 7159.10(a) conditions should gate the service-and-repair option.

### A2. Home solicitation by default; "place of business" tick box

B&P 7159(e)(6)(A) (in `ca-home-improvement-2026.json`, p. 381) says the Three-Day (or Five-Day) notice "shall be provided to the buyer unless the contract is: (i) Negotiated at the contractor's place of business." The definition of "home solicitation contract" in Civ 1689.5 is **NOT FOUND**.

For comparison, the FTC rule (16 CFR 429.0(a)) defines a door-to-door sale as one where "the buyer's agreement or offer to purchase is made at a place other than the place of business of the seller", and 429.0(d) defines "Place of Business" as "The main or permanent branch office or local address of a seller."

*Interpretation for counsel:* what record supports a finding that the contract was negotiated at the contractor's place of business, and how remote negotiation fits.

### A3. Separate acknowledgement signature on the right-to-cancel notice

B&P 7159(e)(6)(C) (p. 381–382) reads:

> (ii) The notice is in immediate proximity to a space reserved for the owner's signature.
> (iii) The owner acknowledges receipt of the notice by signing and dating the notice form in the signature space.

The text reads that the owner signs **and dates** "the notice form in the signature space". It doesn't say whether that space may also be the contract signature. For service and repair, 7159.10(e)(12)(A)(i) says the statement "shall be dated and signed by the buyer". The FTC rule (16 CFR 429.1(a)) requires its statement "in immediate proximity to the space reserved in the contract for the signature of the buyer". Civ 1689.7 (form of notice) is **NOT FOUND**.

*Interpretation for counsel:* whether one signature block above which the notice sits satisfies (iii), and whether a date must be captured in that space.

### A4. Volteira wording

No statute prints the wording at A4.1–A4.7. Nothing new was found to replace it. The lien-release duty for service and repair (7159.14(a)(11)) reads: "Upon any payment by the buyer, the contractor shall, if requested, obtain and furnish to the buyer a full and unconditional release from any potential lien claimant claim or mechanics lien authorized pursuant to Sections 8400 and 8404 of the Civil Code for any portion of the work for which payment has been made." The statutory release forms (Civ 8132, 8134, 8136, 8138) are **NOT FOUND**.

### A5.1 Who counts as a senior: age

**Found.** B&P 7150 (Article 10, "Home Improvement Business", which contains §§ 7150–7168 including 7159; p. 364):

> (b) "Senior citizen" means an individual who is 65 years of age or older.

The amendment history shows it was amended by Stats 2020 ch 158 (AB 2471), effective January 1, 2021. Civ 1689.5's definition, if it has one, is **NOT FOUND**, so whether the Civil Code uses the same age wasn't checked. Neither text says who establishes the buyer's age.

### A5.2 Business day and holiday list

**Civ 1689.5 (California definition): NOT FOUND.** This is the definition that governs the 7159 notice, and it couldn't be read. The packet's list (no MLK Day, no Juneteenth, no observed-day shift) can't be confirmed or corrected from official text here.

The other definitions found aren't the California definition:

- B&P 7165(h) (swimming pool contracts, Law Book p. 406; quoted from the book, not added to the JSON extracts): "For the purpose of this section, “business day” has the meaning provided in Section 9 of the Civil Code." Civ 9 is **NOT FOUND**.
- The FTC rule, 16 CFR 429.0(f): "Business Day—Any calendar day except Sunday or any federal holiday (e.g., New Year's Day, Presidents' Day, Martin Luther King's Birthday, Memorial Day, Independence Day, Labor Day, Columbus Day, Veterans' Day, Thanksgiving Day, and Christmas Day.)" The list is introduced by "e.g.". The operative words are "any federal holiday".
- 5 U.S.C. 6103(a) lists the "legal public holidays": New Year's Day, Birthday of Martin Luther King, Jr., Washington's Birthday, Memorial Day, Juneteenth National Independence Day (June 19), Independence Day, Labor Day, Columbus Day, Veterans Day, Thanksgiving Day, Christmas Day.
- On observed days, 6103(b)(1) says "Instead of a holiday that occurs on a Saturday, the Friday immediately before is a legal public holiday for— (A) employees whose basic workweek is Monday through Friday", but (b) opens "For the purpose of statutes relating to pay and leave of employees". None of the texts found says that an observed day counts for a consumer cancellation period.

*Interpretation for counsel:* the California list and the observed-day rule have to come from Civ 1689.5. Whether the FTC "any federal holiday" definition also applies to a sale (it would bring in MLK Day and Juneteenth) depends on whether the sale is a "door-to-door sale" under 429.0(a) (see A5.4 and the FTC section below), and on 429.2.

### A5.3 When the deadline ends

B&P 7159(e)(6)(B)(i) notice: cancel "by midnight of the third business day after you received a signed and dated copy of the contract that includes this notice." The trigger in the text is the buyer's receipt of a signed and dated copy. The FTC form (429.1(b)) runs "within THREE BUSINESS DAYS from the above date" (the date of transaction). Civ 1689.6 and 1689.7 are **NOT FOUND**.

*Interpretation for counsel:* whether an emailed or texted copy that fails or is delayed counts as "received". E-SIGN 15 U.S.C. 7001(c)(1) conditions using an electronic record in place of a required writing on the consumer having "affirmatively consented", after a "clear and conspicuous statement" of the rights listed in (c)(1)(B)(i)–(iv), and having consented "electronically, or confirms his or her consent electronically, in a manner that reasonably demonstrates that the consumer can access information in the electronic form that will be used" ((c)(1)(C)(ii)). Civ 1633.7 and 1633.8 (UETA) are **NOT FOUND**.

### A5.4 Is work or payment prohibited during the cancellation period? Emergency waiver

**No text found in the B&P or federal sections read prohibits starting work or accepting payment during the 3/5-day period** for a 7159 contract. The Civil Code sections that might (1689.5–1689.14) are **NOT FOUND**. Related text that was found:

- Service and repair only: "No payment is due, or accepted by the contractor, until the work is completed." (7159.10(a)(1)(D)). The 7159.10 notice says the buyer may cancel "until: 1. You receive a copy of this contract signed and dated by you and the contractor; and 2. The contractor starts work."
- FTC, 429.1(h): it is unfair or deceptive to "Negotiate, transfer, sell, or assign any note or other evidence of indebtedness to a finance company or other third party prior to midnight of the fifth business day following the day the contract was signed or the goods or services were purchased."
- Downpayment and progress-payment limits: B&P 7159.5(a), in `ca-home-improvement-2026.json`.

**Emergency waiver (Civ 1689.13): NOT FOUND.** What the buyer must write and sign under California law couldn't be read. The Law Book's publisher catchline calls 1689.13 "Notice Not Required for Emergency Situations", but that catchline isn't statutory text. The federal emergency exclusion, 16 CFR 429.0(a)(3), reads:

> (3) In which the buyer has initiated the contact and the goods or services are needed to meet a bona fide immediate personal emergency of the buyer, and the buyer furnishes the seller with a separate dated and signed personal statement in the buyer's handwriting describing the situation requiring immediate remedy and expressly acknowledging and waiving the right to cancel the sale within 3 business days;

The text reads "in the buyer's handwriting". The Seven-Day Right to Cancel for declared emergencies is B&P 7159(e)(7), already in `ca-home-improvement-2026.json`.

### A5.5 Refund deadline

| Source | Text | Days | Trigger |
|---|---|---|---|
| B&P 7159(e)(6)(B)(i) notice | "the contractor must return to you anything you paid within 10 days of receiving the notice of cancellation" | "10 days" (calendar or business not stated) | contractor's receipt of the notice |
| B&P 7159.10(e)(12) notice (service and repair) | "the contractor must return to you anything you paid within 10 days of receiving the notice of cancellation" | same | same |
| 16 CFR 429.1(g) | "within 10 business days after the receipt of such notice, to: (i) Refund all payments made under the contract or sale; (ii) return any goods or property traded in …; (iii) cancel and return any negotiable instrument …" | 10 **business** days | seller's receipt of the notice |
| 16 CFR 429.1(b) form | "will be returned within TEN BUSINESS DAYS following receipt by the seller of your cancellation notice" | 10 business days | same |
| Civ 1689.10 | **NOT FOUND** | – | – |

The text of the California notice says "10 days", and the federal rule says "10 business days". Which governs, and whether 1689.10 says calendar or business days, is for counsel once 1689.10 has been read. On goods: the 7159 notice and the FTC form both have the buyer make goods available, with a 20-day pickup window. Trade-ins appear in the FTC text ("any property traded in") but not in the 7159 notice.

### A5.6 Downpayment cap and diagnostic fee

Nothing new found beyond B&P 7159.5(a) (existing file) and 7159.14(a)(8) (service charge, quoted at A1).

### A5.7 No signed contract

B&P 7159.10(d)(4) (service and repair): "Before any work is started, the contractor shall give the buyer a copy of the contract signed and dated by the buyer and by the contractor or the contractor's representative." The 7159 equivalents are in `ca-home-improvement-2026.json` (7159(d)(4) notice).

### A5.8 Seven-Day Right to Cancel

Text already in `ca-home-improvement-2026.json` (B&P 7159(e)(7)). Nothing to add.

### A6. Contractor license

B&P 7031(a) (p. 235): no contractor "may bring or maintain any action, or recover in law or equity in any action, in any court of this state for the collection of compensation for the performance of any act or contract where a license is required by this chapter without alleging that they were a duly licensed contractor at all times during the performance of that act or contract". 7031(b): "a person who utilizes the services of an unlicensed contractor may bring an action … to recover all compensation paid to the unlicensed contractor for performance of any act or contract." 7031(e) limits "substantial compliance" to a person who "(1) had been duly licensed as a contractor in this state prior to the performance of the act or contract, (2) acted reasonably and in good faith to maintain proper licensure, and (3) acted promptly and in good faith to remedy the failure".

B&P 7028(a) makes it a misdemeanor to act as a contractor if "(1) The person is not licensed in accordance with this chapter" or "(2) … under a license that is under suspension for failure to pay a civil penalty or to comply with an order of correction". B&P 7027.1 covers advertising without a license.

*Interpretation for counsel:* whether billing after an acknowledged lapse is defensible in light of 7031(a)–(b).

### Not yet built: HIS salesperson (7159(d)(2))

**Who must register.** B&P 7152(b) (p. 366): "A home improvement salesperson shall register with the board in order to engage in the business of, or act in the capacity of, a home improvement salesperson." B&P 7153(a) makes it a misdemeanor to sell for a home improvement contractor "without having, at the time of the sales transaction, a current and valid home improvement salesperson registration issued by the registrar."

**Exemptions**, B&P 7152(d):

> (1) An officer of record of a corporation licensed pursuant to this chapter, or a manager, member, or officer of record of a limited liability company licensed pursuant to this chapter.
> (2) A general partner listed on the license record of a partnership licensed pursuant to this chapter.
> (3) A qualifying person, as defined in Section 7025.
> (4) A salesperson whose sales are all made pursuant to negotiations between the parties if the negotiations are initiated by the prospective buyer at or with a general merchandise retail establishment that operates from a fixed location where goods or services are offered for sale.
> (5) A person who contacts the prospective buyer for the exclusive purpose of scheduling appointments for a registered home improvement salesperson.
> (6) A bona fide service repairperson who is in the employ of a licensed contractor and whose repair or service call is limited to the service, repair, or emergency repair initially requested by the buyer of the service.

7152(e) limits (1)–(3) to individuals who "at the time of the sales transaction, are listed as personnel of record for the licensee". 7152(c) requires the salesperson, before soliciting, to "identify to the owner or tenant the business name and license number of the contractor they are representing". 7154 requires the contractor to notify the registrar in writing when it employs a registered salesperson and when that employment ends (verbatim in `bp-7154`).

### Not yet built: translation (Civ 1632)

**NOT FOUND.** The related B&P text that was found is 7159(e)(6)(C)(iv), where the notice must be "written in the same language, e.g., Spanish, as that principally used in any oral sales presentation", and 7159.10(d)(1). The FTC rule requires the receipt or contract to be "in the same language, e.g., Spanish, as that principally used in the oral sales presentation" (429.1(a)), and the notice of cancellation to be "in the same language, e.g., Spanish, as that used in the contract" (429.1(b)).

### Not yet built: installments and TILA

12 CFR 1026.2(a)(17)(i): a creditor is "A person who regularly extends consumer credit that is subject to a finance charge or is payable by written agreement in more than four installments (not including a down payment), and to whom the obligation is initially payable". (a)(17)(v): "A person regularly extends consumer credit only if it extended credit (other than credit subject to the requirements of § 1026.32) more than 25 times (or more than 5 times for transactions secured by a dwelling) in the preceding calendar year." 1026.1(c)(1) has the same four coverage conditions: consumers, regularly, finance charge or more than four installments, and personal, family or household purposes.

---

## FTC Cooling-Off Rule (16 CFR Part 429): threshold and emergency exemption

**Threshold**, 429.0(a): a door-to-door sale "has a purchase price of $25 or more if the sale is made at the buyer's residence or a purchase price of $130 or more if the sale is made at locations other than the buyer's residence, whether under single or multiple contracts." 429.0(e): "Purchase Price—The total price paid or to be paid for the consumer goods or services, including all interest and service charges."

**Exclusions** in 429.0(a)(1)–(6) include:

- (3) the buyer-initiated emergency with a handwritten waiver (quoted at A5.4);
- (5) "In which the buyer has initiated the contact and specifically requested the seller to visit the buyer's home for the purpose of repairing or performing maintenance upon the buyer's personal property. If, in the course of such a visit, the seller sells the buyer the right to receive additional services or goods other than replacement parts necessarily used in performing the maintenance or in making the repairs, the sale of those additional goods or services would not fall within this exclusion";
- (6) "the sale or rental of real property".

429.3 exempts only motor-vehicle sellers at temporary locations and arts-or-crafts sellers at fairs.

**Relationship to state law**, 429.2(b): the rule does not exempt any seller from complying with state law "except to the extent that such laws or ordinances … are directly inconsistent with the provisions of this part."

*Interpretation for counsel:* whether repairs to a home's electrical system are "repairing or performing maintenance upon the buyer's personal property" under (a)(5), or "real property" under (a)(6), and whether they are "consumer goods or services" under 429.0(b).

---

## Part B: Texting (47 CFR 64.1200)

### B1. What counts as opting out; "wrong number"

64.1200(a)(10): "A called party may revoke prior express consent, including prior express written consent, to receive calls or text messages made pursuant to paragraphs (a)(1) through (3) and (c)(2) of this section." A caller may designate as the exclusive means "(ii) replying to an incoming text message with any one of the following standardized words: 'stop,' 'quit,' 'end,' 'revoke,' 'opt out,' 'cancel,' or 'unsubscribe'". Revocations "must be honored within a reasonable time not to exceed ten business days from receipt of such request."

64.1200(a)(11): callers that don't designate an exclusive means "must process revocation requests made by any reasonable means. The use of any means to revoke consent not listed in paragraph (a)(10) of this section creates a rebuttable presumption that the consumer has revoked consent…"

On scope, (a)(10) reads: "Callers may interpret a revocation request made in response to an informational call or text message … as applying only to the specific category of informational robocalls and text messages to which the revocation was directed and not to all communications."

The text found doesn't mention "wrong number". *Interpretation for counsel:* whether it is a "reasonable means" of revocation under (a)(11). Volteira's Spanish keywords and "STOPALL" are also not among the (a)(10)(ii) words, which matters only if an exclusive means is designated.

### B2. Confirmation text

64.1200(a)(12): "A text message confirming a request to revoke consent from receiving any further calls or text messages does not violate paragraphs (a)(1) and (2) of this section as long as the confirmation text merely confirms the text recipient's revocation request and does not include any marketing or promotional information. If the confirmation text is sent within five minutes of receipt, it will be presumed to fall within the consumer's prior express consent. If it takes longer, however, the sender will have to make a showing that such delay was reasonable."

The text reads "merely confirms". *Interpretation for counsel:* whether "Reply START if you change your mind" is within that.

### B3. Consent standard for informational texts

- 64.1200(a)(1) bars calls "using an automatic telephone dialing system or an artificial or prerecorded voice" to a cellular number "other than a call made for emergency purposes or is made with the prior express consent of the called party".
- (a)(2) requires "prior express written consent" for calls that include "an advertisement or constitutes telemarketing".
- (f)(2): "The terms automatic telephone dialing system and autodialer mean equipment which has the capacity to store or produce telephone numbers to be called using a random or sequential number generator and to dial such numbers."
- (f)(4): "emergency purposes means calls made necessary in any situation affecting the health and safety of consumers."
- (f)(9) defines prior express written consent (verbatim in `cfr-47-64-1200-f-9`).
- "Prior express consent" itself is **not defined** in 64.1200(f).

*Interpretation for counsel:* whether Volteira's sending platform is an autodialer under (f)(2), and so whether (a)(1) applies at all, and what "prior express consent" requires for transactional texts.

---

## Part C: Breach notification and security

### C1. 1798.82 timing after SB 446

**NOT FOUND.** Civ 1798.82 and the SB 446 bill page both returned HTTP 403. The resident-notice deadline, AG-submission deadline, required headings and contents, and the SB 446 effective date were **not read**. The 30-day and 15-day clocks in the packet remain unverified.

As a **secondary source only**, the Attorney General's page (https://oag.ca.gov/privacy/databreach/reporting, retrieved 2026-12-04) reads:

> Any person or business that is required to issue a security breach notification to more than 500 California residents as a result of a single breach of the security system shall electronically submit a single sample copy of that security breach notification, excluding any personally identifiable information, to the Attorney General. ( California Civil Code s. 1798.29(e) [agency] and California Civ. Code s. 1798.82(f) [person or business].)

That page states the "more than 500" threshold and cites 1798.82(f), but gives **no deadline** for either the resident notice or the AG submission, and doesn't mention SB 446.

### C2–C3. Template headings; service provider vs. owner

**NOT FOUND** (1798.82 not read). Civ 1798.81.5 (reasonable security) is also **NOT FOUND**.

---

## Part D: Records retention

B&P 7111(a) (p. 329): "Failure to make and keep records showing all contracts, documents, records, receipts, and disbursements by a licensee of all of his or her transactions as a contractor, and failure to have those records available for inspection by the registrar or his or her duly authorized representative for a period of not less than five years after completion of any construction project or operation to which the records refer, … constitutes a cause for disciplinary action."

The text reads "not less than five years after completion". IRS and CCPA retention or deletion rules weren't in scope and weren't read. E-SIGN 7001(d) (retaining electronic records) wasn't extracted.

---

## Also not found (no packet question depends on them alone)

- Penal Code 632 and 632.7 (recording consent): HTTP 403. Relevant if phone intake records calls.
- Civ 1633.7 and 1633.8 (UETA): HTTP 403.
- Civ 8132, 8134, 8136, 8138 (statutory waiver and release forms): HTTP 403, and not in the Law Book.
