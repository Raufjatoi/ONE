"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,Plus,RefreshCw,Search} from "lucide-react";
import {orderStates,stages,type Change,type Section,type Snapshot,type Stage} from "@/lib/crm/types";
import {Overview,Demo,labels,money,shortDate,day,type Panel,type Open} from "./overview";
import {RecordDialog} from "./dialog";

type Save=(change:Change)=>Promise<void>;
type Visit=(section:Section|"assistant")=>void;
const additions={customers:"customer",leads:"lead",orders:"order",tasks:"task"} as const;

async function request<T>(workspaceId:string,change?:Change,signal?:AbortSignal):Promise<T>{
  const result=await fetch("/api/crm",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({workspaceId,change}),signal});
  const body=await result.json();
  if(!result.ok)throw Error(body.error||"Unable to load CRM.");
  return body;
}

type CRMProps={section:Section;workspaceId:string;goTo:Visit};

export function CRM(props:CRMProps){
  const [active,setActive]=useState(props.workspaceId);
  return <WorkspaceRecords {...props} key={active} workspaceId={active} switchTo={setActive}/>;
}

function WorkspaceRecords({section,workspaceId,goTo,switchTo}:CRMProps & {switchTo:(id:string)=>void}){
  const [data,setData]=useState<Snapshot>();
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [panel,setPanel]=useState<Panel>();
  const [nextFilter,setNextFilter]=useState<{page:Section;value:string}>();
  const refresh=()=>setRevision(n=>n+1);
  useEffect(()=>{
    const controller=new AbortController();
    setError("");setLoading(true);
    request<Snapshot>(workspaceId,undefined,controller.signal)
      .then(result=>{if(!controller.signal.aborted)setData(result);})
      .catch(e=>{if(!controller.signal.aborted){setData(undefined);setError(e.message);}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[workspaceId,revision,section]);
  useEffect(()=>{
    setNextFilter(undefined);
    setError("");
    setPanel(undefined);
  },[section]);
  const writable=data?.role!=="viewer";
  function open(p:Panel){setError("");setPanel(p);}
  async function save(command:Change){
    if(saving || !writable)return;
    setSaving(true);setError("");
    try{
      await request(workspaceId,command);
      setPanel(undefined);refresh();
    }catch(e){setError(e instanceof Error?e.message:"Could not save changes.");}
    finally{setSaving(false);}
  }
  const add=section==="overview"?null:additions[section];
  return <section className="module-page crm">
    <button className="back-button" onClick={()=>goTo("assistant")}><ArrowLeft size={16}/> Back to assistant</button>
    {data && data.workspaces.length>1 && <select className="crm-switch" aria-label="CRM workspace" value={workspaceId}
      disabled={loading||saving} onChange={e=>switchTo(e.target.value)}>
      {data.workspaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
    </select>}
    <header className="crm-title">
      <h1>{labels[section]}</h1>
      <div>
        {data && !writable && <small>Read only</small>}
        <button aria-label="Refresh CRM" className="icon-button" disabled={loading||saving} onClick={refresh}><RefreshCw size={16}/></button>
        {data && writable && add && <button className="crm-primary" disabled={loading||saving} onClick={()=>open({kind:add})}><Plus size={16}/>Add {add}</button>}
      </div>
    </header>
    {loading && <p role="status">Loading workspace records…</p>}
    {error && !panel && <p className="crm-error" role="alert">{error} <button onClick={refresh}>Retry</button></p>}
    {data && <>
      {[...data.customers,...data.orders,...data.leads,...data.tasks].some(r=>r.is_demo) &&
        <p className="crm-hint">Includes demonstration data. Sample records are marked Demo.</p>}
      {section==="overview" ?
        <Overview data={data} open={open} visit={(page,value="")=>{setNextFilter({page,value});goTo(page);}}/> :
        <Records key={section} section={section} data={data} open={open} save={save}
          initial={nextFilter?.page===section?nextFilter.value:""} writable={writable&&!loading&&!saving}/>}
      {panel && <RecordDialog key={panel.kind+panel.row?.id} panel={panel} open={open} close={()=>{setPanel(undefined);setError("");}}
        data={data} save={save} error={error} saving={saving} writable={writable}/>}
    </>}
  </section>;
}

function Grid({headers,children}:{headers:string[];children:ReactNode}){
  return <div className="crm-grid"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{children}</tbody></table></div>;
}

function Records({section,data,open,save,writable,initial}:{
  section:Exclude<Section,"overview">;data:Snapshot;open:Open;save:Save;writable:boolean;initial:string;
}){
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState(initial);
  const [sort,setSort]=useState("Recent");
  const [customer,setCustomer]=useState("");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [over,setOver]=useState("");
  const today=day();
  const matches=(...values:(string|null|undefined)[])=>values.join(" ").toLowerCase().includes(query.toLowerCase().trim());
  const name=(id:string|null)=>data.customers.find(c=>c.id===id)?.full_name;
  const member=(id:string|null)=>data.members.find(m=>m.id===id)?.name??"Unassigned";
  const options={
    customers:["Active","Archived"],leads:["Active",...stages],orders:orderStates,tasks:["Pending","Overdue","Completed"],
  };
  const customers=data.customers.filter(c=>(!filter||c.status===filter)&&matches(c.full_name,c.company,c.phone,c.email,c.notes,c.address));
  if(sort!=="Recent")customers.sort((a,b)=>a.full_name.localeCompare(b.full_name)*(sort==="Name A–Z"?1:-1));
  const orders=data.orders.filter(o=>{
    const date=day(new Date(o.created_at));
    return (!customer||o.customer_id===customer)&&(!filter||o.status===filter)&&(!from||date>=from)&&(!to||date<=to)
      &&matches(o.order_number,name(o.customer_id),o.notes,...o.items.map(i=>i.sku+" "+i.product_name));
  });
  const leads=data.leads.filter(l=>(!filter||l.stage===filter||(filter==="Active"&& !["Won","Lost"].includes(l.stage)))&&
    matches(l.name,l.email,l.phone,l.company,l.source,member(l.assigned_user)));
  const tasks=data.tasks.filter(t=>(!filter||t.status===filter||(filter==="Overdue"&&t.status==="Pending"&&t.due_date&&t.due_date<today))&&
    matches(t.title,t.description,member(t.assigned_user),name(t.customer_id),data.leads.find(l=>l.id===t.lead_id)?.name))
    .sort((a,b)=>(a.due_date||"9999").localeCompare(b.due_date||"9999"));
  const board=useRef<HTMLDivElement>(null);
  const firstStage=stages.findIndex(stage=>leads.some(l=>l.stage===stage));
  useEffect(()=>{
    const el=board.current;
    if(!el || el.scrollWidth<=el.clientWidth)return;
    const index=stages.includes(filter as Stage)?stages.indexOf(filter as Stage):Math.max(firstStage,0);
    const column=el.children[index] as HTMLElement;
    el.scrollLeft=column.offsetLeft-(el.firstElementChild as HTMLElement).offsetLeft;
  },[firstStage,filter,query]);
  const visible={customers,orders,leads,tasks}[section];
  function move(id:string,stage:Stage){
    if(writable&&data.leads.some(l=>l.id===id&&!l.customer_id&&l.stage!==stage))void save({action:"stage",id,stage});
  }
  return <>
    <div className="crm-filters">
      <label className="crm-search"><Search size={15}/><input type="search" aria-label={"Search "+section} placeholder={"Search "+section} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label="Filter status" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="">All {section}</option>{options[section].map(v=><option key={v}>{v}</option>)}
      </select>
      {section==="customers" && <select aria-label="Sort customers" value={sort} onChange={e=>setSort(e.target.value)}>
        <option>Recent</option><option>Name A–Z</option><option>Name Z–A</option></select>}
      {section==="orders" && <>
        <select aria-label="Filter customer" value={customer} onChange={e=>setCustomer(e.target.value)}>
          <option value="">All customers</option>{data.customers.map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}
        </select>
        <label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
      </>}
    </div>
    {!visible.length && <div className="crm-blank">{data[section].length?"No matching "+section+".":"No "+section+" yet."}</div>}
    {section==="customers"&&!!customers.length&&<Grid headers={["Customer","Company","Phone","Status"]}>
      {customers.map(c=><tr key={c.id}><td><button onClick={()=>open({kind:"details",row:c})}>{c.full_name}</button><Demo row={c}/><small>{c.email}</small></td>
        <td>{c.company||"—"}</td><td>{c.phone||"—"}</td><td>{c.status}</td></tr>)}
    </Grid>}
    {section==="orders"&&!!orders.length&&<Grid headers={["Order","Customer","Created","Status","Amount"]}>
      {orders.map(o=><tr key={o.id}><td><button onClick={()=>open({kind:"order",row:o})}>{o.order_number}</button><Demo row={o}/></td>
        <td>{name(o.customer_id)}</td><td>{shortDate(o.created_at)}</td><td>{o.status}</td><td>{money(o.total_amount,o.currency)}</td></tr>)}
    </Grid>}
    {section==="tasks"&&!!tasks.length&&<Grid headers={["Task","Assigned to","Due","Priority","Status"]}>
      {tasks.map(t=><tr key={t.id}><td><button onClick={()=>open({kind:"task",row:t})}>{t.title}</button><Demo row={t}/>
        <small>{name(t.customer_id)||data.leads.find(l=>l.id===t.lead_id)?.name}</small></td>
        <td>{member(t.assigned_user)}</td><td>{t.due_date||"—"}{t.status==="Pending"&&t.due_date&&t.due_date<today&&<small>Overdue</small>}</td>
        <td>{t.priority}</td><td><label><input type="checkbox" aria-label={"Complete "+t.title} checked={t.status==="Completed"} disabled={!writable}
          onChange={e=>void save({action:"task_status",id:t.id,status:e.target.checked?"Completed":"Pending"})}/> {t.status}</label></td></tr>)}
    </Grid>}
    {section==="leads"&&<div ref={board} className="crm-board" aria-label="Lead pipeline">
      {stages.map(stage=>{
        const list=leads.filter(l=>l.stage===stage);
        return <section key={stage} aria-label={stage} className={over===stage?"drop":""}
          onDragOver={e=>{if(writable){e.preventDefault();setOver(stage);}}}
          onDrop={e=>{e.preventDefault();setOver("");move(e.dataTransfer.getData("text/plain"),stage);}}>
          <h2>{stage}<span>{list.length}</span></h2>
          {list.map(l=><article key={l.id} draggable={writable&&!l.customer_id}
            onDragStart={e=>e.dataTransfer.setData("text/plain",l.id)} onDragEnd={()=>setOver("")}>
            <button onClick={()=>open({kind:"lead",row:l})}>{l.name}</button><Demo row={l}/>
            <small>{l.company||l.source}</small>
            <strong>{l.estimated_value.toLocaleString(undefined,{minimumFractionDigits:2})}</strong>
            <small>{member(l.assigned_user)}</small>
            {l.customer_id ? <small>Converted</small> : writable && <select aria-label={"Move "+l.name} value={stage} onChange={e=>move(l.id,e.target.value as Stage)}>
              {stages.map(s=><option key={s}>{s}</option>)}</select>}
            {writable&&stage==="Qualified"&&<button className="crm-convert" onClick={()=>void save({action:"convert",id:l.id})}>Convert to customer</button>}
          </article>)}
        </section>;
      })}
    </div>}
  </>;
}
