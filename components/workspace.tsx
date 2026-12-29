"use client";

import { useEffect, useRef, useState } from "react";
import { CRM } from "./crm/workspace";
import { Activity, Columns3, ListChecks, ChartNoAxesColumn, RotateCcw, Square, ArrowLeft, ArrowRight, ArrowUp, Database, History, Menu, MessageSquare, Moon, Package, Plus, Settings, ShoppingBag, Sun, Users, X } from "lucide-react";
import { Startup, usePageDissolve } from "./pixels";
import { Answer, CopyAnswer } from "./answer";
import { historyStore, type Home } from "@/lib/storage";
import type { PublicConfig } from "@/lib/supabase/config";
import { browserClient } from "@/lib/supabase/browser";
import { ChatActions, LegacyImport } from "./history";
import { limits } from "@/lib/chat";
import { streamReply } from "@/lib/stream";
import { useChatVisuals } from "./chat-visuals";
import { Signal } from "./signal";
import { createConversation, moduleInfo, prompts, type Conversation, type Message, type Module } from "@/lib/preview";

const nav = [
  { id: "assistant", label: "ONE Assistant", icon: MessageSquare },
  { id: "overview", label: "CRM overview", icon: ChartNoAxesColumn },
  { id: "customers", label: "Customers", icon: Users },
  { id: "leads", label: "Leads", icon: Columns3 },
  { id: "orders", label: "Orders", icon: ShoppingBag },
  { id: "tasks", label: "Tasks", icon: ListChecks },
  { id: "inventory", label: "Inventory", icon: Package },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings },
] as const;
const iconMap = { inventory: Package, customers: Users, orders: ShoppingBag };

