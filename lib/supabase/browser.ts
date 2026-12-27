import { createBrowserClient } from "@supabase/ssr";
import type { PublicConfig } from "./config";

export function browserClient({ url, key }: PublicConfig) {
  return createBrowserClient(url, key);
}
