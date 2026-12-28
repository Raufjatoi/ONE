import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {orderStates, priorities, stages, type Snapshot} from "./types";

const text = (max:number) => z.string().trim().min(1).max(max);
const optional = (max:number) => z.string().trim().max(max).nullable();
const id = z.string().guid();
const fields = {
  id:id.optional(), company:optional(140), email:z.email().max(254).nullable(),
  phone:optional(40).refine(value=>value===null || /^[+() .\d-]+$/.test(value) && /^\d{5,20}$/.test(value.replace(/\D/g,"")),"Enter a phone number with 5–20 digits."),
};
const value = z.number().nonnegative().max(999999999.99).multipleOf(.01);
const taskStatus=z.enum(["Pending","Completed"]);
const change = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("customer"),...fields,full_name:text(120),address:optional(500),notes:optional(4000),status:z.enum(["Active","Archived"])}),
  z.strictObject({action:z.literal("lead"),...fields,name:text(120),source:optional(100),assigned_user:id.nullable(),stage:z.enum(stages),estimated_value:value}),
  z.strictObject({action:z.literal("convert"),id}),
  z.strictObject({action:z.literal("stage"),id,stage:z.enum(stages)}),
  z.strictObject({action:z.literal("order"),customer_id:id,currency:z.string().regex(/^[A-Z]{3}$/),notes:optional(4000),
    items:z.array(z.strictObject({product_name:text(180),sku:text(64),quantity:z.int().min(1).max(10000),unit_price:value})).min(1).max(50)}),
  z.strictObject({action:z.literal("order_status"),id,status:z.enum(orderStates)}),
  z.strictObject({action:z.literal("task"),id:id.optional(),title:text(160),description:optional(4000),status:taskStatus,priority:z.enum(priorities),
    due_date:z.iso.date().nullable(),assigned_user:id.nullable(),customer_id:id.nullable(),lead_id:id.nullable()})
    .refine(t=>!(t.customer_id && t.lead_id),"Choose one customer or lead."),
  z.strictObject({action:z.literal("task_status"),id,status:taskStatus}),
]);
export type Change = z.infer<typeof change>;
export const requestSchema=z.strictObject({workspaceId:id,change:change.optional()});

// The caller supplies a request-scoped Supabase client. Database permissions always apply.
export async function loadCRM(client:SupabaseClient, workspaceId:string):Promise<Snapshot>{
  const {data,error}=await client.rpc("crm_snapshot",{wid:workspaceId});
  if(error) throw error;
  return data;
}
export async function saveCRM(client:SupabaseClient, workspaceId:string, command:Change):Promise<string>{
  const {data,error}=await client.rpc("crm_save",{wid:workspaceId,change:change.parse(command)});
  if(error) throw error;
  return data;
}
