import type { Message } from "./preview";

const errors: Record<string, string> = {
  database: "History could not be saved. Check the workspace and retry.",
  session: "Your session expired. Sign in again.",
  denied: "You no longer have access to this conversation.",
  busy: "This conversation already has a response in progress. Try again shortly.",
  configuration: "ONE needs a valid server configuration. Check the Groq settings.",
  limited: "ONE is busy. Please try again in a little while.",
  timeout: "The response timed out. Please try again.",
  invalid: "This request could not be processed. Try a shorter or different question.",
  blocked: "ONE could not answer this request.",
  truncated: "Response limit reached. Try a narrower question.",
  unavailable: "The connection was interrupted. Please try again.",
};

export async function streamReply(workspaceId: string, conversationId: string, message: Message, signal: AbortSignal, append: (chunk: string) => void) {
  const response = await fetch("/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workspaceId, conversationId, turnId: message.id, question: message.text }), signal,
  });
  if (!response.body) return errors.unavailable;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += value ?? "";
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      if (done && buffer) lines.push(buffer);
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) return Object.hasOwn(errors, event.error) ? errors[event.error] : errors.unavailable;
        if (event.done) return null;
        if (typeof event.text === "string") append(event.text);
      }
      if (done) return errors.unavailable;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
