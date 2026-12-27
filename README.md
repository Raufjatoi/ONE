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

Apply the SQL migrations in `supabase/migrations/` to your Supabase project, then run:

```bash
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). For Vercel, configure the same environment variables and the deployed URL in Supabase Auth. Never commit `.env.local` or secret keys.

## Roadmap

- [x] Interactive frontend
- [x] AI conversation engine
- [x] Supabase authentication and persistence
- [ ] Internal CRM and inventory management
- [ ] Agent tool calling and business automation
- [ ] Evaluation and production readiness

---

**Final Year Project · BS Artificial Intelligence · QUEST Nawabshah · 2026–2027**
