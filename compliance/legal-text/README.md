# Legal text extracts (2026)

> **Not legal advice.** A California attorney must confirm this text before it is used in any contract, form or app screen.

## Files in this folder

| File | What it holds | Source | Retrieved |
|---|---|---|---|
| `ca-home-improvement-2026.json` | B&P 7159 and 7159.5 notices (described below) | CSLB 2026 Law Book | 2026-11-26 |
| `ca-bp-contractors-2026.json` | B&P 7027.1, 7028, 7031, 7111, 7150, 7151, 7151.2, 7152, 7153, 7154, 7159.10, 7159.11, 7159.14 | CSLB 2026 Law Book | 2026-12-04 |
| `ca-civil-code-2026.json` | Civ 1632, 1633.7, 1633.8, 1689.5–1689.14, 1798.81.5, 1798.82, 8132, 8134, 8136, 8138; Penal Code 632, 632.7 (**all not found**) | leginfo (blocked) | 2026-12-04 |
| `federal-2026.json` | 16 CFR 429.0–429.3; 47 CFR 64.1200 (a)(1), (a)(2), (a)(10)–(12), (d), (f) definitions; 12 CFR 1026.1(c), 1026.2(a)(17); 15 U.S.C. 7001(c); 5 U.S.C. 6103(a)–(b) | eCFR (as of 2026-12-02), uscode.house.gov | 2026-12-04 |
| `FINDINGS-2026-12.md` | The text that answers each question in Parts A–D of `compliance/legal-review/attorney-review-2026-12-04.md`, with what wasn't found | the files above | 2026-12-04 |

Each item has `id`, `citation`, `title`, `text`, `source_url`, `found` and `notes`. Most also have `retrieved` and `amendment_history`, and Law Book items have `page` and `pdf_page`. When `found` is false, `text` is null and `notes` give the URL and HTTP status.

## 2026-12-04 extraction

### How the text was taken

- **B&P (CSLB 2026 Law Book).** The PDF was downloaded again (HTTP 200) and extracted with `pdftotext -layout`. Paragraphs start at the book's first-line indents. Page headers, footers and "Previous / Next Page" links were removed. A line-end hyphen was removed only when the joined word appears unhyphenated elsewhere in the book (117 joins, none ambiguous). Every paragraph and amendment note was checked by script against the PDF text, ignoring only whitespace and hyphens. All matched the layout text. Two (7031(d), and the second paragraph of 7153(a)) differ from the raw `pdftotext` stream only because that stream interleaves another passage at a page break. The section catchlines are the publisher's and are kept in `notes`, not `text`.
- **CFR (eCFR API).** Pulled from `https://www.ecfr.gov/api/versioner/v1/full/2026-12-02/...` (the latest point-in-time date). XML was converted one paragraph per block, with italics dropped. Each paragraph was checked against the XML. eCFR is authoritative but unofficial; the official edition is the annual CFR / Federal Register.
- **U.S. Code (uscode.house.gov).** Current through Pub. L. 119-149 (Nov. 23, 2026). The `view.xhtml?req=granuleid…` URL returned "Page Not Found", so the site's new `/us/usc/t15/s7001/` path was used. Non-breaking spaces and word joiners were normalised to spaces.
- **leginfo.legislature.ca.gov** returned **HTTP 403** (Cloudflare managed challenge, `cf-mitigated: challenge`) for every section requested and for the SB 446 bill page, with curl and with headless Chromium. Nothing was retyped from memory or taken from unofficial sites. The status for each URL is in that item's `notes`.

### Found

