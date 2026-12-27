import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import Groq from "groq-sdk";
import { z } from "zod";
import { chatRequest } from "../lib/chat-request.ts";
import { context } from "../lib/chat.ts";
import { groqProvider } from "../lib/agent/groq.ts";
import { Failure, runAgent } from "../lib/agent/orchestrator.ts";
import { ToolRegistry } from "../lib/agent/tools.ts";

const models = { primary: "primary", fallback: "fallback" };
const turns = [{ role: "user", content: "hello" }];
const run = (provider, signal = new AbortController().signal, timeout) =>
  Array.fromAsync(runAgent(provider, models, turns, signal, timeout));
function mock(statuses, retry, code) {
  const calls = [];
  const provider = groqProvider(new Groq({
    apiKey: "test-only", maxRetries: 0, logLevel: "off",
    fetch: async (_, init) => {
      const body = JSON.parse(init.body);
      calls.push(body.model);
      assert.equal(body.include_reasoning, false);
      assert.equal(body.messages[0].role, "system");
      const status = statuses.shift();
      if (status !== 200) return Response.json({ error: { message: "private details", code } },
        { status, headers: retry ? { "Retry-After": retry } : {} });
      const events = [{delta:{reasoning:"private"}},{delta:{content:"OK"},finish_reason:"stop"}];
      return new Response(events.map(choice => "data: " + JSON.stringify({choices:[choice]}) + "\n\n").join(""),
        { headers: { "content-type": "text/event-stream" } });
    },
  }));
  return { calls, provider };
}
for (const status of [429, 503, 408]) test("fallback on " + status, async () => {
  const { calls, provider } = mock([status, 200], "0.5");
  const start = performance.now();
  assert.deepEqual(await run(provider), ["OK"]);
  assert.ok(performance.now() - start >= 490);
  assert.deepEqual(calls, ["primary","fallback"]);
});
for (const status of [400,401,403,404,422]) test("no fallback on " + status, async () => {
  const { calls, provider } = mock([status, 200]);
  await assert.rejects(run(provider), Failure);
  assert.deepEqual(calls, ["primary"]);
});
test("do not retry before long rate limit expires", async () => {
  const { calls, provider } = mock([429,200],"60");
  await assert.rejects(run(provider), /limited/);
  assert.equal(calls.length, 1);
});
test("both unavailable", async () => {
  const { calls, provider } = mock([503,502]);
  await assert.rejects(run(provider), /unavailable/);
  assert.equal(calls.length, 2);
});
test("partial stream never repeats", async () => {
  let calls = 0;
  const result = runAgent({ async *stream() { calls++; yield "one"; throw new Failure("unavailable"); } },
    models, turns, new AbortController().signal);
  assert.equal((await result.next()).value, "one");
  await assert.rejects(result.next(), /unavailable/);
  assert.equal(calls, 1);
});
test("deadline falls back", async () => {
  const provider = { async *stream(model, prompt, turns, signal) {
    if (model === "primary") await wait(1000, undefined, { signal });
    yield model;
  }};
  assert.deepEqual(await run(provider, undefined, 30), ["fallback"]);
});
test("cancel stops stream and prevents fallback", async () => {
  const c = new AbortController();
  const result = run({ async *stream(model, prompt, turns, signal) {
    await wait(1000, undefined, { signal }); yield model;
  }}, c.signal);
  c.abort();
  await assert.rejects(result, { name: "AbortError" });
});
test("limit output and context", async () => {
  await assert.rejects(run({ async *stream(){yield "a".repeat(12001);} }), /truncated/);
  assert.deepEqual(context([...turns,{role:"assistant",content:"reply"}, ...turns], 10),turns);
});
test("deny unknown tools, validate arguments and require approval",async () => {
  const registry = new ToolRegistry();
  const actor = { userId:"test", workspaceId:"test" };
  assert.equal(await registry.check("missing", actor, {}), "deny");
  registry.register({ name:"example", arguments:z.object({ id:z.number() }), policy:async () => "allow", approval:"always" });
  assert.equal(await registry.check("example", actor, {}), "deny");
  assert.equal(await registry.check("example", actor, {id:1}), "require-approval");
});
test("validate turn IDs, question length and reject client history", () => {
  const request = {workspaceId:crypto.randomUUID(), conversationId:crypto.randomUUID(), turnId:crypto.randomUUID(), question:"Hello"};
  assert.ok(chatRequest.safeParse(request).success);
  for (const change of [{question:" "},{question:"x".repeat(6001)},{turnId:"bad"},{messages:turns}]) {
    assert.ok(!chatRequest.safeParse({...request,...change}).success);
  }
});
test("a policy refusal never falls back even on a server error", async () => {
  const { calls, provider } = mock([500,200], undefined, "content_filter");
  await assert.rejects(run(provider), /blocked/);
  assert.deepEqual(calls, ["primary"]);
});
test("explicit temporary model outage", async () => {
  const { calls, provider } = mock([400,200], undefined, "model_unavailable");
  assert.deepEqual(await run(provider), ["OK"]);
  assert.equal(calls.length, 2);
});
