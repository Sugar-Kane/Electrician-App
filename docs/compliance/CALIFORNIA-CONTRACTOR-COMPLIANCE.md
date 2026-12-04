# California contractor compliance

Updated 2026-12-04. These are the California contractor rules in the app, with the status of each. Text sources: `compliance/legal-text/ca-home-improvement-2026.json` and `ca-bp-contractors-2026.json` (CSLB 2026 Law Book). The Civil Code text has not been read.

- **License (B&P 7028, 7031):** a lapsed license blocks new contracts, starting work and pay links, with no override. An invoice for work done while licensed still goes. Details on [COMPLIANCE-ARCHITECTURE.md](COMPLIANCE-ARCHITECTURE.md).
- **Home improvement contracts (7159):** every statutory notice is printed verbatim and checked by test, including the CGL and workers' compensation statements, start and completion dates, and the subcontractor disclaimer. Senior five-day variant.
- **Payments (7159.5):** downpayment capped at min(10%, $1,000). Progress payments only for work marked done. A credited diagnostic fee counts toward the cap. The job page shows the deposit still available.
- **Cancellation:** deadline computed in the business's time zone; customer cancels from their link; refunds tracked to 10 days. The blanket hold on work and payments during the period waits on Civ 1689.x.
- **Service and repair (7159.10–14):** text verified, not built. A prepaid diagnostic fee rules it out.
- **HIS salesperson (7152–7154):** text verified, not built.
- **Not built:** disaster seven-day notice (7159(e)(7)); lien releases (Civ 8132–8138, unread); emergency waiver (Civ 1689.13, unread).
