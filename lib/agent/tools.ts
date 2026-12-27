import type { z } from "zod";

export type Permission = "deny" | "allow" | "require-approval";
export type ToolResult<T> = { ok: true; value: T } | { ok: false; reason: "invalid" | "denied" | "failed" };
export type Actor = { userId: string; workspaceId: string };
export interface ToolDefinition<T, R> {
  name: string;
  description: string;
  arguments: z.ZodType<T>;
  approval: "always" | "policy";
  policy(actor: Actor, args: T): Promise<Permission>;
  execute(actor: Actor, args: T, signal: AbortSignal): Promise<ToolResult<R>>;
}

// Only validated arguments and a policy decision can leave this registry.
// No execution path is exposed to the chat model in Phase 2.
export class ToolRegistry {
  private entries = new Map<string, (actor: Actor, raw: unknown) => Promise<Permission>>();
  register<T, R>(tool: ToolDefinition<T, R>) {
    if (this.entries.has(tool.name)) throw new Error("Duplicate tool");
    this.entries.set(tool.name, async (actor, raw) => {
      const args = tool.arguments.safeParse(raw);
      if (!args.success) return "deny";
      const decision = await tool.policy(actor, args.data);
      return decision === "allow" && tool.approval === "always" ? "require-approval" : decision;
    });
  }
  async check(name: string, actor: Actor, raw: unknown): Promise<Permission> {
    return this.entries.get(name)?.(actor, raw) ?? "deny";
  }
}
