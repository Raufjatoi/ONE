import {z} from "zod";
import {limits} from "./chat.ts";

export const chatRequest = z.object({
  workspaceId:z.uuid(), conversationId:z.uuid(), turnId:z.uuid(),
  question:z.string().trim().min(1).max(limits.input),
}).strict();
