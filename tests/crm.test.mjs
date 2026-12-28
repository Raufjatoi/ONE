import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {database} from "./database.mjs";

test("CRM transactions, permissions and repeatable demonstration data",async t=>{
  const {db,register,as}=await database();
  t.after(()=>db.close());
  const [a,b]=[crypto.randomUUID(),crypto.randomUUID()];
  await register(a,"one@example.test","One");
  await register(b,"two@example.test","Two");
  const home=async u=>(await as(u,"select one_home() h"))[0].h.workspaceId;
  const w=await home(a), other=await home(b);
  const load=async (u=a,wid=w)=>(await as(u,"select crm_snapshot($1) s",[wid]))[0].s;
  const save=async (change,u=a,wid=w)=>(await as(u,"select crm_save($1,$2) id",[wid,change]))[0].id;
  const person={action:"customer",full_name:"Customer A",email:"A@example.test",status:"Active",phone:"+1 555 0100"};
  const id=await save(person);
  const foreign=await save(person,b,other);
  await t.test("normalized duplicate detection, notes and archiving",async()=>{
    await assert.rejects(save({...person,email:"a@EXAMPLE.test",phone:null}),{code:"23505"});
    await assert.rejects(save({...person,email:null,phone:"15550100"}),{code:"23505"});
    await save({...person,id,notes:"Saved",status:"Archived"});
    assert.equal((await load()).customers[0].notes,"Saved");
    await save({...person,id});
  });
  const lead={action:"lead",name:"New lead",email:"lead@example.test",stage:"New",estimated_value:20};
  const lid=await save(lead);
  await t.test("qualification, duplicate protection and atomic conversion",async()=>{
    await assert.rejects(save({action:"convert",id:lid}));
    await save({action:"stage",id:lid,stage:"Qualified"});
    await save({action:"convert",id:lid});
    await assert.rejects(save({action:"convert",id:lid}));
    const duplicate=await save({...lead,stage:"Qualified"});
    await assert.rejects(save({action:"convert",id:duplicate}),{code:"23505"});
    const data=await load();
    assert.equal(data.customers.length,2);
    assert.equal(data.leads.find(l=>l.id===duplicate).stage,"Qualified");
  });
  const order={action:"order",customer_id:id,currency:"USD",items:[
    {product_name:"Book",sku:"X",quantity:3,unit_price:1.15},
    {product_name:"Tray",sku:"Y",quantity:2,unit_price:4.90}]};
  await t.test("exact order amounts and rollback",async()=>{
    const oid=await save({...order,total_amount:1});
    await save({action:"order_status",id:oid,status:"Completed"});
    await assert.rejects(save({...order,items:[order.items[0],{...order.items[1],sku:""}]}));
    const {orders}=await load();
    assert.equal(orders.length,1);
    assert.equal(orders[0].total_amount,13.25);
    assert.equal(orders[0].items.length,2);
    await assert.rejects(as(a,"insert into orders(workspace_id,customer_id,total_amount,currency) values ($1,$2,1,'USD')",[w,id]));
  });
  const task={action:"task",customer_id:id,title:"Check",priority:"High",status:"Pending",assigned_user:a};
  await t.test("cross-workspace references and reads denied",async()=>{
    await assert.rejects(load(b));
    await assert.rejects(save({...order,customer_id:foreign}));
    await assert.rejects(save({...task,customer_id:foreign}));
    await assert.rejects(save({...task,assigned_user:b}));
    await assert.rejects(save({...person,id:foreign}));
    for(const table of ["customers","orders","order_items","leads","tasks"])
      assert.equal((await as(b,"select * from "+table+" where workspace_id=$1",[w])).length,0);
  });
  await t.test("viewer, staff, admin and revocation",async()=>{
    await db.query("insert into workspace_members values($1,$2,'viewer')",[w,b]);
    assert.equal((await load(b)).customers.length,2);
    await assert.rejects(save(task,b));
    await assert.rejects(save({...task,assigned_user:b}));
    assert.equal((await as(b,"update customers set status='Archived' where id=$1 returning id",[id])).length,0);
    for(const role of ["staff","admin"]){
      await db.query("update workspace_members set role=$1 where workspace_id=$2 and user_id=$3",[role,w,b]);
      const tid=await save({...task,assigned_user:b},b);
      await save({action:"task_status",id:tid,status:"Completed"},b);
      assert.equal((await load(b)).tasks.find(x=>x.id===tid).status,"Completed");
    }
    await db.query("delete from workspace_members where workspace_id=$1 and user_id=$2",[w,b]);
    await assert.rejects(load(b));
    assert.ok((await load()).tasks.every(t=>!t.assigned_user));
  });
  await t.test("optional seed is repeatable and isolated",async()=>{
    const sql=(await readFile("supabase/demo-crm.sql","utf8")).replace("REPLACE_WITH_WORKSPACE_UUID",w);
    await db.exec(sql);await db.exec(sql);
    const data=await load();
    for(const [key,count] of Object.entries({customers:20,orders:30,tasks:15,leads:15}))
      assert.equal(data[key].filter(row=>row.is_demo).length,count);
    assert.equal(data.customers.length,22);
    assert.equal((await load(b,other)).orders.length,0);
  });
});
