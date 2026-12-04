# User experience review

Updated 2026-12-04.

**How this was checked:**
- Click counts come from reading the code paths. They were not measured with a live account. The preview needs a login, and this environment has no database.
- The new job status line was rendered with sample data and screenshotted at 390×844, 820×1180 and 1440×900. It had no horizontal overflow, and its only small tap target was the Next.js development badge.
- The other new screens were checked by build, type check and lint only:
  - Settings → Records and legal holds;
  - Settings → Volteira agreements;
  - the customer document links;
  - the erase control;
  - the incident console.

**What still needs a person:** please click through them on the preview at phone size.

## What changed for the electrician

| Task | Before | After |
|---|---|---|
| Knowing what a job needs next | Read the contract card, payment plan and change orders separately | One line at the top of the job, with "Why?" when wanted (no extra clicks to see it) |
| Lapsed license | A banner, then "acknowledge" to keep billing for 7 days | A banner and a plain block on new contracts, work and pay links; invoices for finished work still go (one fewer step; no override to manage) |
| Customer texts STOP on one record, then the office texts them from a duplicate record | Text went out | Refused with the reason. Nothing for the electrician to do. |
| "Wrong number" reply | Recorded as a plain opt-out | The customer card says "Wrong number… Update their phone number" |
| Customer asks to delete their data | Not possible in the app | Customer page → one disclosure, type ERASE, done |
| Dispute or claim | No way to protect records | Settings → Records → place a hold (job number or whole business) |
| License number at setup | Entered later in Settings | Optional field during onboarding |

## What changed for the customer

| Task | Before | After |
|---|---|---|
| Finding the contract from a pay or invoice link | Search texts or emails for the other link | "Your documents for this job" on every link: one tap |
| Cancelling while it's allowed | Only from the contract link | A "Cancel this contract" link on the estimate, pay and invoice pages, straight to the cancel form |

## Not yet simplified
- **Automatic contract classification.** The office still picks the contract type.
- **One combined customer page.** The owner chose cross-links for now.
- **Delivery evidence on signing.** Not yet recorded.
