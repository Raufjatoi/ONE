import { createServerClient } from "@supabase/ssr";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { startFixture } from "./fixture.mjs";
import assert from "node:assert/strict";

// Only the Groq traffic is live. No credentials or conversations from a real Supabase account.
const fixture = await startFixture();
const key = "sb_publishable_fixture";
const port = 3291;
const base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",String(port)], {
  stdio:"inherit",env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:fixture.url,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:key},
});
try {
  for(let i=0;i<50;i++){
    if(server.exitCode!==null)throw Error("Server stopped");
    if(await fetch(base+"/auth").then(r=>r.ok).catch(()=>false))break;
    await wait(250);
  }
  const jar = new Map();
  const client=createServerClient(fixture.url,key,{cookies:{
    getAll:()=>Array.from(jar,([name,value])=>({name,value})),
    setAll:items=>items.forEach(({name,value})=>jar.set(name,value)),
  }});
  const credentials={email:"live@example.test",password:crypto.randomUUID()};
  await client.auth.signUp({...credentials,options:{data:{full_name:"Test"}}});
  const login=await client.auth.signInWithPassword(credentials);
  assert.ok(!login.error);
  const {data:home}=await client.rpc("one_home");
  const conversationId=crypto.randomUUID();
  for(const question of ["Remember the word COBALT. Reply only with COBALT.","What word did I ask you to remember? Reply with that word alone."]){
    const response=await fetch(base+"/api/chat",{method:"POST",headers:{"Content-Type":"application/json",
      cookie:Array.from(jar,([k,v])=>k+"="+v).join("; ")},
      body:JSON.stringify({workspaceId:home.workspaceId,conversationId,turnId:crypto.randomUUID(),question})});
    const events=(await response.text()).trim().split("\n").map(line=>JSON.parse(line));
    if(!events.at(-1).done)throw Error("Live request failed: "+events.at(-1).error);
    assert.ok(events.map(e=>e.text||"").join("").includes("COBALT"));
    console.log("Live Groq text chunks:",events.length-1);
  }
  const saved=(await client.rpc("one_home")).data.chats[0].messages;
  assert.equal(saved.length,4);
  assert.ok(saved[3].model && saved[3].status==="complete");
  console.log("Live Groq + fixture auth and PostgreSQL context passed",saved[3].model);
} finally {server.kill();await fixture.close();}
