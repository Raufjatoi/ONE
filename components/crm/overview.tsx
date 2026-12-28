import {stages,type Section,type Snapshot,type Customer,type Lead,type Order,type Task} from "@/lib/crm/types";

export type Panel =
  | {kind:"customer";row?:Customer}
  | {kind:"details";row:Customer}
  | {kind:"lead";row?:Lead}
  | {kind:"order";row?:Order;customer?:string}
  | {kind:"task";row?:Task;customer?:string};
export type Open = (panel:Panel)=>void;
export const labels = {overview:"CRM overview",customers:"Customers",leads:"Leads",orders:"Orders",tasks:"Tasks"};
export function money(value:number,currency:string){
  return currency+" "+value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
}
export function day(date=new Date()){
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
export const shortDate=(date:string)=>new Date(date).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
export function Demo({row}:{row:{is_demo:boolean}}){
  return row.is_demo?<small className="crm-demo">Demo</small>:null;
}
export function Overview({data,visit,open}:{data:Snapshot;visit:(page:Section,filter?:string)=>void;open:Open}){
  const {customers,orders,leads,tasks}=data;
  const amounts=new Map<string,number>();
  for(const o of orders) if(o.status==="Completed")
    amounts.set(o.currency,(amounts.get(o.currency)??0)+Math.round(o.total_amount*100));
  const metrics=[
    ["customers","Customers",customers.length,""],
    ["leads","Active leads",leads.filter(l=>!["Won","Lost"].includes(l.stage)).length,"Active"],
    ["orders","Orders",orders.length,""],
    ["tasks","Pending tasks",tasks.filter(t=>t.status==="Pending").length,"Pending"],
  ] as const;
  const recent=[
    ...customers.map(row=>({row,title:row.full_name,type:"Customer",show:()=>open({kind:"details",row})})),
    ...leads.map(row=>({row,title:row.name,type:"Lead",show:()=>open({kind:"lead",row})})),
    ...orders.map(row=>({row,title:row.order_number,type:"Order",show:()=>open({kind:"order",row})})),
    ...tasks.map(row=>({row,title:row.title,type:"Task",show:()=>open({kind:"task",row})})),
  ].sort((a,b)=>Date.parse(b.row.updated_at)-Date.parse(a.row.updated_at)).slice(0,7);
  return <>
    <div className="crm-metrics">{metrics.map(([page,title,value,filter])=>
      <button key={page} onClick={()=>visit(page,filter)}><span>{title} ↗</span><strong>{value}</strong></button>)}</div>
    <div className="crm-overview">
      <div>
        <section className="crm-panel"><h2>Lead pipeline</h2>
          {stages.map(stage=>{
            const n=leads.filter(l=>l.stage===stage).length;
            return <button key={stage} className="crm-bar" onClick={()=>visit("leads",stage)}>
              {stage}<span><i style={{width:(n/Math.max(1,leads.length)*100)+"%"}}/></span><b>{n}</b>
            </button>;
          })}
        </section>
        <section className="crm-panel"><h2>Completed order revenue</h2>
          {!amounts.size && <p>No completed orders yet.</p>}
          {[...amounts].map(([currency,cents])=><div className="crm-revenue" key={currency}>
            <button onClick={()=>visit("orders","Completed")}>{money(cents/100,currency)}</button>
          </div>)}
        </section>
      </div>
      <section className="crm-panel"><h2>Recent activity</h2>
        {!recent.length && <p>Your latest changes will appear here.</p>}
        {recent.map(({row,title,type,show})=><button className="crm-recent" key={type+row.id} onClick={show}>
          <span><small>{type} · {row.created_at===row.updated_at?"Created":"Updated"}</small>{title}<Demo row={row}/></span>
          <time>{shortDate(row.updated_at)}</time></button>)}
      </section>
    </div>
  </>;
}
