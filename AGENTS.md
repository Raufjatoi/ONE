# ONE project working conventions

- Preserve the original monochrome identity: cream-white, charcoal-black, subtle neutral shades and a restrained blue accent. Do not introduce purple gradients or generic marketing dashboard styling.
- Keep the ONE wordmark centered in the header. The assistant is the initial view; workspace navigation is closed by default.
- Favor precise typography, clean grids, meaningful whitespace, accessible components and restrained motion. Preserve reduced-motion support.
- Keep the app focused on the FYP scope: preserve Groq and private Supabase chat, then implement CRM and inventory before exposing controlled agent tools.
- Do not claim that live data, operations, permissions or AI responses work until their backend implementations are verified. Use clearly labelled empty and preview states.
- Keep secrets server-side. Never place service-role keys or model API credentials in client bundles or version control.
- Test responsive layouts, basic interactions, TypeScript and the production build before declaring a milestone complete.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Phase 3 conventions

- Use Node 24, npm ci and npm run dev -- -H 127.0.0.1. See README.md for the email callback allow-list and migration instructions. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in ignored .env.local. Only public project values belong in the browser. Keep GROQ_API_KEY, GROQ_PRIMARY_MODEL and GROQ_FALLBACK_MODEL server-side.
- Keep the browser and server clients separate. Refresh cookies in proxy.ts and verify identity in every protected route. Use auth.uid(), ownership and workspace membership in database policies. Do not accept roles or historical messages from the chat request. Never use an elevated credential to bypass RLS.
- Add schema changes in new supabase/migrations files. Preserve provisioning and the unique per-turn user and assistant slots. Test two users including shared membership and revoked access. Existing local chat import must remain opt-in and nondestructive.
- Keep the signal driven by stream events. Preserve cancellation, Markdown safety and the GPT-OSS 120B to 20B transient-only fallback before first text. Never replay partially delivered answers.
- Run npm run typecheck, npm test, npm run build and npm run test:ui. The browser suite uses Auth and Groq fixtures with local PostgreSQL. npm run test:live uses real Groq quota and local test accounts. Do not conflate fixture coverage with hosted verification.
- CRM, inventory, tool execution, approvals, voice and durable audits are out of scope. Treat client-editable history as untrusted input to any future operation.
