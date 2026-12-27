"use client";
import { useRef, useState, type FormEvent } from "react";
import { browserClient } from "@/lib/supabase/browser";
import type { PublicConfig } from "@/lib/supabase/config";
import { Signal } from "./signal";
import { Startup, usePageDissolve } from "./pixels";
import { useChatVisuals } from "./chat-visuals";
import { ArrowRight } from "lucide-react";

const titles = {
  login: "Sign in", register: "Create account", forgot: "Reset password", reset: "Set new password",
  verify: "Check your email", recover: "Check your email", workspace: "Workspace unavailable",
  setup: "Connect Supabase",
};
type Screen = keyof typeof titles;

export function Auth({ config, mode }: { config: PublicConfig | null; mode?: string }) {
  const [screen, setScreen] = useState<Screen>(!config ? "setup" : mode === "reset" ? "reset" : mode === "workspace" ? "workspace" : "login");
  const [notice, setNotice] = useState(mode === "expired" ? "That link expired or was opened in a different browser. Request another link." : "");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const avatar = useRef<HTMLDivElement>(null);
  const { main, transition } = usePageDissolve();
  const { visual } = useChatVisuals(null,false);
  const checking = screen === "verify" || screen === "recover";

  function go(next: Screen, message = "") {
    transition(() => { setNotice(message); setScreen(next); }, true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !config) return;
    setBusy(true);
    setNotice("");
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    const auth = browserClient(config).auth;
    const callback = location.origin + "/auth/callback";
    try {
      if (screen === "login") {
        const {error} = await auth.signInWithPassword({email,password});
        if (error) {
          if (error.code === "email_not_confirmed") go("verify", "Verify your email before signing in.");
          else setNotice("Sign-in failed. Check your email and password.");
        } else location.replace("/");
      } else if (screen === "register") {
        const {data,error} = await auth.signUp({email,password,options: {
          emailRedirectTo: callback, data:{full_name:String(fields.get("name")).trim()},
        }});
        if (error) setNotice("Registration failed. Check the email and password or try again later.");
        else if (data.session) location.replace("/");
        else go("verify");
      } else if (screen === "forgot" || screen === "recover") {
        const {error} = await auth.resetPasswordForEmail(email,{redirectTo:callback+"?reset=1"});
        if (error) setNotice("Could not request a link. Please try again later.");
        else go("recover");
      } else if (screen === "verify") {
        const {error} = await auth.resend({type:"signup",email,options:{emailRedirectTo:callback}});
        setNotice(error ? "Please wait before requesting another link." : "Check your inbox for a new link.");
      } else if (screen === "reset") {
        if (password !== fields.get("confirm")) return setNotice("Passwords must match.");
        const {error} = await auth.updateUser({password});
        if (error) setNotice("Could not change the password. Request a fresh reset link.");
        else {
          await auth.signOut({scope:"local"});
          location.replace("/auth");
        }
      } else if (screen === "workspace") {
        await auth.signOut({scope:"local"});
        location.replace("/auth");
      }
    } catch { setNotice("Unable to connect. Please try again."); }
    finally { setBusy(false); }
  }

  return <div className="app-shell auth-shell">
    <Signal visual={visual} composer={form} avatar={avatar} light={false}/>
    <Startup/>
    <header className="header"><div/><div className="wordmark"><strong>ONE<span>.</span></strong><small>BUSINESS WORKSPACE</small></div></header>
    <main ref={main} className="main auth-main">
      <form key={screen} ref={form} onSubmit={submit} className="auth-form">
        <h1>{titles[screen]}<span className="period">.</span></h1>
        {screen === "setup" && <p>Set the Supabase URL and publishable key in <code>.env.local</code>, apply the database migration, then restart ONE.</p>}
        {screen === "workspace" && <p>We couldn’t load your workspace. Check your membership and the Supabase migration, then try again.</p>}
        {checking && <p>Open the {screen === "verify" ? "verification" : "password reset"} link sent to {email} in this browser.</p>}
        {screen === "register" && <label>Full name<input required name="name" autoComplete="name" maxLength={100} pattern=".*\S.*"/></label>}
        {["register","login","forgot"].includes(screen) && <label>Email<input type="email" required value={email} autoComplete="email" onChange={e=>setEmail(e.target.value)}/></label>}
        {["register","login","reset"].includes(screen) && <label>{screen==="reset" ? "New password" : "Password"}<input name="password" type="password" required minLength={screen==="login"?1:8} placeholder={screen==="login"?"":"At least 8 characters"} autoComplete={screen==="login"?"current-password":"new-password"}/></label>}
        {screen==="reset" && <label>Confirm password<input name="confirm" type="password" required minLength={8} autoComplete="new-password"/></label>}
        {notice && <p role="status">{notice}</p>}
        {screen!=="setup" && <button className="new-chat" disabled={busy}>{busy?"Please wait…":checking?"Resend link":screen==="workspace"?"Sign out":screen==="forgot"?"Send reset link":titles[screen]}<ArrowRight size={16}/></button>}
        <div className="auth-links">
          {screen==="login" ? <><button type="button" onClick={()=>go("register")}>Create account</button><button type="button" onClick={()=>go("forgot")}>Forgot password?</button></> :
            screen==="workspace" ? <a href="/">Try again</a> : screen!=="setup" && <button type="button" onClick={()=>go("login")}>Back to sign in</button>}
        </div>
      </form>
    </main>
  </div>;
}
