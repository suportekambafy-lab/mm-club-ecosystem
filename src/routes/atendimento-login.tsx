import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Loader2, Lock, Mail } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import { loginErrorMessage } from "@/lib/commercial/login-error";
import { supabase } from "@/integrations/supabase/client";
import { agentSession } from "@/lib/support-agent.functions";
import { Button } from "@/components/ui/button";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { useNavyChrome } from "@/components/landing/navy-chrome";

/** Entrada da app MM Atendimento: fica dentro da app instalada (âmbito /atendimento). */
export const Route = createFileRoute("/atendimento-login")({
  head: () => ({ meta: [
    { title: "Entrar — Atendimento MM Club" },
    { name: "description", content: "Entrada reservada à equipa de atendimento MM Club." },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: SupportLogin,
});

function SupportLogin() {
  useNavyChrome();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const checkAccess = useServerFn(agentSession);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hasSession, setHasSession] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => { if (active) setHasSession(Boolean(data.user)); });
    return () => { active = false; };
  }, []);

  async function enter(existing = false) {
    setLoading(true); setError(null); setNotice(null);
    try {
      if (!existing) {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        if (authError || !data.session) { setError(loginErrorMessage(authError)); return; }
        setHasSession(true);
      }
      try { await checkAccess(); }
      catch { setError("Esta conta não tem acesso ao atendimento. Contacta o administrador."); return; }
      // A sessão do portal fica em cache: limpar para ler a conta nova.
      queryClient.removeQueries({ queryKey: ["atendimento"] });
      await navigate({ to: "/atendimento", replace: true });
    } catch { setError("Não foi possível entrar. Tenta novamente."); }
    finally { setLoading(false); }
  }

  async function switchAccount() {
    setLoading(true); setError(null);
    try {
      await queryClient.cancelQueries(); queryClient.clear();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setHasSession(false); setPassword("");
    } catch { setError("Não foi possível terminar a sessão. Tenta novamente."); }
    finally { setLoading(false); }
  }

  async function reset() {
    if (!email.trim()) { setError("Escreve o teu email primeiro."); return; }
    setLoading(true); setError(null); setNotice(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${window.location.origin}/reset-password` });
      if (error) throw error;
      setNotice("Se existir uma conta com esse email, receberás instruções para recuperar a palavra-passe.");
    } catch { setError("Não foi possível enviar as instruções. Tenta novamente mais tarde."); }
    finally { setLoading(false); }
  }

  return <div className="admin-shell commercial-shell min-h-screen bg-background text-foreground">
    <header className="commercial-login-head flex items-center justify-between border-b border-border px-5 py-5 sm:px-10"><Link to="/" className="flex items-center gap-3"><img src={mmIconGold} alt="" className="h-9 w-9" /><span className="text-lg font-semibold">MM Club</span></Link><Button asChild variant="ghost" size="sm"><Link to="/"><ArrowLeft />Voltar ao site</Link></Button></header>
    <main className="mx-auto w-full max-w-md px-6 py-16 sm:py-24">
      <p className="mb-4 text-xs font-medium text-commercial-accent">EQUIPA DE ATENDIMENTO</p><h1 className="commercial-page-heading">Entrar no atendimento</h1>
      <p className="mt-3 text-sm text-muted-foreground">Acesso reservado à equipa de atendimento e administradores.</p>
      {hasSession ? <div className="mt-8 space-y-3"><Button disabled={loading} onClick={() => void enter(true)} className="h-12 w-full">{loading && <Loader2 className="animate-spin" />}Continuar no atendimento<ArrowRight /></Button><Button variant="outline" disabled={loading} className="h-12 w-full" onClick={() => void switchAccount()}>Entrar com outra conta</Button></div> : <form className="mt-8 space-y-5" onSubmit={e => { e.preventDefault(); void enter(); }}>
        <label className="block text-sm font-medium">Email<div className="relative mt-2"><Mail className="pointer-events-none absolute left-3 top-4 h-4 w-4 text-muted-foreground" /><input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} disabled={loading} className="h-12 w-full rounded-md border border-border bg-card pl-10 pr-3 outline-none focus:ring-2 focus:ring-primary" /></div></label>
        <label className="block text-sm font-medium">Palavra-passe<div className="relative mt-2"><Lock className="pointer-events-none absolute left-3 top-4 h-4 w-4 text-muted-foreground" /><PasswordInput required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={loading} className="h-12 w-full rounded-md border border-border bg-card pl-10 pr-3 outline-none focus:ring-2 focus:ring-primary" /></div></label>
        <Button type="submit" disabled={loading} className="h-12 w-full">{loading && <Loader2 className="animate-spin" />}Entrar no atendimento<ArrowRight /></Button>
        <Button type="button" variant="link" className="h-auto px-0 text-muted-foreground" disabled={loading} onClick={() => void reset()}>Esqueci-me da palavra-passe</Button>
      </form>}
      {error && <p role="alert" className="mt-5 text-sm text-destructive">{error}</p>}{notice && <p role="status" className="mt-5 text-sm text-commercial-accent">{notice}</p>}
      <footer className="mt-12 border-t border-border pt-5 text-xs text-muted-foreground">MM Club · Atendimento</footer>
    </main>
  </div>;
}