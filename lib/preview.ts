export type Module = "assistant" | import("./crm/types").Section | "inventory" | "activity" | "settings";
export type Message = { id: string; role: "user" | "assistant"; text: string; createdAt: number; preview?: boolean; incomplete?: boolean; status?: string; model?: string };
export type Conversation = { id: string; title: string; messages: Message[]; updatedAt: number };

export const prompts = [
  { title: "Check stock levels", detail: "Show items running low", query: "Which products are running low on stock?", icon: "inventory" },
  { title: "Explore customers", detail: "Find a customer's history", query: "Show me a customer's recent order history.", icon: "customers" },
  { title: "Review orders", detail: "See recent business activity", query: "Show me today's orders.", icon: "orders" },
] as const;

export const moduleInfo = {
  inventory: { name: "Inventory", description: "Products, stock levels and availability.", columns: ["Product", "SKU", "Available", "Warehouse", "Status"], empty: "No products yet", note: "Inventory records will appear here once the database is connected." },
  activity: { name: "Activity", description: "A record of agent requests and tool execution.", columns: ["Event", "Tool", "User", "Time", "Status"], empty: "No recorded actions", note: "Agent tool calls and audit events will appear here after the backend is connected." }
} as const;

export function createConversation(): Conversation {
  return { id: crypto.randomUUID(), title: "New conversation", messages: [], updatedAt: Date.now() };
}

