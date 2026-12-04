# Subprocessor inventory

Updated 2026-12-04, from the services the code calls and the environment variables in `.env.example`. The customer-facing list is the draft `docs/legal/drafts/SUBPROCESSORS.md`; keep the two in step. Check locations and each provider's data-use terms before publishing.

| Provider | Used for | Code | Customer personal information |
|---|---|---|---|
| Supabase | Database, sign-in, storage | `src/lib/supabase/*` | Yes, everything |
| Vercel | Hosting; Blob for Volteira's own site videos | deployment; `src/lib/site-video-data.ts` | In transit; Blob holds no customer data |
| Stripe | Payments, Connect | `src/lib/stripe*.ts` | Payer details |
| Twilio | Texts, calls, recordings | `src/lib/twilio.ts`, `src/app/api/twilio/*` | Phone numbers, messages, call audio |
| Resend | Email | email senders | Email addresses, content |
| Anthropic | Claude: text intake fallback, assistant, drafting, receipts, journal | `src/lib/claude.ts`, `src/app/assistant/agent-actions.ts`, others | Text and job details per task |
| xAI | Grok: text intake, voice receptionist, callbacks | `src/lib/xai-text.ts`, `src/lib/grok-voice.ts` | Texts, live call audio |
| Google | Maps and address lookup; Calendar and Drive sync when connected | `GOOGLE_*` | Addresses; synced events and documents |
| Lowe's, The Home Depot | Product catalog | `LOWES_*`, `HOME_DEPOT_*` | None |

ChatGPT (MCP) is a client the contractor chooses to connect, not a Volteira subprocessor. Data reaches it only when the contractor's own ChatGPT asks for it.