export function Workspace({account,config,email,userId}: {
  account:Home; config:PublicConfig; email:string; userId:string;
}) {
  const [client] = useState(() => browserClient(config));
  const store = historyStore(client, account.workspaceId);
  const [logoutFailed,setLogoutFailed] = useState(false);
  useEffect(() => {
    const {data} = client.auth.onAuthStateChange((event,session) => {
      if (event === "SIGNED_OUT" || (session && session.user.id !== userId)) location.replace("/auth");
    });
    return () => data.subscription.unsubscribe();
  }, [client,userId]);
  async function logout() {
    requests.current.forEach(request => request.abort());
    const {error} = await client.auth.signOut({scope:"local"});
    if (error) setLogoutFailed(true);
    else location.replace("/auth");
  }
  const [module, setModule] = useState<Module>("assistant");
  const [drawer, setDrawer] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const { main, transition } = usePageDissolve();
  const [conversations, setConversations] = useState<Conversation[]>(account.chats);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [ready, setReady] = useState(false);
  const effects = useChatVisuals(activeId, module === "assistant");
  const { visual, busy: isPending } = effects;
  const composerRef = useRef<HTMLFormElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const bottom = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      const storedTheme = localStorage.getItem("one.theme");
      if (storedTheme === "dark" || storedTheme === "light") setTheme(storedTheme);
    } catch { /* Corrupt or unavailable storage should not prevent startup. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("one.theme", theme); } catch {}
  }, [theme, ready]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key === "Escape") { setDrawer(false); setMenuOpen(false); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); setDrawer(d => !d);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => { if (drawer) dialog.current?.querySelector<HTMLButtonElement>("button")?.focus(); }, [drawer]);
  const active = conversations.find(c => c.id === activeId);
  const messages = active?.messages || [];
  const thinking = visual.phase === "user-sent" || visual.phase === "agent-thinking";
  const responding = visual.phase === "agent-responding" || visual.phase === "agent-speaking";

  useEffect(() => {
    if (module === "assistant" && messages.length && follow.current) bottom.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [messages.length, activeId, module]);

  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [draft, module]);

  function goTo(page: Module, onEnter?: () => void) {
    setDrawer(false);
    setMenuOpen(false);
    transition(() => {
      follow.current = true;
      effects.input(false);
      setModule(page);
      onEnter?.();
    }, page !== module);
  }
  function newChat() {
    goTo("assistant", () => {
      setActiveId(null);
      setDraft("");
      requestAnimationFrame(() => textarea.current?.focus());
    });
  }
  function openChat(id: string) {
    goTo("assistant", () => { setActiveId(id); setDraft(""); });
  }

  const requests = useRef(new Map<string, AbortController>());
  const [partial, setPartial] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const pendingText = activeId ? partial[activeId] : "";
  const error = activeId ? errors[activeId] : "";
  const last = messages.at(-1);

  useEffect(() => {
    const running = requests.current;
    return () => running.forEach(request => request.abort());
  }, []);
  useEffect(() => {
    if (follow.current && pendingText) bottom.current?.scrollIntoView({ block: "nearest" });
  }, [pendingText]);

  async function generate(chat: Conversation, regenerate = false) {
    const id = chat.id;
    if (requests.current.has(id)) return;
    const controller = new AbortController();
    requests.current.set(id, controller);
    follow.current = true;
    setErrors(prev => ({ ...prev, [id]: "" }));
    if (regenerate) effects.think(id);
    else effects.sent(id, composerRef.current!.getBoundingClientRect());
    let text = "", timer: number | undefined;
    let problem: string | null = null;
    try {
      problem = await streamReply(account.workspaceId, id, chat.messages.at(-1)!, controller.signal, chunk => {
        if (!text) effects.respond(id);
        text += chunk;
        if (timer === undefined) timer = window.setTimeout(() => {
          timer = undefined;
          const snapshot = text;
          setPartial(prev => ({ ...prev, [id]: snapshot }));
        }, 40);
      });
    } catch {
      problem = "Could not reach ONE. Check your connection and try again.";
    } finally {
      clearTimeout(timer);
      requests.current.delete(id);
    }
    if (controller.signal.aborted) problem = "Generation stopped.";
    if (text) {
      const reply: Message = { id: crypto.randomUUID(), role: "assistant", text, createdAt: Date.now(), incomplete: !!problem };
      setConversations(prev => prev.map(c => c.id === id
        ? { ...c, messages: [...chat.messages, reply], updatedAt: Date.now() } : c));
    }
    setPartial(prev => ({ ...prev, [id]: "" }));
    if (problem) {
      setErrors(prev => ({ ...prev, [id]: problem }));
      if (controller.signal.aborted) effects.cancel(id);
      else effects.fail(id);
    } else effects.finish(id);
  }

  function retry() {
    if (!active || isPending) return;
    const turns = last?.role === "assistant" ? messages.slice(0, -1) : messages;
    if (turns.at(-1)?.role === "user") void generate({ ...active, messages: turns }, true);
  }

  function send() {
    const input = draft.trim();
    if (!input || isPending || !composerRef.current) return;
    const conversation = active || createConversation();
    const id = conversation.id;
    const message: Message = { id: crypto.randomUUID(), role: "user", text: input, createdAt: Date.now() };
    const title = conversation.messages.length === 0 ? input.slice(0, 48) + (input.length > 48 ? "…" : "") : conversation.title;
    const updated = { ...conversation, title, messages: [...conversation.messages, message], updatedAt: Date.now() };
    setConversations(prev => [updated, ...prev.filter(c => c.id !== id)]);
    setActiveId(id);
    setDraft("");
    void generate(updated);
  }

  function fillPrompt(query: string) { setDraft(query); requestAnimationFrame(() => textarea.current?.focus()); }

  const composer = (
    <div className="composer-area">
      <form ref={composerRef} className="composer" onSubmit={e => { e.preventDefault(); send(); }}>
        <label className="sr-only" htmlFor="query">Ask ONE</label>
        <textarea id="query" maxLength={limits.input} ref={textarea} value={draft} rows={1} placeholder="Ask ONE anything about your business…"
          onChange={e => { setDraft(e.target.value); effects.input(true); }}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <div className="composer-bottom">
          <span className="model-chip"><span className="agent-mini">1</span> ONE Agent</span>
          <div className="submit-group">{isPending
            ? <button type="button" className="send-button" aria-label="Stop generation" onClick={() => activeId && requests.current.get(activeId)?.abort()}><Square size={15} fill="currentColor"/></button>
            : <><span className="keyhint">Enter to send</span><button type="submit" aria-label="Send message" className="send-button" disabled={!draft.trim()}><ArrowUp size={20}/></button></>}</div>
        </div>
      </form>
      <div className="composer-foot"><span><span className="status-dot" /> Groq · CRM access disabled for chat</span><span>Shift + Enter for a new line</span></div>
    </div>
  );

  return (
    <div className="app-shell" data-state={effects.phase}>
      <Signal visual={{ ...visual, pulses: pendingText?.length > 180 ? 3 : pendingText?.length > 100 ? 2 : 1 }} composer={composerRef} avatar={avatarRef} light={theme === "light"} />
      <Startup />
      <header className="header">
        <div className="header-left">
          <button className="menu-button" aria-label="Open workspace menu" aria-expanded={drawer} aria-controls="workspace-drawer" onClick={() => setDrawer(d => !d)}>
            <Menu size={20} strokeWidth={1.7}/><span>Workspace</span><span className="header-shortcut">Ctrl K</span>
          </button>
        </div>
        <button className="wordmark" onClick={newChat} aria-label="ONE, start a new conversation">
          <strong>ONE<span>.</span></strong><small>BUSINESS WORKSPACE</small>
        </button>
        <div className="header-right">
          <button className="icon-button theme-button" aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={18}/> : <Sun size={18}/>}</button>
          <div className="user-wrap">
            <button className="avatar" aria-label="Account menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}>{account.name.slice(0,1).toUpperCase()}</button>
            {menuOpen && <div className="account-popover"><strong>{account.name}</strong><small>{email}</small><small>{account.business} · {account.role}</small><button onClick={() => goTo("settings")}><Settings size={15}/> Settings</button><button onClick={logout}>Sign out</button>{logoutFailed && <p role="alert">Sign out failed. Try again.</p>}</div>}
          </div>
        </div>
      </header>

      {drawer && <button className="drawer-overlay" aria-label="Close workspace menu" onClick={() => setDrawer(false)}/>}
      <aside ref={dialog} id="workspace-drawer" className={"drawer" + (drawer ? " drawer-open" : "")} aria-hidden={!drawer} inert={!drawer} aria-label="Workspace navigation">
        <div className="drawer-top"><div className="drawer-brand"><span className="agent-mini">1</span><span>ONE Workspace</span></div><button aria-label="Close menu" className="icon-button" onClick={() => setDrawer(false)}><X size={21}/></button></div>
        <button className="new-chat" onClick={newChat}><Plus size={19}/> New conversation <ArrowRight size={16}/></button>
        <nav className="nav-list" aria-label="Main navigation">
          {nav.map(n => <button key={n.id} className={"nav-button" + (n.id === module ? " active" : "")} aria-current={n.id === module ? "page" : undefined} onClick={() => goTo(n.id)}><n.icon size={18} strokeWidth={1.6}/><span>{n.label}</span>{n.id === module && <span className="nav-indicator"/>}</button>)}
        </nav>
        <div className="history">
          <div className="history-label"><History size={14}/> Recent conversations</div>
          {conversations.length === 0 ? <p>No conversations yet.</p> : conversations.map(c => <button key={c.id} className={"history-item" + (c.id === activeId ? " selected" : "")} onClick={() => openChat(c.id)} title={c.title}><MessageSquare size={15}/><span>{c.title}</span></button>)}
        </div>
        <div className="drawer-footer"><span className="status-dot"/> Private history</div>
      </aside>

      <main ref={main} className="main">
        {module === "assistant" ? (
          messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-inner">
                <section className="welcome-hero">
                  <div className="hero-copy">
                    <div className="agent-label"><span className="pixel-mark" aria-hidden="true"/><span>ONE Assistant</span></div>
                    <h1>Your business.<br/>One conversation<span className="period">.</span></h1>
                    <p>Ask about customers, orders, and inventory—all in one place.</p>
                  </div>

                </section>
                <section className="suggestions" aria-label="Suggested questions">
                  {prompts.map(prompt => {
                    const Icon = iconMap[prompt.icon];
                    return <button className="suggestion" key={prompt.title} onClick={() => fillPrompt(prompt.query)}><Icon size={19} strokeWidth={1.6}/><span><strong>{prompt.title}</strong><small>{prompt.detail}</small></span><ArrowRight size={16} className="suggestion-arrow"/></button>;
                  })}
                </section>
                {composer}
              </div>
            </div>
          ) : (
            <section className="chat-view">
              <div className="chat-heading"><div><span className="agent-mini">1</span><span>{active?.title}</span></div>
                {active && !isPending && <ChatActions key={active.id} store={store} chat={active} onChange={title=>{
                  if (title===null) {
                    setConversations(prev=>prev.filter(c=>c.id!==active.id));
                    newChat();
                  } else setConversations(prev=>prev.map(c=>c.id===active.id?{...c,title}:c));
                }}/>}
                <button className="text-button" onClick={newChat}><Plus size={16}/> New chat</button></div>
              <div className="chat-scroll" onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64; }}>
                <div className="messages" aria-live="polite">
                  {messages.map(m => {
                    if (isPending && m === last && m.role === "assistant") return null;
                    return <article className={"message " + m.role} key={m.id}>
                      {m.role === "assistant" && <div className="message-mark">1</div>}
                      <div className="message-content">
                        <div className="message-meta">{m.role === "assistant" ? "ONE" : "You"}{m.preview && <span className="preview-tag">Preview response</span>}</div>
                        {m.role === "user" ? <p>{m.text}</p> : <>
                          {m.text ? <Answer text={m.text}/> : <p>{m.status==="failed"?"Generation failed.":"Response interrupted or still in progress."}</p>}
                          <div className="reply-actions">{m.text && <CopyAnswer text={m.text}/>}
                            {m.incomplete && <span>Incomplete</span>}
                            {m === last && !isPending && <button className="text-button" onClick={retry}><RotateCcw size={13}/> Regenerate</button>}
                          </div>
                        </>}
                      </div>
                    </article>;
                  })}
                  {thinking && <article className="message assistant"><div ref={avatarRef} className="message-mark breathing">1</div><div className="message-content"><div className="message-meta">ONE</div><div className="typing" role="status" aria-label="ONE is thinking"><i/><i/><i/></div></div></article>}
                  {responding && <article className="message assistant" aria-live="off">
                    <div ref={avatarRef} className="message-mark breathing">1</div>
                    <div className="message-content"><div className="message-meta">ONE</div><Answer streaming text={pendingText || ""}/></div>
                  </article>}
                  {error === "Generation stopped." ? <div className="chat-error" role="status">{error}</div> :
                    error && <div className="chat-error" role="alert">
                      <strong>ONE couldn’t finish the reply.</strong>
                      {error}
                    </div>}
                  {!isPending && last?.role === "user" && <button className="text-button" onClick={retry}><RotateCcw size={13}/> Retry response</button>}
                  <div ref={bottom}/>
                </div>
              </div>
              <div className="chat-composer">{composer}</div>
            </section>
          )
        ) : module !== "inventory" && module !== "activity" && module !== "settings" ? (
          <CRM section={module} workspaceId={account.workspaceId} goTo={goTo}/>
        ) : module === "settings" ? (
          <section className="module-page">
            <button className="back-button" onClick={() => goTo("assistant")}><ArrowLeft size={16}/> Back to assistant</button>
            <h1>Settings</h1><p className="module-description">Personalize your workspace.</p>
            <div className="settings-panel">
              <div className="setting-row"><div><h2>Appearance</h2><p>Choose your workspace theme.</p></div><div className="theme-switch"><button className={theme === "light" ? "chosen" : ""} onClick={() => setTheme("light")}><Sun size={16}/> Light</button><button className={theme === "dark" ? "chosen" : ""} onClick={() => setTheme("dark")}><Moon size={16}/> Dark</button></div></div>
              <div className="setting-row"><div><h2>Agent integration</h2><p>Chat uses Groq. Business tools are unavailable.</p></div><span className="integration-state">Chat only</span></div>
              <div className="setting-row"><div><h2>{account.business}</h2><p>{email} · {account.role}</p></div><span className="integration-state">Private chat history</span></div>
              <LegacyImport store={store} email={email}/>
            </div>
          </section>
        ) : (
          <section className="module-page">
            <button className="back-button" onClick={() => goTo("assistant")}><ArrowLeft size={16}/> Back to assistant</button>
            <h1>{moduleInfo[module].name}</h1>
            <p className="module-description">{moduleInfo[module].description}</p>
            <div className="table-preview">
              <div className="table-top"><strong>All {moduleInfo[module].name.toLowerCase()}</strong><span className="integration-state"><span className="status-dot"/> Data not connected</span></div>
              <div className="table-scroll"><table><thead><tr>{moduleInfo[module].columns.map(c => <th key={c}>{c}</th>)}</tr></thead></table></div>
              <div className="empty"><div className="empty-icon"><Database size={24} strokeWidth={1.5}/></div><h2>{moduleInfo[module].empty}</h2><p>{moduleInfo[module].note}</p></div>
            </div>
          </section>
        )}
      </main>
      <footer className="footer"><span>ONE <span className="foot-slash">/</span> FYP-1</span><span>{account.business}</span><button onClick={() => goTo("settings")}>Settings <ArrowRight size={12}/></button></footer>
    </div>
  );
}
