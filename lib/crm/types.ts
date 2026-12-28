export const stages = ["New","Contacted","Qualified","Won","Lost"] as const;
export const orderStates = ["Pending","Processing","Completed","Cancelled"] as const;
export const priorities = ["Low","Normal","High"] as const;
export const sections = ["overview","customers","leads","orders","tasks"] as const;
export type Section = typeof sections[number];
export type Stage = typeof stages[number];
type Row = { id:string; created_at:string; updated_at:string; is_demo:boolean };
type Contact = { email:string|null; phone:string|null; company:string|null };
export type Customer = Row & Contact & {
  full_name:string; address:string|null; notes:string|null; status:"Active"|"Archived";
};
export type Lead = Row & Contact & {
  name:string; source:string|null; assigned_user:string|null; stage:Stage;
  estimated_value:number; customer_id:string|null;
};
export type Line = { product_name:string; sku:string; quantity:number; unit_price:number };
export type Order = Row & {
  order_number:string; currency:string; status:typeof orderStates[number]; customer_id:string;
  notes:string|null; total_amount:number; items:(Line & {id:string; subtotal:number})[];
};
export type Task = Row & {
  title:string; description:string|null; due_date:string|null; assigned_user:string|null;
  priority:typeof priorities[number]; status:"Pending"|"Completed"; lead_id:string|null; customer_id:string|null;
};
export type Snapshot = {
  workspaces:{id:string;name:string}[];
  role:"owner"|"admin"|"staff"|"viewer"; members:{id:string;name:string}[];
  customers:Customer[]; leads:Lead[]; orders:Order[]; tasks:Task[];
};
export type { Change } from "./service";
