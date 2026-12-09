# Security Addendum (draft)

> **DRAFT FOR COUNSEL. NOT IN EFFECT.** Prepared 2026-12-04 by Volteira's developers with AI assistance. Nobody has approved this, and it must not be shown to customers or accepted until counsel has reviewed and published it. Citations marked [verify] have not been checked against the official text.

This describes measures in place today, so the Contractor can rely on accurate statements.

- **Tenant isolation:** every business's records are separated by row-level security in the database. Each table that holds business data checks the signed-in person's membership.
- **Encryption:** in transit (HTTPS) and at rest (hosting providers' storage encryption). Synced documents use an additional application key.
- **Sign-in:** two-step sign-in is available to everyone and recommended for owners, administrators and Volteira staff. Anyone who turns it on enters their code before money and admin actions.
- **Payments:** card details are entered only into Stripe's hosted pages and are never stored by Volteira.
- **Webhooks:** Stripe and Twilio messages are verified by signature before they're acted on.
- **Records:** signed contracts and financial records can't be deleted during their retention period or under a legal hold.
- **Staff access:** Volteira support access is limited to named platform staff, and opening a business's records is logged.
- **Incidents:** handled under Volteira's incident response plan, with tracked notification deadlines.

[Counsel/engineering to add: backup and recovery targets, penetration testing cadence, vulnerability disclosure contact.]
