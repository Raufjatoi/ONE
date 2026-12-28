import { setTimeout as wait } from "node:timers/promises";

// Loaded only in the test server process. Never send browser test messages to a real service.
const original = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url.url ?? url).startsWith("https://api.groq.com/")) return original(url, options);
  const { messages } = JSON.parse(options.body);
  const question = messages.at(-1).content;
  const signal = options.signal;
  if (question === "Force failure") return Response.json({ error: "private detail" }, { status: 503 });
  const answer = question === "Next question"
    ? (messages.at(-2)?.content.includes("Test answer") ? "Context preserved" : "Context missing")
    : "Test answer for **" + question + "**.\n\n- First\n- Second\n\n|Item|Status|\n|---|---|\n|Test|Ready|\n\n~~~js\nconst a = 1;\n~~~\n\n<script>alert(1)</script> ![blocked](https://invalid.test/pixel)";
  await wait(650, undefined, { signal });
  return new Response(new ReadableStream({
    async start(controller) {
      const send = event => controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(event) + "\n\n"));
      try {
        for (let i = 0; i < answer.length; i += 10) {
          send({ choices: [{ delta: { content: answer.slice(i, i+10), reasoning: "hidden test data" } }] });
          await wait(question === "Next question" ? 800 : question.startsWith("Which products") ? 190 : 110, undefined, { signal });
        }
        send({ choices: [{ delta: {}, finish_reason: "stop" }] });
        controller.close();
      } catch { controller.close(); }
    },
  }), { headers: { "content-type": "text/event-stream" } });
};