| Item | Citation | Source / page |
|---|---|---|
| "Senior citizen" = 65 or older (Article 10) | B&P 7150 | Law Book p. 364 |
| "Home improvement"; "home improvement goods or services" | B&P 7151 | p. 365 |
| "Home improvement contract" | B&P 7151.2 | p. 365 |
| Service and repair contract: $750 and other conditions, required notices, right to cancel | B&P 7159.10 | pp. 391–395 |
| Discipline for 7159.10 violations | B&P 7159.11 | p. 396 |
| Service and repair: further requirements (operative July 1, 2021) | B&P 7159.14 | pp. 396–398 |
| Unlicensed contractor can't sue; recovery of compensation paid | B&P 7031 | pp. 235–236 |
| Contracting without a license | B&P 7028 | pp. 222–223 |
| Advertising without a license | B&P 7027.1 | pp. 218–219 |
| Records kept at least five years after completion | B&P 7111 | p. 329 |
| Home improvement salesperson: registration and exemptions | B&P 7152 | pp. 366–367 |
| Selling without registration | B&P 7153 | pp. 367–368 |
| Contractor reports salesperson employment | B&P 7154 | p. 370 |
| FTC Cooling-Off Rule: definitions ($25 / $130, emergency and repair exclusions, business day) | 16 CFR 429.0 | eCFR |
| FTC Cooling-Off Rule: statement, Notice of Cancellation form, 10-business-day refund | 16 CFR 429.1 | eCFR |
| Effect on state law; exemptions | 16 CFR 429.2, 429.3 | eCFR |
| TCPA: autodialed calls, prior express (written) consent | 47 CFR 64.1200(a)(1), (a)(2) | eCFR |
| TCPA: revocation, standardized words, ten business days, any reasonable means, confirmation text | 47 CFR 64.1200(a)(10), (a)(11), (a)(12) | eCFR |
| TCPA: company-specific do-not-call procedures | 47 CFR 64.1200(d) | eCFR |
| TCPA definitions: advertisement, autodialer, clear and conspicuous, emergency purposes, prior express written consent, telemarketing, telephone solicitation | 47 CFR 64.1200(f)(1)–(4), (9), (13), (15) | eCFR |
| Regulation Z coverage; "creditor" | 12 CFR 1026.1(c), 1026.2(a)(17) | eCFR |
| E-SIGN consumer disclosures | 15 U.S.C. 7001(c) | uscode.house.gov |
| Federal legal public holidays (added because 16 CFR 429.0(f) refers to "any federal holiday") | 5 U.S.C. 6103(a)–(b) | uscode.house.gov |

B&P 7159(e)(7) (Seven-Day Right to Cancel) was already in `ca-home-improvement-2026.json`, so it wasn't repeated.

### Not found

| Item | Why |
|---|---|
| Civ 1689.5–1689.14 (home solicitation: definitions incl. business day and senior citizen, right to cancel, notice forms, refund, emergency waiver) | leginfo HTTP 403. The Law Book only cross-references them "in Appendix", and the appendix isn't in the 2026 PDF. |
| Civ 1632 (translation) | leginfo HTTP 403; not in the Law Book. |
| Civ 8132, 8134, 8136, 8138 (waiver and release forms) | leginfo HTTP 403; not in the Law Book. |
| Civ 1633.7, 1633.8 (UETA) | leginfo HTTP 403; not in the Law Book. |
| Civ 1798.81.5, 1798.82 (security; breach notice, SB 446 timing, AG rule, headings) | leginfo and the SB 446 bill page HTTP 403. The AG's summary page (oag.ca.gov, HTTP 200) is recorded as a secondary source only. It gives the "more than 500" AG-copy rule but no deadlines. |
| Penal Code 632, 632.7 (recording consent) | leginfo HTTP 403; not in the Law Book. |
| B&P 7159.12, 7159.13 | Not printed in the Law Book (it goes from 7159.11 to 7159.14), and leginfo HTTP 403. Whether they exist wasn't confirmed. |
| Civ 9 (business day, referred to by B&P 7165(h)) | leginfo not tried for it separately; same block applies. |

To finish the Civil Code file, open each `source_url` in `ca-civil-code-2026.json` in a normal browser, copy the text with its history line, set `found` to true, and have counsel check it. Then revisit the NOT FOUND answers in `FINDINGS-2026-12.md`.

## B&P 7159 / 7159.5 extraction (2026-11-26)

`ca-home-improvement-2026.json` holds the exact wording of the California home-improvement contract notices, copied from the official **California Contractors License Law & Reference Book, 2026 Edition**:
<https://www.cslb.ca.gov/Resources/GuidesAndPublications/2026/2026_CSLB_Law_Book.pdf> (603-page PDF, retrieved 2026-11-26).

### How the text was taken

