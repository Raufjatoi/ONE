# ONE Phase 3 implementation report

## Delivery status

The integration runs against the Supabase SDK and a local Auth/PostgREST fixture backed by PostgreSQL in PGlite. The hosted project is pending configuration. Both public Supabase settings in .env.local are blank by request. Existing Groq settings were retained. No hosted migrations ran and no real accounts were created.

## Code and database changes

| Area | Files | Behavior |
| --- | --- | --- |
| Environment and dependencies | .env.example, package.json, package-lock.json | Supabase JS and SSR, PGlite as a test dependency. The local environment file stays ignored. |
| Session boundary | proxy.ts, lib/supabase/config.ts, browser.ts, server.ts | Validates public configuration, refreshes cookies, disables caching of session responses and isolates server clients per request. |
| Authentication | app/auth/page.tsx, app/auth/callback/route.ts, components/auth.tsx, app/page.tsx | Registration, verification and resend, sign-in, password recovery, reset, fixed callback destinations and protected workspace. Existing Signal, Startup and pixel masks are reused. |
| Application | components/workspace.tsx, components/history.tsx, app/globals.css | Account identity, logout, private history, rename, confirmed deletion, manual legacy copy and responsive authentication forms. |
| Chat | app/api/chat/route.ts, lib/chat-request.ts, lib/stream.ts, lib/storage.ts, lib/preview.ts, lib/agent/orchestrator.ts | Auth and ownership checks, database context, cancellation, turn identity and model selection. Preserves the original provider, Markdown renderer and animation states. |
| SQL | supabase/migrations/202612270001_one.sql | Profiles, workspaces, membership, conversations, messages, grants, checks, indexes, timestamps, RLS, provisioning and RPCs. |
| Verification | tests/agent.test.mjs, database.mjs, database.test.mjs, fixture.mjs, browser.mjs, smoke.mjs, live.mjs | Local database policies, SDK HTTP contract, Chromium tests and real Groq checks. |

## Access and consistency

The Auth trigger runs with a fixed empty search path and has no public execution grant. It creates the profile, workspace and owner membership together. It takes a display name from signup metadata and assigns roles independently. Users have read-only access to their own memberships. Only member workspaces are visible. Both membership and chat ownership are required to read or modify a chat. Message policies inherit these checks. No service role is used.

The chat endpoint verifies the session with Supabase before accepting a turn. The one_begin function checks membership, locks the caller's conversation and selects the server-side context. User IDs, assistant content and history are excluded from the request schema. A unique conversation, turn and role tuple prevents duplicate messages. A generation ID guards completion against stale retries. The final provider model and completion status are stored by one_finish. Regeneration replaces the current assistant slot. A cancelled or failed retry can replace the old answer with a partial or empty one. Prior revisions are not archived.

The legacy browser history key is read only after Review local chats. A single selected chat is copied in one transaction. Duplicate IDs are skipped. The local original is never deleted. On shared devices review titles and confirm account ownership before copying. History is scoped to the active browser origin.

## Results

| Check | Result |
| --- | --- |
| TypeScript and Next.js production build | Passed |
| Automated server and database tests | 19 passed, including real migration execution in PGlite, membership revocation, two identities in one workspace, role escalation denial, retry identity, stale completion, cascading deletion, import replay, model fallback and output limits |
| Chromium with Auth and Groq fixtures | Passed registration, callback, two forced refreshes, login, reset, logout, reload, two-user isolation, unauthenticated API denial, cross-account 403, history CRUD, local import, cancellation, regeneration, streaming, Markdown, navigation, theme, animation states and reduced motion |
| Responsive layouts | Desktop 1440 × 900, mobile 390 × 844 and narrow 320 × 568 exercised in Chromium |
| Real Groq through built API | GPT-OSS 120B returned two answers of three text chunks each. The follow-up recalled the first prompt. Four database messages and the completing model were checked using the local fixture. The 20B fallback was tested with mocks only. |
| Blank settings and secrets | Setup screen shown, chat returned 503, Git ignored .env.local, and all 14 static browser assets excluded the configured Groq key |
| Hosted Supabase | Pending project values, migration and email settings. The fixture emulates GoTrue and PostgREST. It does not validate hosted email delivery, cryptographic PKCE enforcement, production token rotation or project-specific grants. |

## Hosted rollout and acceptance

Follow [README.md](README.md) for the exact variables, SQL Editor steps and callback URLs. Use a staging project first.

1. Apply the migration once. Check that all five tables have RLS and each existing account has an owner membership. If any object conflicts, inspect the schema and reconcile it before rerunning.
2. Enable email confirmation, set allowed callbacks and verify SMTP. Register two test users using separate browser profiles. In each profile open that account's confirmation link and check the displayed name and workspace.
3. As A, send a test question, verify streamed text, stop a second response, regenerate, rename, refresh and sign back in. Check the stored status, model and unique user/assistant pair per turn. As B, confirm the chat never appears and that access to A's workspace and messages is denied.
4. Test a real reset email, expired links, session renewal, logout and unauthenticated API refusal. Copy a sample local conversation twice. Confirm one cloud copy and an untouched original. Delete the sample and check for orphan messages.
5. Before wider rollout add account-scoped quotas, paginate history, define retention and backup rules and review email abuse protection. Add future business tables with workspace keys and role-specific policies. Treat editable chat data as untrusted and keep approvals and audits separate. No CRM, stock, approval or tool operations were added.
