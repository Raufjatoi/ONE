import { test } from "node:test";
import assert from "node:assert/strict";
import {database} from "./database.mjs";
test("two users, shared membership, private chats, revocation and retries", async () => {
  const {db,register,as} = await database();
  try {
    const [a,b,c,t,g,h] = Array.from({length:6},()=>crypto.randomUUID());
    await register(a,"a@example.test","Alpha");
    await register(b,"b@example.test","Beta");
    const home = async user => (await as(user,"select public.one_home() as account"))[0].account;
    const w = (await home(a)).workspaceId;
    assert.equal((await home(a)).role,"owner");
    assert.notEqual(w,(await home(b)).workspaceId);
    assert.equal((await as(b,"select * from workspaces where id=$1",[w])).length,0);
    const begin = "select one_begin($1,$2,$3,$4,$5) as turns";
    const args = [w,c,t,"Hello",g];
    await assert.rejects(as(b,begin,args),/privilege|permission/i);
    await as(a,begin,args);
    await assert.rejects(as(a,begin,args),/busy/);
    await db.query("insert into workspace_members values ($1,$2,'viewer')",[w,b]);
    assert.equal((await as(b,"select * from conversations")).length,0);
    assert.equal((await as(b,"select * from messages")).length,0);
    await assert.rejects(as(b,begin,args));
    await assert.rejects(as(b,"update workspace_members set role='admin' where workspace_id=$1",[w]));
    assert.equal((await as(b,"select one_manage($1,null) as ok",[c]))[0].ok,false);
    const finish = "select one_finish($1,$2,'Answer','model-test',$3) as ok";
    assert.equal((await as(b,finish,[c,g,"complete"]))[0].ok,false);
    await as(a,finish,[c,g,"interrupted"]);
    await as(a,begin,[w,c,t,"Hello",h]);
    assert.equal((await as(a,finish,[c,g,"failed"]))[0].ok,false);
    await as(a,finish,[c,h,"complete"]);
    const messages=(await home(a)).chats[0].messages;
    assert.equal(messages.length,2);
    assert.equal(messages[1].model,"model-test");
    await as(a,"select one_manage($1,'Renamed')",[c]);
    assert.equal((await home(a)).chats[0].title,"Renamed");
    await db.query("delete from workspace_members where user_id=$1 and workspace_id=$2",[a,w]);
    assert.equal((await as(a,"select * from messages")).length,0);
    await db.query("insert into workspace_members values ($1,$2,'owner')",[w,a]);
    await as(a,"select one_manage($1,null)",[c]);
    assert.equal((await db.query("select * from messages")).rows.length,0);
    const oldChat = {id:c,title:"Old",updatedAt:Date.now(),messages:[
      {id:t,role:"user",text:"Past",createdAt:Date.now()},
      {id:g,role:"assistant",text:"Preview",preview:true,createdAt:Date.now()},
    ]};
    const importSql="select one_import($1,$2) as copied";
    assert.equal((await as(a,importSql,[w,oldChat]))[0].copied,true);
    assert.equal((await as(a,importSql,[w,oldChat]))[0].copied,false);
    assert.equal((await home(a)).chats[0].messages.length,2);
    const followup = (await as(a,begin,[w,c,crypto.randomUUID(),"Follow-up",crypto.randomUUID()]))[0].turns;
    assert.ok(!followup.some(m=>m.content==="Preview"));
  } finally {await db.close();}
});

