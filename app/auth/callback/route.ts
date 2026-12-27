import { serverClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const client = await serverClient();
  let path = "/auth?mode=expired";
  if (client && code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) path = url.searchParams.get("reset") === "1" ? "/auth?mode=reset" : "/";
  }
  const response = new NextResponse(null, { status: 303, headers: { Location: path } });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

