# AI Processing Disclosure (draft)

> **DRAFT FOR COUNSEL. NOT IN EFFECT.** Prepared 2026-12-04 by Volteira's developers with AI assistance. Nobody has approved this, and it must not be shown to customers or accepted until counsel has reviewed and published it. Citations marked [verify] have not been checked against the official text.

Volteira uses AI providers for some features. What is sent, and why:

| Feature | Provider | What is sent | Purpose |
|---|---|---|---|
| Reading inbound customer texts and booking requests | xAI (Grok) when configured, otherwise Anthropic (Claude) | The text conversation and the business's services and availability | Understand the request and draft a reply or booking |
| AI phone receptionist and website callbacks | xAI (voice) | The live call audio, the business's services and availability | Answer, book and take messages. Callers hear that the call may be recorded. |
| In-app assistant (office) | Anthropic (Claude) | The question and the job, customer or schedule details needed to answer | Help staff draft, find and do things, with confirmation before anything is sent or charged |
| Drafting scope, contract wording, materials lists, receipt reading, journal posts | Anthropic (Claude) | The job details or document needed for that task | Draft text for the contractor to review |

- **No model training** on the Contractor's data, under each provider's API terms [verify each provider's current terms].
- AI drafts are reviewed by a person before sending, except automated replies the Contractor turns on, which follow the same opt-out and compliance rules as every other message.
- AI features go through the same compliance checks as the rest of the app. They can't skip payment limits, contract notices or opt-outs.
