import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { readMessagePhotos } from "./message-media.ts";
import { OPT_OUT_CONFIRMATION, firstTextOptsIn, readOptOut } from "./messaging-rules.ts";

// Exercise the actual webhook with isolated database/carrier/model adapters.
// No real customer texts or appointments are created by this test.
const route = ts.transpileModule(
  readFileSync(new URL("../app/api/twilio/inbound/route.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

async function receive(
  body: string,
  consentError = false,
  media: Record<string, string> = {},
  customers = [{ id: "customer", phone: "+18055550100" }],
  preference = "changed",
) {
  const writes: { table: string; operation: string; value: Record<string, unknown> }[] = [];
  const intake: Record<string, unknown>[] = [];
  const database = {
    async rpc(name: string, args: Record<string, unknown>) {
      if (name === "find_sms_customers") return { data: customers, error: null };
      if (name === "record_inbound_sms_preference") {
        writes.push({ table: "sms_number_suppressions", operation: "rpc", value: args });
        return { data: preference, error: null };
      }
      throw new Error(`Unexpected RPC: ${name}`);
    },
    from(table: string) {
      const result = { data: table === "messaging_settings" ? { organization_id: "org" }
        : table === "customers" ? customers
        : table === "conversations" ? { id: "conversation" } : null,
        error: table === "messaging_consent" && consentError ? { message: "unavailable" } : null };
      const query = {
        select() { return query; }, eq() { return query; }, is() { return query; }, in() { return query; }, not() { return query; },
        order() { return query; }, limit() { return query; },
        maybeSingle: async () => result,
        single: async () => result,
        insert(value: Record<string, unknown>) { writes.push({ table, operation: "insert", value }); return query; },
        update(value: Record<string, unknown>) { writes.push({ table, operation: "update", value }); return query; },
        upsert(value: Record<string, unknown>) { writes.push({ table, operation: "upsert", value }); return query; },
        then(resolve: (value: typeof result) => unknown) { return Promise.resolve(result).then(resolve); },
      };
      return query;
    },
  };
  const exports: { POST?: (request: Request) => Promise<Response> } = {};
  runInNewContext(route, {
    exports, console,
    require(name: string) {
      if (name === "@/lib/message-media") return { readMessagePhotos };
      if (name === "next/server") return { NextResponse: Response };
      if (name === "@/lib/messaging-rules") return { phoneMatches: (a: string, b: string) => a === b, firstTextOptsIn, readOptOut, OPT_OUT_CONFIRMATION };
      if (name === "@/lib/supabase/admin") return { getSupabaseAdmin: () => database };
      if (name === "@/lib/sms-intake-runner") return { handleInboundText: async (input: Record<string, unknown>) => { intake.push(input); } };
      if (name === "@/lib/twilio") return { verifyTwilioSignature: () => true, isTwilioConfigured: () => true, twilioWebhookUrls: () => [] };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  const response = await exports.POST!(new Request("https://example.com/api/twilio/inbound", {
    method: "POST",
    body: new URLSearchParams({ From: "+18055550100", Body: body, MessageSid: "SM-test", MessagingServiceSid: "MG-test", ...media }),
  }));
  return { response, writes, intake };
}

for (const body of ["YES", "Yes", "yes", " Yes! "]) {
  test(`${JSON.stringify(body)} records consent and continues booking intake exactly once`, async () => {
    const { response, writes, intake } = await receive(body);
    assert.equal(response.status, 200);
    assert.equal(writes.filter((w) => w.table === "messaging_consent" && w.operation === "upsert").length, 1);
    assert.equal(writes.filter((w) => w.table === "messages" && w.value.body === body.trim()).length, 1);
    assert.equal(intake.length, 1);
    assert.equal(intake[0].body, body.trim());
    assert.equal(intake[0].conversationId, "conversation");
  });
}

for (const body of ["START", "UNSTOP"]) {
  test(`${body} remains a consent-only command`, async () => {
    const { response, writes, intake } = await receive(body);
    assert.equal(response.status, 200);
    assert.equal(writes.filter((w) => w.table === "messaging_consent").length, 1);
    assert.equal(intake.length, 0);
  });
}

for (const body of ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "REVOKE", "OPT OUT"]) {
  test(`${body} records the opt-out, reaches no intake, and leaves the reply to Twilio`, async () => {
    const { response, writes, intake } = await receive(body);
    assert.equal(response.status, 200);
    const optOuts = writes.filter((w) => w.table === "messaging_consent" && w.value.opted_out_at);
    assert.ok(optOuts.length >= 1);
    assert.ok(writes.filter((w) => w.table === "messaging_consent").every((w) => !w.value.opted_in_at), "an opt-out never writes an opt-in");
    assert.equal(intake.length, 0);
    assert.doesNotMatch(await response.text(), /<Message>/);
  });
}

test("a customer with no consent row who says stop in their own words is recorded and told once", async () => {
  const { response, writes, intake } = await receive("Please stop texting me");
  assert.equal(response.status, 200);
  // The update finds no row (none on file), so the opt-out is inserted.
  const consent = writes.filter((w) => w.table === "messaging_consent");
  assert.equal(consent.at(-1)?.operation, "upsert");
  assert.ok(consent.at(-1)?.value.opted_out_at);
  assert.equal(consent.at(-1)?.value.opt_out_source, "inbound_text");
  assert.match(String(consent.at(-1)?.value.opt_out_proof), /Please stop texting me/);
  assert.equal(intake.length, 0);
  assert.match(await response.text(), new RegExp(`<Message>${OPT_OUT_CONFIRMATION}</Message>`));
});

test("a wrong-number reply is recorded as such, so staff fix the customer's phone", async () => {
  const { writes, intake } = await receive("Sorry, wrong number", false, {}, [
    { id: "customer", phone: "+18055550100" },
    { id: "duplicate", phone: "+18055550100" },
  ]);
  const consent = writes.filter((w) => w.table === "messaging_consent");
  const optOuts = consent.filter((write) => write.operation === "upsert");
  assert.equal(optOuts.length, 1);
  assert.equal(optOuts[0].value.customer_id, "customer");
  assert.ok(optOuts[0].value.opted_out_at);
  assert.equal(consent.at(-1)?.value.opt_out_source, "wrong_number");
  assert.equal(intake.length, 0);
});

test("a stop that cannot be recorded is retried by Twilio", async () => {
  const { response } = await receive("remove me from your list", true);
  assert.equal(response.status, 500);
});

test("a failed YES consent write does not start booking intake", async () => {
  const { response, intake } = await receive("YES", true);
  assert.equal(response.status, 500);
  assert.equal(intake.length, 0);
});

test("ordinary appointment replies still reach intake", async () => {
  const { response, intake } = await receive("Wednesday morning works for me");
  assert.equal(response.status, 200);
  assert.equal(intake.length, 1);
});

test("a customer on file with no consent who texts first is recorded as opted in", async () => {
  const { response, writes } = await receive("Wednesday morning works for me");
  assert.equal(response.status, 200);
  const consent = writes.filter((w) => w.table === "messaging_consent");
  assert.equal(consent.length, 1);
  assert.equal(consent[0].operation, "upsert", "inserted only where no row exists, never overwriting one");
  assert.equal(consent[0].value.source, "inbound_text");
  assert.ok(consent[0].value.opted_in_at);
  assert.equal(consent[0].value.opted_out_at, null);
});

 test("photo-only MMS is saved and sent to intake", async () => {
  const account = "AC" + "a".repeat(32), message = "MM" + "b".repeat(32);
  const { writes, intake, response } = await receive("", false, { AccountSid: account, MessageSid: message, NumMedia: "1", MediaContentType0: "image/jpeg", MediaUrl0: `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages/${message}/Media/ME${"c".repeat(32)}` });
  assert.equal(response.status, 200);
  assert.equal((writes.find(w => w.table === "messages")!.value.media as unknown[]).length, 1);
  assert.equal(intake.length, 1);
  assert.match(String(intake[0].body), /attached 1 photo/);
 });

test("an unmatched revocation is recorded before a customer exists and a replay sends no confirmation", async () => {
  const first = await receive("Please stop texting me", false, {}, []);
  assert.equal(first.response.status, 200);
  assert.equal(first.writes[0]?.table, "sms_number_suppressions");
  assert.equal(first.writes[0]?.value.p_opted_out, true);
  assert.equal(first.writes.some((write) => write.table === "customers"), false);
  assert.match(await first.response.text(), /<Message>/);
  const replay = await receive("Please stop texting me", false, {}, [], "duplicate");
  assert.doesNotMatch(await replay.response.text(), /<Message>/);
});
