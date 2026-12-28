import { createServer } from "node:http";
import { database } from "./database.mjs";

// Local HTTP fixtures for the SDK. All RPC calls use the actual migration as the authenticated role.
export async function startFixture(expireSignup = false) {
  const {db,register,as} = await database();
  let refreshes = 0;
  const accounts = new Map(), sessions = new Map(), codes = new Map();
  const rpc = {
    crm_snapshot:["wid"], crm_save:["wid","change"], one_home: [], one_begin:["wid","cid","tid","question","attempt"],
    one_finish:["cid","attempt","answer","used_model","outcome"],
    one_manage:["cid","new_title"], one_import:["wid","chat"],
  };
  const server = createServer(async (req,res) => {
    res.setHeader("access-control-allow-origin","http://127.0.0.1:3287");
    res.setHeader("access-control-allow-methods","GET,POST,PUT,OPTIONS");
    res.setHeader("access-control-allow-headers",req.headers["access-control-request-headers"] || "*");
    res.setHeader("content-type","application/json");
    const send=(body={},status=200)=>{res.statusCode=status;res.end(JSON.stringify(body));};
    if(req.method==="OPTIONS")return send();
    const url=new URL(req.url,"http://localhost");
    let raw="";
    for await(const chunk of req) raw+=chunk;
    const data=JSON.parse(raw||"{}");
    const route=url.pathname.split("/").pop();
    const token=req.headers.authorization?.slice(7);
    const account=sessions.get(token);
    const issue=a=>{
      const access_token=crypto.randomUUID();
      sessions.set(access_token,a);
      return send({access_token,refresh_token:access_token,expires_in:expireSignup && data.auth_code==="signup" ? 2 : 3600,token_type:"bearer",user:a.user});
    };
    try {
      if(route==="signup"){
        const user={id:crypto.randomUUID(),email:data.email,user_metadata:data.data,aud:"authenticated",role:"authenticated"};
        await register(user.id,user.email,data.data.full_name);
        const a={user,password:data.password};
        accounts.set(user.email,a);
        codes.set("signup",a);
        return send(user);
      }
      if(route==="recover") {codes.set("reset",accounts.get(data.email));return send();}
      if(route==="token"){
        const a=codes.get(data.auth_code) || sessions.get(data.refresh_token) || accounts.get(data.email);
        if(!a || (data.email && a.password!==data.password))return send({message:"Invalid login"},400);
        if(data.refresh_token)refreshes++;
        if(data.auth_code)codes.delete(data.auth_code);
        return issue(a);
      }
      if(!account)return send({message:"Unauthorized"},401);
      if(route==="user"){
        if(data.password)account.password=data.password;
        return send(account.user);
      }
      if(route==="logout"){sessions.delete(token);return send();}
      if(!Object.hasOwn(rpc,route))return send({},404);
      const params=rpc[route];
      const rows=await as(account.user.id,"select public."+route+"("+params.map((_,i)=>"$"+(i+1)).join(",")+") as result",params.map(p=>data[p]));
      return send(rows[0].result);
    }catch(error){
      console.error("Fixture:",route,error.code);
      return send({code:error.code,message:"Request rejected"},400);
    }
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  return {refreshes:()=>refreshes,url:"http://127.0.0.1:"+server.address().port,close:async()=>{server.close();await db.close();}};
}
