export type PublicConfig = { url: string; key: string };

// Resolve at request time. Only this allow-listed pair can cross the server boundary.
export function publicConfig(): PublicConfig | null {
  const read = (name: string) => process.env[name]?.trim();
  const url = read("NEXT_PUBLIC_SUPABASE_URL");
  const key = read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key?.startsWith("sb_publishable_")) return null;
  try {
    const endpoint = new URL(url);
    if (endpoint.protocol !== "https:" && !["localhost","127.0.0.1"].includes(endpoint.hostname)) return null;
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return null;
    return { url: endpoint.origin, key };
  } catch { return null; }
}
