import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conversation } from "./preview";

export type Home = {
  name: string; business: string; workspaceId: string; role: string; chats: Conversation[];
};

// This is a read-only bridge. Older chats stay on the device until explicitly copied.
export function legacyChats(): Conversation[] {
  const chats = JSON.parse(localStorage.getItem("one.workspace.conversations.v1") || "[]");
  if (!Array.isArray(chats)) return [];
  return chats.filter(c => typeof c?.id === "string" && typeof c.title === "string" &&
    Array.isArray(c.messages) && c.messages.every((m: Conversation["messages"][number]) =>
      typeof m?.id === "string" && typeof m.text === "string" && ["user", "assistant"].includes(m.role)));
}

export function historyStore(client: SupabaseClient, workspaceId: string) {
  return {
    async manage(id: string, title: string | null) {
      const {data,error} = await client.rpc("one_manage", {cid:id, new_title:title});
      return !error && data === true;
    },
    async import(chat: Conversation) {
      const {data,error} = await client.rpc("one_import", {wid:workspaceId, chat});
      if (error) throw error;
      return data === true;
    },
  };
}
