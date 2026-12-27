import {startFixture} from "./fixture.mjs";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
const port = 3287;
process.env.TEST_URL = "http://127.0.0.1:" + port;
const fixture = await startFixture(true);
const server = spawn(process.execPath, ["--import", "./tests/mock.mjs", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL:fixture.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture', GROQ_API_KEY: "test-credential-not-for-use", GROQ_PRIMARY_MODEL: "mock-primary", GROQ_FALLBACK_MODEL: "mock-fallback" },
});
try {
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null) throw Error("Test server stopped");
    if (await fetch(process.env.TEST_URL).then(r => r.ok).catch(() => false)) break;
    await wait(250);
  }
  await import("./smoke.mjs");
  if (fixture.refreshes()<2) throw Error("No session refresh observed");
  console.log("Session refreshes:",fixture.refreshes());
} finally {
  server.kill();
  await fixture.close();
}
