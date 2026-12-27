import { serverClient } from "@/lib/supabase/server";
import { chatRequest } from "@/lib/chat-request";
import { context, type Turn } from "../../../lib/chat.ts";
import { configure } from "../../../lib/agent/groq.ts";
import { Failure, runAgent } from "../../../lib/agent/orchestrator.ts";

export const runtime = "nodejs";
async function read(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Failure("invalid");
  let bytes = 0, text = "";
  const decoder = new TextDecoder();
  const timeout = setTimeout(() => { void reader.cancel(); }, 10000);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 150000) {
        void reader.cancel();
        throw new Failure("invalid");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally { clearTimeout(timeout); }
  return chatRequest.parse(JSON.parse(text + decoder.decode()));
}

let active = 0;
export async function POST(request: Request) {
  const reject = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "private, no-store" } });
  const client = await serverClient();
  if (!client) return reject(503, "database");
  const { data: {user}, error: authError } = await client.auth.getUser();
  if (authError || !user) return reject(401, "session");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      request.headers.get("sec-fetch-site") === "cross-site") return reject(400, "invalid");
  if (active >= 4) return reject(429, "limited");
  active++;
  let payload;
  try { payload = await read(request); }
  catch { active--; return reject(400, "invalid"); }
  let agent;
  try { agent = configure(); }
  catch { active--; return reject(503, "configuration"); }
  // one_begin locks the chat and checks auth.uid(), membership and ownership under RLS.
  const { workspaceId: wid, conversationId: cid, turnId: tid, question } = payload;
  const attempt = crypto.randomUUID();
  const {data, error} = await client.rpc("one_begin", {wid, cid, tid, question, attempt});
  if (error || !Array.isArray(data) || !data.length) {
    active--;
    if (error?.code === "55P03") return reject(409, "busy");
    return error?.code === "42501" ? reject(403,"denied") : reject(503,"database");
  }
  const cancel = new AbortController();
  const signal = AbortSignal.any([request.signal, cancel.signal]);
  const turns = context(data as Turn[], agent.budget);
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      function send(event: object) {
        if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      let answer = "", model = "", problem = "";
      try {
        try {
          for await (const text of runAgent(agent.provider, agent.models, turns, signal, 30000, name => {model = name;})) {
            answer += text;
            send({ text });
          }
        } catch (error) {
          problem = error instanceof Failure ? error.reason : "unavailable";
        }
        const outcome = signal.aborted ? "interrupted" : problem ? "failed" : "complete";
        const saved = await client.rpc("one_finish", {cid, attempt, answer, used_model:model || null, outcome});
        if (saved.error || !saved.data) problem = "database";
        send(problem ? {error:problem} : {done:true});
      } catch {
        send({error:"database"});
      } finally {
        active--;
        if (!cancel.signal.aborted) controller.close();
      }
    },
    cancel() { cancel.abort(); },
  });
  return new Response(body, { headers: {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
  } });
}
