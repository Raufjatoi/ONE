import {useEffect,useRef,useState,type FormEvent} from "react";
import {X,Plus,Trash2} from "lucide-react";
import {orderStates,priorities,stages,type Snapshot,type Change,type Customer,type Lead,type Line,type Stage,type Task,type Order} from "@/lib/crm/types";
import {type Panel,type Open,money,shortDate} from "./overview";

type Props={panel:Panel;open:Open;close:()=>void;data:Snapshot;save:(change:Change)=>Promise<void>;error:string;saving:boolean;writable:boolean};
const blank=():Line=>({product_name:"",sku:"",quantity:1,unit_price:0});

export function RecordDialog({panel,open,close,data,save,error,saving,writable}:Props){
  const modal=useRef<HTMLDialogElement>(null);
  const [lines,setLines]=useState([blank()]);
  const [currency,setCurrency]=useState("USD");
  const [link,setLink]=useState(panel.kind==="task"?(panel.row?.lead_id?"Lead":panel.row?.customer_id||panel.customer?"Customer":"None"):"None");
  const [duplicate,setDuplicate]=useState("");
  useEffect(()=>{
    const el=modal.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const row=panel.row;
  const title=panel.kind==="details"?panel.row.full_name:
    panel.kind==="order"&&panel.row?panel.row.order_number:
    (row?writable?"Edit ":"View ":"Add ")+panel.kind;
  const people=(id?:string|null)=><label>Assigned to<select name="assigned_user" defaultValue={id||""}>
    <option value="">Unassigned</option>{data.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
  </select></label>;
  function customerSelect(id?:string|null,active=false){
    return <label>Customer<select required name="customer_id" defaultValue={id||""}>
      <option value="">Choose customer</option>
      {data.customers.filter(c=>!active||c.status==="Active").map(c=><option key={c.id} value={c.id}>{c.full_name}{c.company?" · "+c.company:""}</option>)}
    </select></label>;
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!writable || saving)return;
    const values=new FormData(event.currentTarget);
    const get=(name:string)=>String(values.get(name)??"").trim();
    const opt=(name:string)=>get(name)||null;
    const id=row?.id;
    const contact={id,email:opt("email"),phone:opt("phone"),company:opt("company")};
    switch(panel.kind){
      case "customer": {
        const match=data.customers.find(c=>c.id!==id&&(
          (contact.email&&c.email?.toLowerCase()===contact.email.toLowerCase())||
          (contact.phone&&c.phone?.replace(/\D/g,"")===contact.phone.replace(/\D/g,""))));
        if(match)return setDuplicate("Already saved as "+match.full_name+". Check existing customers before continuing.");
        return void save({action:"customer",...contact,full_name:get("full_name"),notes:opt("notes"),address:opt("address"),status:get("status") as Customer["status"]});
      }
      case "lead":return void save({action:"lead",...contact,name:get("name"),source:opt("source"),assigned_user:opt("assigned_user"),
        estimated_value:Number(get("estimated_value")),stage:panel.row?.customer_id?"Won":get("stage") as Stage});
      case "task":return void save({action:"task",id,title:get("title"),description:opt("description"),assigned_user:opt("assigned_user"),
        customer_id:opt("customer_id"),lead_id:opt("lead_id"),due_date:opt("due_date"),priority:get("priority") as Task["priority"],status:get("status") as Task["status"]});
      case "order":return void save(panel.row?{action:"order_status",id:panel.row.id,status:get("status") as Order["status"]}:
        {action:"order",customer_id:get("customer_id"),currency,notes:opt("notes"),items:lines});
    }
  }
  function update(index:number,fields:Partial<Line>){
    setLines(old=>old.map((l,i)=>i===index?{...l,...fields}:l));
  }
  const blocked=panel.kind==="order"&&!panel.row&&!data.customers.some(c=>c.status==="Active");
  return <dialog ref={modal} className="crm-dialog" aria-labelledby="crm-title"
    onCancel={e=>{e.preventDefault();if(!saving)close();}}>
    <header><h2 id="crm-title">{title}</h2><button className="icon-button" disabled={saving} aria-label="Close record" onClick={close}><X size={17}/></button></header>
    {panel.kind==="details" ? <Profile row={panel.row} data={data} open={open} writable={writable}/> :
      blocked?<p>Add an active customer before creating an order.</p>:
      <form onSubmit={submit} onChange={()=>setDuplicate("")}>
        <fieldset disabled={!writable||saving}>
          {(panel.kind==="customer"||panel.kind==="lead")&&<ContactFields panel={panel}/>}
          {panel.kind==="lead"&&people(panel.row?.assigned_user)}
          {panel.kind==="task"&&<>
            <label className="wide">Title<input name="title" required maxLength={160} defaultValue={panel.row?.title}/></label>
            {people(panel.row?.assigned_user)}
            <label>Due date<input type="date" name="due_date" defaultValue={panel.row?.due_date||""}/></label>
            <label>Priority<select name="priority" defaultValue={panel.row?.priority||"Normal"}>{priorities.map(s=><option key={s}>{s}</option>)}</select></label>
            <label>Status<select name="status" defaultValue={panel.row?.status}><option>Pending</option><option>Completed</option></select></label>
            <label>Related to<select value={link} onChange={e=>setLink(e.target.value)}>
              <option>None</option><option>Customer</option><option>Lead</option>
            </select></label>
            {link==="Customer"&&customerSelect(panel.row?.customer_id||panel.customer)}
            {link==="Lead"&&<label>Lead<select name="lead_id" required defaultValue={panel.row?.lead_id||""}>
              <option value="">Choose lead</option>{data.leads.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
            </select></label>}
            <label className="wide">Description<textarea name="description" maxLength={4000} defaultValue={panel.row?.description||""}/></label>
          </>}
          {panel.kind==="order"&&(panel.row ? <>
            <div className="wide"><p>{data.customers.find(c=>c.id===panel.row?.customer_id)?.full_name} · {shortDate(panel.row.created_at)}</p>
              {panel.row.items.map(i=><div className="crm-line" key={i.id}><span>{i.product_name}<small>{i.sku} · {i.quantity} × {i.unit_price.toFixed(2)}</small></span>{i.subtotal.toFixed(2)}</div>)}
              <p>{panel.row.notes}</p><strong>{money(panel.row.total_amount,panel.row.currency)}</strong>
            </div>
            <label>Status<select name="status" defaultValue={panel.row.status}>{orderStates.map(s=><option key={s}>{s}</option>)}</select></label>
          </> : <>
            {customerSelect(panel.customer,true)}
            <label>Currency<input value={currency} required maxLength={3} pattern="[A-Z]{3}" onChange={e=>setCurrency(e.target.value.toUpperCase())}/></label>
            {lines.map((l,i)=><div className="wide crm-product" key={i}>
              <label>Product name<input required maxLength={180} value={l.product_name} onChange={e=>update(i,{product_name:e.target.value})}/></label>
              <label>SKU<input required maxLength={64} value={l.sku} onChange={e=>update(i,{sku:e.target.value})}/></label>
              <label>Quantity<input type="number" min={1} max={10000} required value={l.quantity||""} onChange={e=>update(i,{quantity:Number(e.target.value)})}/></label>
              <label>Unit price<input type="number" min="0" step=".01" max="999999999.99" required value={Number.isNaN(l.unit_price)?"":l.unit_price} onChange={e=>update(i,{unit_price:e.target.valueAsNumber})}/></label>
              <div className="wide crm-line"><span>Subtotal {(Math.round((l.unit_price||0)*100)*l.quantity/100).toFixed(2)}</span>
                {lines.length>1&&<button type="button" aria-label={"Remove item "+(i+1)} onClick={()=>setLines(lines.filter((_,j)=>i!==j))}><Trash2 size={15}/></button>}</div>
            </div>)}
            <div className="wide crm-line"><button className="text-button" type="button" disabled={lines.length>=50} onClick={()=>setLines([...lines,blank()])}><Plus size={15}/>Add item</button>
              <strong>{money(lines.reduce((n,l)=>n+Math.round((l.unit_price||0)*100)*l.quantity,0)/100,currency)}</strong></div>
            <label className="wide">Notes<textarea name="notes" maxLength={4000}/></label>
          </>)}
        </fieldset>
        {(duplicate||error)&&<p role="alert" className="crm-error">{duplicate||error}</p>}
        {writable&&<footer><button className="text-button" type="button" disabled={saving} onClick={close}>Cancel</button>
          <button className="crm-primary" disabled={saving}>{saving?"Saving…":row?"Save changes":"Create "+panel.kind}</button></footer>}
      </form>}
  </dialog>;
}

function ContactFields({panel}:{panel:{kind:"customer";row?:Customer}|{kind:"lead";row?:Lead}}){
  const {row}=panel;
  return <>
    <label>{panel.kind==="customer"?"Full name":"Lead name"}<input required maxLength={120} name={panel.kind==="customer"?"full_name":"name"}
      defaultValue={panel.kind==="customer"?panel.row?.full_name:panel.row?.name}/></label>
    <label>Company<input name="company" maxLength={140} defaultValue={row?.company||""}/></label>
    <label>Email<input type="email" name="email" maxLength={254} defaultValue={row?.email||""}/></label>
    <label>Phone<input type="tel" name="phone" maxLength={40} defaultValue={row?.phone||""}/></label>
    {panel.kind==="customer"?<>
      <label>Address<input name="address" maxLength={500} defaultValue={panel.row?.address||""}/></label>
      <label>Status<select name="status" defaultValue={panel.row?.status}><option>Active</option><option>Archived</option></select></label>
      <label className="wide">Notes<textarea name="notes" maxLength={4000} defaultValue={panel.row?.notes||""}/></label>
    </>:<>
      <label>Source<input name="source" maxLength={100} defaultValue={panel.row?.source||""}/></label>
      <label>Estimated value<input name="estimated_value" type="number" min="0" step=".01" max="999999999.99" defaultValue={panel.row?.estimated_value??0}/></label>
      <label>Stage<select name="stage" disabled={!!panel.row?.customer_id} defaultValue={panel.row?.stage}>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
    </>}
  </>;
}

function Profile({row,data,open,writable}:{row:Customer;data:Snapshot;open:Open;writable:boolean}){
  const orders=data.orders.filter(o=>o.customer_id===row.id);
  const tasks=data.tasks.filter(t=>t.customer_id===row.id||data.leads.some(l=>l.customer_id===row.id&&t.lead_id===l.id));
  return <>
    <p>{[row.company,row.status].filter(Boolean).join(" · ")}</p>
    <p>{[row.email,row.phone,row.address].filter(Boolean).join("\n")||"No contact details"}</p>
    <h3>Notes</h3><p>{row.notes||"No notes yet."}</p>
    <h3>Orders</h3>
    {!orders.length&&<p>No orders yet.</p>}
    {orders.map(o=><button key={o.id} className="crm-line" onClick={()=>open({kind:"order",row:o})}>
      <span>{o.order_number}<small>{shortDate(o.created_at)} · {o.status}</small></span>{money(o.total_amount,o.currency)}</button>)}
    <h3>Tasks</h3>
    {!tasks.length&&<p>No tasks yet.</p>}
    {tasks.map(t=><button key={t.id} className="crm-line" onClick={()=>open({kind:"task",row:t})}>{t.title}<span>{t.status}</span></button>)}
    {writable&&<footer>
      {row.status==="Active"&&<button className="text-button" onClick={()=>open({kind:"order",customer:row.id})}>Add order</button>}
      <button className="text-button" onClick={()=>open({kind:"task",customer:row.id})}>Add task</button>
      <button className="crm-primary" onClick={()=>open({kind:"customer",row})}>Edit customer</button>
    </footer>}
  </>;
}
