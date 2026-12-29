import { crmChecks } from "./crm-browser.mjs";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Explicit live test only. Creates two disposable accounts on the configured project.
const base = "http://127.0.0.1:3000";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key?.startsWith("sb_publishable_") || process.env.ONE_HOSTED_TEST !== "yes")
  throw Error("Configure Supabase and opt in with ONE_HOSTED_TEST=yes");
const db = () => createClient(url,key,{ auth:{ persistSession:false,autoRefreshToken:false,detectSessionInUrl:false } });
const run = randomUUID().slice(0,8);
const identity = suffix => ({email:"one-qa-"+run+"-"+suffix+"@example.org", password:"One!7"+randomUUID()});
const alpha = identity("a"), beta = identity("b");
const a = db(), b = db();
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
const page = await browser.newPage({viewport:{width:1366,height:850}});
page.setDefaultTimeout(20000);
const btn = name => page.getByRole("button",{name,exact:true});
const landing = page.getByRole("heading",{name:/Your business/});
const errors=[];
page.on("pageerror",()=>errors.push("browser error"));
page.on("response",async res=>{
  if(res.url().startsWith(url) && res.status()>=400) {
    const {code,error_code}=await res.json().catch(()=>({}));
    console.log("Supabase status",res.status(),code||error_code||"");
  }
});
let step="";
function check(label){ step=label; console.log("Checking",step); }
function ok(result) {
  if(result.error) {
    console.log("Service error",result.error.status,result.error.code);
    throw Error("Service failed");
  }
  return result.data;
}
async function auth(credentials,register=false) {
  if(register) {
    await btn("Create account").click();
    await page.getByLabel("Full name").fill("ONE QA Alpha");
  }
  await page.getByLabel("Email",{exact:true}).fill(credentials.email);
  await page.getByLabel("Password",{exact:true}).fill(credentials.password);
  await btn(register?"Create account":"Sign in").click();
  await landing.waitFor();
  await page.waitForSelector("html[data-theme]");
}
async function logout(){
  await btn("Account menu").click();
  await btn("Sign out").click();
  await page.getByRole("heading",{name:/Sign in/}).waitFor();
  await page.goto(base);
  await page.waitForURL("**/auth");
  assert.equal((await page.request.post(base+"/api/chat",{data:{}})).status(),401);
}
try {
  console.log("Live QA run",run);
  check("protected page and endpoint");
  await page.goto(base);
  await page.waitForURL("**/auth");
  assert.equal((await page.request.post(base+"/api/chat",{data:{}})).status(),401);
  await page.waitForFunction(()=>sessionStorage.getItem("one.intro") || matchMedia("(prefers-reduced-motion: reduce)").matches);
  await page.locator(".startup").waitFor({state:"hidden"});
  assert.equal((await page.request.post(base+"/api/crm",{data:{}})).status(),401);
  check("browser registration");
  await auth(alpha,true);
  check("hosted password sign-in and account provisioning");
  const {user} = ok(await a.auth.signInWithPassword(alpha));
  const profile=ok(await a.from("profiles").select("id,full_name").eq("id",user.id).single());
  assert.equal(profile.full_name,"ONE QA Alpha");
  const workspace=ok(await a.from("workspaces").select("id,owner_id,business_name").eq("owner_id",user.id).single());
  const member=ok(await a.from("workspace_members").select("role").eq("workspace_id",workspace.id).eq("user_id",user.id).single());
  assert.equal(member.role,"owner");
  check("logout and UI password login");
  await logout();
  await auth(alpha);
  check("hosted CRM snapshot and private empty QA workspace");
  const load=async()=>ok(await a.rpc("crm_snapshot",{wid:workspace.id}));
  const initial=await load();
  const tables=["customers","orders","leads","tasks"];
  assert.ok(initial.role==="owner" && initial.members.some(m=>m.id===user.id));
  assert.ok(tables.every(table=>initial[table].length===0));
  check("hosted desktop and mobile CRM");
  await crmChecks(page,profile.full_name);
  check("database records, totals, assignment, duplicate prevention");
  const snapshot=await load();
  const {customers,orders,leads,tasks}=snapshot;
  assert.equal(customers.length,2);
  assert.equal(leads.length,1);
  assert.equal(orders.length,1);
  assert.equal(tasks.length,1);
  const customer=customers.find(c=>c.full_name==="Mira Gray");
  assert.ok(customer.status==="Active" && customer.notes==="Follow up next week");
  assert.ok(leads[0].stage==="Won" && leads[0].estimated_value===260 && customers.some(c=>c.id===leads[0].customer_id));
  assert.ok(orders[0].customer_id===customer.id && orders[0].status==="Completed" && orders[0].total_amount===37 && orders[0].currency==="USD");
  const lines=ok(await a.from("order_items").select("subtotal").eq("order_id",orders[0].id));
  assert.ok(lines.length===2 && lines.every(l=>l.subtotal===18.5));
  assert.ok(tasks[0].assigned_user===user.id && tasks[0].customer_id===customer.id && tasks[0].status==="Completed" && tasks[0].priority==="High");
  const duplicate=await a.rpc("crm_save",{wid:workspace.id,change:{action:"customer",full_name:"QA Duplicate",email:"MIRA@example.test",status:"Active"}});
  assert.equal(duplicate.error?.code,"23505");
  const repeated=await a.rpc("crm_save",{wid:workspace.id,change:{action:"convert",id:leads[0].id}});
  assert.equal(repeated.error?.code,"23514");
  assert.equal((await load()).customers.length,2);
  console.log("Verified hosted CRM, five tables, duplicate rejection and completed USD 37 order");
  check("Groq streaming and browser rendering");
  await page.evaluate(()=>{
    const original=window.fetch;
    window.fetch=async (...args)=>{
      const res=await original(...args);
      if(args[0]==="/api/chat"){
        window.streamCheck=(async()=>{
          const reader=res.clone().body.pipeThrough(new TextDecoderStream()).getReader();
          let reads=0,buffer="";
          while(true){
            const {done,value}=await reader.read();
            if(done)break;
            reads++;
            buffer+=value;
          }
          const events=buffer.trim().split("\n").map(line=>JSON.parse(line));
          return {reads,deltas:events.filter(e=>e.text).length,complete:!!events.at(-1).done};
        })();
      }
      return res;
    };
  });
  const prompt="QA "+run+" — Give four short numbered steps to prepare a stock count. Start with the heading Stocktake. Do not claim access to records.";
  const input=page.getByRole("textbox",{name:"Ask ONE"});
  await input.fill(prompt);
  await page.waitForSelector(".send-button:enabled");
  const response=page.waitForResponse(r=>r.url()===base+"/api/chat",{timeout:90000});
  await btn("Send message").click();
  const res=await response;
  console.log("Chat HTTP",res.status(),res.headers()["content-type"]);
  assert.ok(res.ok());
  const request=res.request().postDataJSON();
  await page.locator(".answer:not(.stream),.chat-error").first().waitFor({timeout:90000});
  if(await page.locator(".chat-error").count()){
    console.log("UI error",await page.locator(".chat-error").innerText());
    throw Error("Chat failed");
  }
  const answer = await page.locator(".answer:not(.stream)").innerText();
  assert.ok(answer.length>35);
  const stream=await page.evaluate(()=>window.streamCheck);
  console.log("Stream",stream);
  assert.ok(stream.deltas>1 && stream.reads>1 && stream.complete);
  check("conversation and message rows");
  const chat=ok(await a.from("conversations").select("id,user_id,workspace_id,title").eq("id",request.conversationId).single());
  assert.ok(chat.user_id===user.id && chat.workspace_id===workspace.id);
  const rows=ok(await a.from("messages").select("role,content,status,model").eq("conversation_id",chat.id).order("created_at"));
  assert.ok(rows.length===2 && rows[0].content===prompt && rows[1].role==="assistant" && rows[1].status==="complete" && rows[1].content.length>35);
  assert.ok([process.env.GROQ_PRIMARY_MODEL,process.env.GROQ_FALLBACK_MODEL].includes(rows[1].model));
  console.log("Verified five tables, two messages, model",rows[1].model);
  async function restore(){
    await page.waitForSelector("html[data-theme]");
    await btn("Open workspace menu").click();
    await btn(chat.title).click();
    await page.locator(".answer").waitFor();
    assert.ok((await page.locator(".answer").innerText())===answer);
  }
  check("reload and restore");
  await page.reload();
  await restore();
  check("logout, sign back in and restore");
  await logout();
  await auth(alpha);
  await restore();
  const reopened=await page.request.post(base+"/api/crm",{data:{workspaceId:workspace.id}});
  assert.equal(reopened.status(),200);
  assert.equal((await reopened.json()).orders[0].id,orders[0].id);
  check("second independent registration and membership");
  const second=ok(await b.auth.signUp({...beta,options:{data:{full_name:"ONE QA Beta"}}}));
  assert.ok(second.session);
  const other=ok(await b.rpc("one_home"));
  assert.ok(other.workspaceId!==workspace.id && other.chats.length===0 && other.role==="owner");
  check("cross-account reads and API denial");
  for(const [table,col,id] of [["profiles","id",user.id],["workspaces","id",workspace.id],["workspace_members","workspace_id",workspace.id],["conversations","id",chat.id],["messages","conversation_id",chat.id]]) {
    assert.equal(ok(await b.from(table).select(col).eq(col,id)).length,0);
  }
  await logout();
  await auth(beta);
  for(const table of [...tables,"order_items"]){
    const data=ok(await b.from(table).select("id").eq("workspace_id",workspace.id));
    assert.equal(data.length,0);
  }
  for(const change of [undefined,{action:"task_status",id:tasks[0].id,status:"Pending"}]){
    const denied=await page.request.post(base+"/api/crm",{data:{workspaceId:workspace.id,change}});
    assert.equal(denied.status(),403);
  }
  assert.equal((await load()).tasks[0].status,"Completed");
  console.log("PASS hosted CRM isolation, 5 tables and API read/write denial");
  for(const workspaceId of [workspace.id,other.workspaceId]){
    const denied=await page.request.post(base+"/api/chat",{data:{...request,workspaceId}});
    console.log("Cross-account chat request",denied.status());
    assert.equal(denied.status(),403);
  }
  await logout();
  assert.equal(errors.length,0);
  console.log("PASS hosted checks");
} catch(e) {
  console.error("FAILED",step,e.name,e.code||"",page.url().split("?")[0],"page errors",errors.length);
  console.error("Location",e.stack?.match(/(?:hosted|crm-browser)\.mjs:\d+:\d+/)?.[0]);
  console.error("CRM error",await page.locator(".crm-error").first().textContent({timeout:400}).catch(()=>"none"));
  process.exitCode=1;
} finally {
  await Promise.allSettled([a.auth.signOut({scope:"local"}),b.auth.signOut({scope:"local"})]);
  await browser.close();
}
