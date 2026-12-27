import { setTimeout as delay } from "node:timers/promises";
import { limits, type Turn } from "../chat.ts";
import { systemPrompt } from "./prompt.ts";

export interface Provider {
  stream(model: string, prompt: string, turns: Turn[], signal: AbortSignal): AsyncIterable<string>;
}
export type Models = { primary: string; fallback: string };
type Reason = "limited" | "unavailable" | "timeout" | "invalid" | "configuration" | "blocked" | "truncated";
export class Failure extends Error {
  reason: Reason;
  retryMs: number;
  constructor(reason: Reason, retryMs = 0) {
    super(reason);
    this.reason = reason;
    this.retryMs = retryMs;
  }
}

export async function* runAgent(provider: Provider, models: Models, turns: Turn[], signal: AbortSignal,
  timeoutMs = 30000, onModel?: (model: string) => void) {
  const requestId = crypto.randomUUID();
  let fallbackReason: Reason | undefined;
  let written = 0;
  for (const model of [models.primary, models.fallback]) {
    signal.throwIfAborted();
    onModel?.(model);
    const deadline = AbortSignal.timeout(timeoutMs);
    const attempt = AbortSignal.any([deadline, signal]);
    let outcome = "cancelled";
    try {
      for await (const text of provider.stream(model, systemPrompt, turns, attempt)) {
        attempt.throwIfAborted();
        if (!text) continue;
        if (written + text.length > limits.output) throw new Failure("truncated");
        written += text.length;
        yield text;
      }
      attempt.throwIfAborted();
      if (!written) throw new Failure("unavailable");
      outcome = "complete";
      return;
    } catch (error) {
      signal.throwIfAborted();
      const failure = deadline.aborted ? new Failure("timeout")
        : error instanceof Failure ? error : new Failure("invalid");
      outcome = failure.reason;
      if (written || fallbackReason || !["limited", "timeout", "unavailable"].includes(failure.reason)
          || failure.retryMs > 10000) throw failure;
      fallbackReason = failure.reason;
      await delay(Math.max(failure.retryMs, 300 + Math.random() * 200), undefined, { signal });
    } finally {
      console.info("one.chat", { requestId, model, outcome, fallbackReason: model === models.fallback ? fallbackReason : undefined });
    }
  }
}
