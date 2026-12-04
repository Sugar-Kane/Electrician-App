# AI data-flow inventory

Updated 2026-12-04. What each AI feature sends, where it goes, and what limits it.

| Feature | Provider and module | Data sent | Tenant scope | Who authorizes it | Limits |
|---|---|---|---|---|---|
| Inbound text intake | xAI `xai-text.ts` if `XAI_API_KEY`, else Anthropic `claude.ts` (`sms-intake-runner.ts`) | The conversation; the business's services, prices and open slots | One business, from the Messaging Service the text arrived on | The business turning on texting | Forced single tool call, no agent loop; replies go through `sendSms`, so opt-outs apply |
| Phone receptionist and website callbacks | xAI `grok-voice.ts`, `api/twilio/voice`, `website-callback` | Live audio; services and availability | One business, from the number called | The business turning it on; callers told the call may be recorded | Recording timing is a counsel question (MESSAGING-COMPLIANCE.md) |
| In-app assistant | Anthropic `assistant/agent-actions.ts`, `assistant-handlers.ts` | The staff question; records needed to answer | The signed-in person's business, through their session | Staff using it | Money and sending actions need confirmation (`assistant-confirmed.ts`) and go through the compliance engine |
| Scope, contract wording, materials, receipts, journal | Anthropic (`scope-actions.ts`, `contract-actions.ts`, `materials-chat`, `receipt-actions.ts`, `journal-writer.ts`) | The job or document needed for that task | The signed-in person's business | Staff pressing the button | Drafts only; statutory notices are fixed text the AI can't change |
| ChatGPT (MCP) | The contractor's own ChatGPT, through `mcp-dispatch.ts` | Whatever the tool call returns | The connected business only | The owner connecting it | Same server functions as the app, so the same compliance checks |

**Open items:**
- Confirm each provider's retention and no-training terms for API data.
- Decide how long transcripts and recordings are kept (retention, PR 5 follow-up).
