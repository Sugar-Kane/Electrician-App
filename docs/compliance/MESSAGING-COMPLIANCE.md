# Messaging compliance (texts and AI calls)

Updated 2026-12-04. This describes what the code does. It is not legal advice and does not certify compliance. Federal text is quoted from `compliance/legal-text/federal-2026.json`, which comes from eCFR as of 2026-12-02. California Penal Code text could not be read (leginfo returned a bot check), so the recording items below are for counsel.

## One gate for every text

Every text to a customer goes through `sendSms` in `src/lib/twilio.ts`. That covers the screen, automatic reminders, the assistant, ChatGPT (MCP) and background workers. `postSms`, which actually calls Twilio, is private to that file. `sendSms` asks the compliance engine (`evaluate("send_text")`, rule US-TCPA-REVOCATION), and the engine blocks when:

1. **this customer record holds an opt-out** with no later START (`textRefusal`); or
2. **the same phone number is opted out on any other customer record** in the business (`numberRefusal`, added 2026-12-04). This catches duplicate records, a lead created from a text, and a second job under another name. A "wrong number" row is the exception: it stops texts only to its own record.

Texts to the business's own alert number go through `sendOwnerSms`. That function only sends to the number stored in the business's settings.

## Revocation (47 CFR 64.1200(a)(10))

| Situation | What happens | Where |
|---|---|---|
| A reply word: stop, quit, end, revoke, opt out, cancel, unsubscribe, stopall, or Spanish alto, parar, pare, basta, baja | Opted out immediately, on every record with that number. Twilio sends its own confirmation for the keywords it handles; Volteira sends none, so there is no duplicate. | `readOptOut`, inbound route |
| The customer's own words ("please stop texting me", "remove me from your list", "no me envíen mensajes") | Opted out immediately on every record with that number. One neutral confirmation goes back in the reply: "You won't get any more texts from us. Reply START if you change your mind." | same |
| "Wrong number" / "número equivocado" | Opted out as `wrong_number`. The customer card says "Wrong number … Update their phone number." A START from that phone does not turn that customer's texts back on. | same, customer card |
| Asked by phone, in person, by letter or by email | Any team member records it in one step on the customer card. Only the customer can undo it, by texting START (a database guard enforces this). | `recordStaffOptOut`, `private.guard_consent_opt_out` |
| Twilio refuses a send (error 21610) | Recorded as a carrier opt-out | messages actions, automatic messages, customer text |
| START, UNSTOP or YES | Restores **transactional** texts on every record with that number, except records stopped as a wrong number. It never grants marketing consent. | inbound route |

The rule lets a caller designate an "exclusive means" of revoking. Volteira designates none and honors every reasonable means. That is a product choice, stricter than the minimum.

## Consent categories

`messaging_consent.scope` has two values, `transactional` (service texts) and `marketing`. Volteira sends no marketing texts today, so nothing reads or writes `marketing`. Before any marketing sending is built, it needs its own consent capture, which must not be a condition of service.

**Consent before the first service text is not required today.** That was the owner's decision on 2026-12-04, kept for counsel as compliance item FED-002-001. Consent is recorded with its source when a customer:
- books online (with the consent text version);
- texts the business first;
- asks for a callback; or
- is given a phone number by the office (recorded as `admin`).

**Not built: email fallback.** When a text is refused, the screen says why ("Email them instead, or call"). Nothing switches to email automatically yet.

## AI phone calls

| Item | Today | Counsel question |
|---|---|---|
| Recording notice, inbound AI receptionist | The first words spoken are the recording notice. A test enforces this (`grok-voice.test.ts`: "every caller is told the call may be recorded, in the first thing said"). | Recording starts when the call is answered, a moment before the notice finishes. Is notice at the start of the call sufficient under Penal 632/632.7 (text not read), or should recording start only after the notice? |
| Website callback (outbound AI call) | Placed only after the person asks for a call on the website form. Opens with "This call may be recorded." | 47 CFR 64.1200(a)(1)–(2) (artificial voice to a wireless number) requires prior express consent. Is the website request, with its disclosure, sufficient consent for an AI voice call? |
| Transcripts | Kept with the call record and visible to the business | Retention period, to be set in PR 5 |

## Tests

- **CT-SMS-002:** every way of asking to stop is honored, and ordinary job talk is not read as an opt-out.
- **CT-SMS-003:** a stopped number is not texted on any record; a wrong number blocks only its own record; the engine blocks the text.
- **Webhook tests** (`sms-confirmation-webhook.test.ts`):
  - opt-outs are recorded before anything else;
  - a failed write returns 500 so Twilio retries;
  - a wrong-number reply is recorded as such;
  - START stays consent-only.
