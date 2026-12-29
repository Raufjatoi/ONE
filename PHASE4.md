# ONE Phase 4 — Internal CRM

## Apply to your existing Supabase project

1. Open the Supabase project used by ONE. In SQL Editor choose **New query**.
2. Open [202612280001_crm.sql](supabase/migrations/202612280001_crm.sql). Copy the entire file from the first comment through `commit;`. Paste it into the query and select **Run** once. This assumes the Phase 3 tables, policies, Auth trigger and `one_touch` function already exist. Leave the previous migration alone.
3. Run this separate read-only check. Expect five rows, each with `rowsecurity = true`.

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('customers','leads','orders','order_items','tasks')
order by tablename;
```

4. Sign in to ONE and open **Workspace → CRM overview**. Refresh the CRM after Supabase has updated its API schema cache. An empty workspace should start with zero counts and no revenue. If setup fails, check the first SQL error and confirm you chose the Phase 3 project. Do not drop existing tables or disable RLS.
5. For local development use Node 24, `npm ci` for a fresh checkout and `npm run dev -- -H 127.0.0.1`. Keep the existing Supabase and Groq settings. No new secrets are required.

## Optional demonstration data

Use an isolated test workspace. The migration never seeds data. In SQL Editor find its ID and confirm the owner.

```sql
select w.id, w.business_name, p.full_name as owner_name
from public.workspaces w join public.profiles p on p.id = w.owner_id
order by w.created_at;
```

Open [demo-crm.sql](supabase/demo-crm.sql) separately. Replace only `REPLACE_WITH_WORKSPACE_UUID` with the chosen ID, keeping the surrounding single quotes. Run the full block and refresh CRM. It creates 20 fictional customers, 15 leads across five stages, 30 orders with items and 15 follow-ups. Stable IDs and insert-only conflict handling preserve edited rows on repeat runs. Unrelated uniqueness conflicts roll back the block. The UI marks demo records and includes them in statistics. No automatic cleanup is performed.

## What changed

- **Workspace** keeps Assistant as the default. CRM overview, Customers, Leads, Orders and Tasks use the existing drawer, canvas, theme and page dissolve. Multiple authorized workspaces appear in a CRM selector. Chat stays in its original workspace.
- **Overview** derives counts from authenticated database rows. Customer totals include archived records. Active leads exclude Won and Lost. Completed revenue is grouped by currency, without exchange-rate conversion. The pipeline bars open filtered leads. Recent activity shows the seven most recently changed records, one entry per record.
- **Customers** support search, name sorting, status filters, notes and profiles with order and task history. Open a customer, select Edit customer and change Status to archive or restore. Unique indexes compare normalized emails and phone digits across active and archived customers. With neither field present, name and company form the fallback identity.
- **Leads** support search, filtering, editing, assignment, estimated values, drag and drop, and keyboard or touch stage selection. Select Convert to customer on a Qualified card. The transaction locks the lead, creates the customer and records the link and Won stage. A duplicate is rejected without changing the lead.
- **Orders** use active customers, generated order numbers, SKUs and up to 50 items. PostgreSQL calculates subtotals and verifies totals at commit. Prices use two decimals and quantities are positive integers. Item lines cannot be edited in the interface after creation. Status, customer and local creation-date filters are available.
- **Tasks** can be unlinked or linked to one customer or lead. Eligible owners, admins and staff can be assigned. The list supports due dates, priorities, overdue and completion filters. Overdue means a pending task due before the browser's local calendar day.
- **Scope** excludes CRM access by the model, inventory deductions, payment processing, external CRM connections and agent tools. The original Activity screen remains the agent activity placeholder.

## Architecture and access

The UI in `components/crm/` uses `app/crm.css` and the shared types in `lib/crm/types.ts`. The authenticated POST handler in `app/api/crm/route.ts` checks identity, rejects cross-site requests and validates structured input with Zod. The typed service in `lib/crm/service.ts` passes the caller's Supabase session to security-invoker RPCs. No service key is used.

The five tables enforce RLS, workspace-scoped keys and explicit grants. Members can read their workspace. Only owner, admin and staff can write. No application deletes or membership changes are granted. A constrained directory function exposes only eligible co-member IDs and names after checking membership. PostgreSQL transactions cover order creation and lead conversion. Supabase Auth, private conversation storage and the Groq provider remain separate.

## Verification and limits

- Run `npm test` for the server suite and PostgreSQL tests. The test harness applies Phase 3 then Phase 4 to fresh PGlite databases. Coverage includes shared membership, role changes, revocation, duplicate rollback, order arithmetic, foreign keys and running the demo script twice.
- Run `npm run typecheck`, `npm run build` and `npm run test:ui`. Set CHROMIUM_PATH to an installed Chromium executable if needed. Playwright uses the production build with local Auth and PostgREST fixtures and mocked Groq. It exercises CRM, authentication and existing chat interactions at desktop and mobile widths.
- `npm run test:live` uses actual Groq quota with synthetic prompts, local Auth and PostgreSQL. It does not apply SQL to hosted Supabase.
- Local checks passed for TypeScript, production build, 26 automated tests, Chromium workflows and two real GPT-OSS 120B turns.
- This FYP implementation fetches a workspace snapshot on navigation, refresh and successful writes. Other users' edits require refreshing. Large deployments will need pagination, server aggregates and concurrency controls for simultaneous edits. Recent activity is not an immutable event log. Currency input accepts three uppercase letters and defaults to USD. Lead estimates have no conversion or currency aggregation.

## Hosted acceptance — 29 December 2026

Passed against the configured Supabase project with two newly registered QA users and separate workspaces. No hosted demo seed, migration, or personal workspace changes were made during this run.

- Registration, automatic provisioning, logout, password login and restoring the conversation and CRM order after another login passed.
- Chromium exercised customer notes, archive and restore, search, sorting, drag and drop, lead qualification and conversion, order and task filters, member assignment and completion. Desktop and mobile layouts passed overflow checks.
- The hosted snapshot and direct order item query confirmed two customers, one converted lead, two lines at USD 18.50 each, one completed USD 37.00 order and one completed high-priority task. Duplicate email and repeat conversion were rejected without extra customers.
- Anonymous API calls returned 401. The unrelated account received zero rows across all five CRM tables. CRM read and write attempts returned 403, leaving the completed task unchanged. Both cross-account chat requests returned 403.
- GPT-OSS 120B streamed 123 text deltas through the authenticated application. Both messages and the model were persisted. The run did not force live fallback, change membership roles or test email delivery. Role changes, shared membership and fallback are covered by isolated tests.

The opt-in test in `tests/hosted.mjs` uses the development server on 127.0.0.1:3000, the configured project and real Groq quota. It assumes immediate registration with email confirmation disabled. It signs out but does not delete its QA users or their records. This run's account prefix was `one-qa-762567aa-`. No privileged key was used.
