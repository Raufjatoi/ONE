<div align="center">

# ONE.

**Your business. One conversation.**

An AI-powered business workspace for natural-language interaction and automation across CRM and inventory management systems.

![ONE Business Workspace](./one.PNG)

`Next.js` · `TypeScript` · `Groq` · `Supabase`

</div>

## Features

- Interactive monochrome interface with a reactive particle background and pixel transitions.
- Real-time AI conversations with streaming responses and conversation context.
- GPT-OSS 120B as the primary model, with GPT-OSS 20B as an automatic fallback.
- Supabase authentication, private workspaces, and persistent conversation history.
- Internal CRM with customer profiles, a lead pipeline, itemized orders, tasks and a workspace overview. The assistant has no CRM access.
- Responsive design, role-based security foundation, and light/dark themes.

## Getting Started

Create a `.env.local` file with the following variables:

```env
GROQ_API_KEY=your_groq_api_key
GROQ_PRIMARY_MODEL=openai/gpt-oss-120b
GROQ_FALLBACK_MODEL=openai/gpt-oss-20b
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Use Node 24. For an existing Phase 3 project run only the [Phase 4 SQL](supabase/migrations/202612280001_crm.sql) in Supabase SQL Editor. For a fresh project apply [Phase 3](supabase/migrations/202612270001_one.sql) first. Do not rerun an applied migration. See [PHASE4.md](PHASE4.md) for verification queries, optional demonstration records and tests.

```bash
npm ci
npm run dev -- -H 127.0.0.1
```

Open [ONE locally](http://127.0.0.1:3000). Use Workspace → CRM overview after signing in. Keep this origin consistent with the Supabase email callback URL. For Vercel, configure the same environment variables and the deployed URL in Supabase Auth. Never commit `.env.local` or secret keys.

## Roadmap

- [x] Interactive frontend
- [x] AI conversation engine
- [x] Supabase authentication and persistence
- [x] Internal CRM implementation
- [ ] Inventory management
- [ ] Agent tool calling and business automation
- [ ] Evaluation and production readiness

---

**Final Year Project · BS Artificial Intelligence · QUEST Nawabshah · 2026–2027**