- Extracted with `pdftotext` from the official PDF. Nothing was retyped or filled in from memory.
- Words that the book splits across lines were rejoined. "Three-Day" is the only one that keeps its hyphen.
- Paragraphs are separated by blank lines. In the Notice of Cancellation forms, each blank and caption (such as `/name of seller/` or `(Date)`) is on its own line. The book's horizontal layout isn't reproduced.
- A script compared every paragraph with the raw PDF text, ignoring only spaces, line breaks and hyphens. Every paragraph matched.
- `page` is the page number printed in the book. `pdf_page` is the page in the PDF file (printed page + 23).
- The outer quotation marks around notices are the statute quoting them. They are kept exactly as printed, so decide with counsel whether to show them.
- Odd printing is kept as it appears, for example ".REMEMBER" in the Mechanics Lien Warning and the unclosed "(Buyer's signature" in the cancellation form.

### Found (B&P text from the 2026 book)

| Item | Citation | Book page |
|---|---|---|
| Mechanics Lien Warning (full) | B&P 7159(e)(4) | 379–380 |
| Information about the Contractors State License Board (CSLB), at least 12-point | B&P 7159(e)(5) | 380 |
| Commercial General Liability Insurance (CGL) notice | B&P 7159(e)(1) | 378 |
| Workers' Compensation Insurance notice | B&P 7159(e)(2) | 378–379 |
| Extra / change-order work notice (described, not fixed wording) | B&P 7159(e)(3) | 379 |
| Three-Day Right to Cancel, at least 12-point bold | B&P 7159(e)(6)(B)(i) | 381 |
| Five-Day Right to Cancel for seniors (a rule to change "three"/"third" to "five"/"fifth"; no separate text is printed) | B&P 7159(e)(6)(B)(ii), (f) | 381, 385 |
| Format rules and attachment checkbox statements | B&P 7159(e)(6)(C)(i)–(v) | 381–382 |
| Notice of Cancellation form (three/five-day) | B&P 7159(e)(6)(C)(vi) | 382–383 |
| Seven-Day Right to Cancel (declared emergencies) and its form | B&P 7159(e)(7) | 383–384 |
| Minimum type size (10-point; 10-point bold headings) | B&P 7159(c)(2) | 375 |
| First-page Notice of Cancellation statements, including the AB 1327 email and phone items | B&P 7159(c)(3) | 375 |
| Performance and payment bond notice (described, not fixed wording) | B&P 7159(c)(6) | 376 |
| Subcontractor-use Yes/No checkbox and disclaimer | B&P 7159(c)(7) | 376 |
| Contract contents: "Home Improvement", "Contract Price", "Downpayment" and its notice, "Schedule of Progress Payments" and its notice, start and completion dates, "Note About Extra Work and Change Orders", with the type-size rules | B&P 7159(d)(1)–(13) | 376–378 |
| Downpayment limit, progress payments, bond exemption | B&P 7159.5(a)(1)–(8) | 387–388 |

Notes:

- 7159(c)(7) in the 2026 book is about whether a **subcontractor** will be used. There is no "subscription" checkbox.
- 7159.5(a)(3) and (a)(5) contain no required notice text. The matching notice is the downpayment statement in 7159(d)(8)(C).
- The Notice of Cancellation form as printed still says "mail or deliver … or send a telegram" and doesn't mention email. The email items are in 7159(c)(3)(B)(ii) and in the right-to-cancel notices ("emailing, mailing, faxing, or delivering").

### Not found (2026-11-26)

| Item | Why |
|---|---|
| Civil Code 1689.6 (when the right to cancel applies) | Not printed in the 2026 book, which only refers to Civil Code 1689.5–1689.14. leginfo.legislature.ca.gov returned HTTP 403 from this environment, and no other official .ca.gov copy was read. |
| Civil Code 1689.7(a)–(c) (home solicitation cancellation forms, including the senior five-day version) | Same as above. |
| Civil Code 1689.10 (refund within 10 days) | Same as above. |
| A separate statement about delivering the Notice of Cancellation electronically | None in the B&P sections in the book. The related email text found is listed above. |

The Civil Code sections need to be added from an official source, such as leginfo opened in a normal browser, and checked by counsel. A second attempt on 2026-12-04 was blocked the same way (see above).
