import {serverClient} from "@/lib/supabase/server";
import {loadCRM,requestSchema,saveCRM} from "@/lib/crm/service";

const reply=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const reject=(message:string,status:number)=>reply({error:message},status);

export async function POST(request:Request){
  if(request.headers.get("sec-fetch-site")==="cross-site" || request.headers.get("content-type")?.split(";")[0]!=="application/json")
    return reject("Invalid request.",400);
  const client=await serverClient();
  if(!client || !(await client.auth.getUser()).data.user) return reject("Sign in again to access CRM.",401);
  if(Number(request.headers.get("content-length"))>100000) return reject("Request too large.",413);
  const parsed=requestSchema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success){
    const issue=parsed.error.issues[0];
    return reject("Check "+issue.path.slice(1).join(" ").replaceAll("_"," ")+". "+issue.message,400);
  }
  const {workspaceId,change}=parsed.data;
  try {
    if(change) return reply({id:await saveCRM(client,workspaceId,change)});
    return reply(await loadCRM(client,workspaceId));
  }catch(error){
    const code=(error as {code?:string}).code;
    if(code==="PGRST202" || code==="42883") return reject("CRM is awaiting setup. Apply the Phase 4 migration in Supabase, then retry.",503);
    if(code==="42501") return reject("You do not have access to this workspace or action.",403);
    if(code==="23505") return reject("A matching record already exists. Check the email, phone or name and company, including archived customers.",409);
    if(code==="23503") return reject("Choose an active customer or an eligible member of this workspace.",409);
    if(code==="23514" || code==="22003") return reject("Check the record status and amounts. Refresh if the record has changed.",409);
    return reject("Could not reach the CRM. Check the connection and retry.",503);
  }
}
