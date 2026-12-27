import Groq from "groq-sdk";
import { z } from "zod";
import { Failure, type Provider } from "./orchestrator.ts";

const model = z.string().regex(/^[\w./-]{1,100}$/);
const config = z.object({
  GROQ_API_KEY: z.string().trim().min(20),
  GROQ_PRIMARY_MODEL: model,
  GROQ_FALLBACK_MODEL: model,
  ONE_CONTEXT_CHARS: z.coerce.number().int().min(6000).max(24000).default(24000),
}).refine(env => env.GROQ_PRIMARY_MODEL !== env.GROQ_FALLBACK_MODEL);

export function configure() {
  const result = config.safeParse(process.env);
  if (!result.success) throw new Failure("configuration");
  const env = result.data;
  const client = new Groq({ apiKey: env.GROQ_API_KEY, maxRetries: 0, logLevel: "off",
    baseURL: "https://api.groq.com" });
  return {
    models: { primary: env.GROQ_PRIMARY_MODEL, fallback: env.GROQ_FALLBACK_MODEL },
    budget: env.ONE_CONTEXT_CHARS,
    provider: groqProvider(client),
  };
}

function retryDelay(headers?: Headers) {
  const retry = headers?.get("retry-after");
  if (!retry) return 0;
  const ms = Number.isFinite(Number(retry)) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
  return Math.max(0, ms || 0);
}

export function groqProvider(client: Groq): Provider {
  return {
    async *stream(model, prompt, turns, signal) {
      try {
        const stream = await client.chat.completions.create({
          model, messages: [{ role: "system", content: prompt }, ...turns],
          stream: true, include_reasoning: false, max_completion_tokens: 3072,
        }, { signal });
        let completed = false;
        for await (const chunk of stream) {
          const choice = chunk.choices?.[0];
          if (!choice) continue;
          if (choice.delta?.content) yield choice.delta.content;
          if (choice.finish_reason === "length") throw new Failure("truncated");
          if (choice.finish_reason && choice.finish_reason !== "stop") throw new Failure("blocked");
          if (choice.finish_reason === "stop") completed = true;
        }
        if (!completed) throw new Failure("unavailable");
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof Failure) throw error;
        if (error instanceof Groq.APIConnectionTimeoutError) throw new Failure("timeout");
        if (error instanceof Groq.APIConnectionError) throw new Failure("unavailable");
        if (error instanceof Groq.APIError) {
          const wait = retryDelay(error.headers);
          const body = error.error as { error?: { code?: string }; code?: string } | undefined;
          const code = body?.error?.code ?? body?.code ?? "";
          if (/safety|content_filter|policy|moderation/.test(code)) throw new Failure("blocked");
          if (error.status === 401 || error.status === 403) throw new Failure("configuration");
          if (code === "model_unavailable" || code === "model_overloaded") throw new Failure("unavailable", wait);
          if (error.status === 429) throw new Failure("limited", wait);
          if (error.status === 408) throw new Failure("timeout", wait);
          if (error.status && error.status >= 500) throw new Failure("unavailable", wait);
        }
        throw new Failure("invalid");
      }
    },
  };
}

