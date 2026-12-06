import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Clock, Loader2, Mail } from "lucide-react";
import { MMLogo } from "@/components/mm/logo";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { SUPPORT_INBOX, SUPPORT_TOPICS, sendSupportContact } from "@/lib/support-contact.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suporte")({
  head: () => ({
    meta: [
      { title: "Suporte | MM Club" },
      {
        name: "description",
        content: "Fala com a equipa do MM Club: acesso à conta, pagamentos, reembolsos, aulas e ferramentas.",
      },
    ],
  }),
  component: SupportPage,
});

type Topic = (typeof SUPPORT_TOPICS)[number];

const label = "mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground";

function SupportPage() {
  const startedAt = useRef(Date.now());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState<Topic | "">("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [noAccess, setNoAccess] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).has("sem_acesso")) { setNoAccess(true); setTopic("Acesso à conta"); } }, []);

  // Se a pessoa já tem sessão iniciada, preenche o nome e o email.
  useEffect(() => {
    supabase.auth
      .getUser()
      .then(({ data }) => {
        const u = data.user;
        if (!u) return;
        if (u.email) setEmail((v) => v || u.email!);
        const meta = u.user_metadata as { full_name?: string; name?: string } | undefined;
        const n = meta?.full_name || meta?.name;
        if (n) setName((v) => v || n);
      })
      .catch(() => {});
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!topic) return setError("Escolhe o assunto.");
    if (message.trim().length < 10) return setError("Escreve um pouco mais sobre o que precisas.");
    setStatus("sending");
    try {
      const res = await sendSupportContact({
        data: { name, email, phone, topic, message, website, startedAt: startedAt.current },
      });
      if (res.ok) {
        setStatus("sent");
        return;
      }
      setError(
        res.error === "limit"
          ? "Recebemos várias mensagens deste dispositivo. Tenta de novo daqui a uma hora ou escreve para " +
              SUPPORT_INBOX +
              "."
          : "Não foi possível enviar agora. Tenta de novo ou escreve para " + SUPPORT_INBOX + ".",
      );
    } catch {
      setError("Confirma o nome e o email e tenta de novo.");
    }
    setStatus("idle");
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex justify-center border-b border-border py-6">
        <Link to="/" aria-label="MM Club">
          <MMLogo size={40} />
        </Link>
      </header>

      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-10 md:grid-cols-[280px_1fr] md:px-6">
        {noAccess && (
          <div className="rounded-2xl border border-primary/40 bg-primary/5 p-5 md:col-span-2">
            <p className="font-semibold">A tua conta ainda não tem acesso ao MM Club.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Se já compraste ou fazes parte da equipa, escreve-nos aqui em baixo com o email da tua conta e damos-te acesso.{" "}
              <button type="button" className="underline underline-offset-2" onClick={() => supabase.auth.signOut().then(() => { window.location.href = "/auth"; })}>
                Entrar com outra conta
              </button>
            </p>
          </div>
        )}
        <aside className="md:pt-1">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">MM Club</p>
          <h1 className="mt-2 font-display text-3xl font-semibold uppercase leading-tight sm:text-4xl">Suporte</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            Conta-nos o que precisas. A tua mensagem chega à equipa do MM Club e respondemos para o teu email.
          </p>

          <ul className="mt-8 space-y-4 text-sm">
            <li className="flex gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="text-muted-foreground">
                <strong className="block text-foreground">Resposta até 5 dias úteis</strong>
                Normalmente bem mais depressa.
              </span>
            </li>
            <li className="flex gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="text-muted-foreground">
                <strong className="block text-foreground">Preferes email?</strong>
                <a className="underline underline-offset-2" href={`mailto:${SUPPORT_INBOX}`}>
                  {SUPPORT_INBOX}
                </a>
              </span>
            </li>
          </ul>

          <p className="mt-8 text-sm text-muted-foreground">
            Pedidos de cancelamento e reembolso seguem os{" "}
            <Link to="/termos" className="font-medium text-foreground underline underline-offset-2">
              Termos do MM Club
            </Link>
            .
          </p>
        </aside>

        <main className="min-w-0">
          {status === "sent" ? (
            <div className="rounded-2xl border border-border p-8 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
              <h2 className="mt-4 font-display text-xl font-semibold uppercase tracking-wide">Mensagem enviada</h2>
              <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
                Obrigado, {name.split(" ")[0] || "recebemos a tua mensagem"}. Vamos responder para{" "}
                <strong className="text-foreground">{email}</strong>.
              </p>
              <Link to="/" className="mt-6 inline-block text-sm font-semibold text-primary underline underline-offset-4">
                Voltar ao MM Club
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-5 rounded-2xl border border-border p-5 sm:p-8" noValidate={false}>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="s-name" className={label}>
                    Nome
                  </label>
                  <Input id="s-name" required minLength={2} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="s-email" className={label}>
                    Email
                  </label>
                  <Input id="s-email" type="email" required maxLength={320} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>

              <div>
                <label htmlFor="s-phone" className={label}>
                  Telemóvel <span className="font-normal normal-case tracking-normal">(opcional)</span>
                </label>
                <Input id="s-phone" type="tel" maxLength={40} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>

              <div>
                <span className={label}>Assunto</span>
                <div className="flex flex-wrap gap-2">
                  {SUPPORT_TOPICS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTopic(t)}
                      aria-pressed={topic === t}
                      className={cn(
                        "rounded-full border px-3.5 py-2 text-sm transition-colors",
                        topic === t
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="s-message" className={label}>
                  Mensagem
                </label>
                <Textarea
                  id="s-message"
                  required
                  minLength={10}
                  maxLength={5000}
                  rows={7}
                  placeholder="Explica o que aconteceu. Se for sobre um pagamento, indica a data e o valor."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              {/* Campo escondido contra spam: as pessoas não o veem, os robôs preenchem-no. */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="s-website">Website</label>
                <input id="s-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={status === "sending"}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto"
              >
                {status === "sending" && <Loader2 className="h-4 w-4 animate-spin" />}
                {status === "sending" ? "A enviar…" : "Enviar mensagem"}
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
