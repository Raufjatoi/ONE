import { publicConfig } from "@/lib/supabase/config";
import { Auth } from "@/components/auth";

export const dynamic = "force-dynamic";
export default async function Login({searchParams}: {searchParams: Promise<{mode?: string}>}) {
  const {mode} = await searchParams;
  return <Auth config={publicConfig()} mode={mode}/>;
}
