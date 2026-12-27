import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { serverClient } from "@/lib/supabase/server";
import { publicConfig } from "@/lib/supabase/config";
import type { Home } from "@/lib/storage";

export const dynamic = "force-dynamic";
export default async function Page() {
  const config = publicConfig();
  const client = await serverClient();
  if (!client || !config) redirect("/auth");
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/auth");
  const { data, error } = await client.rpc("one_home");
  if (error || !data) redirect("/auth?mode=workspace");
  return <Workspace account={data as Home} config={config} userId={user.id} email={user.email ?? ""}/>;
}
