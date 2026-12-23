import { createFileRoute, Link, useNavigate, useSearch, redirect as routeRedirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Mail, Lock } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import { supabase } from "@/integrations/supabase/client";
import { clearIntendedPlan, intendedOfferPath, readIntendedPlan } from "@/lib/intended-plan";
import { AuthShell, authButtonClass, authFieldClass } from "@/components/landing/auth-shell";
import { toast } from "sonner";
import { reportAuthFailure } from "@/lib/security.functions";


type Search = { redirect?: string };

export const Route = createFileRoute("/auth")({
  beforeLoad: ({ search }) => {
    if (search.redirect === "/comercial" || search.redirect?.startsWith("/comercial/")) {
      throw routeRedirect({ to: "/comercial-login", search: { redirect: search.redirect }, replace: true });
    }
    // A app MM Atendimento tem a sua própria entrada (fica dentro da app instalada).
    if (search.redirect === "/atendimento" || search.redirect?.startsWith("/atendimento?")) {
      throw routeRedirect({ to: "/atendimento-login", replace: true });
    }
  },
  validateSearch: (s: Record<string, unknown>): Search => ({
    redirect: typeof s.redirect === "string" ? s.redirect : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Entrar — MM Club" },
      { name: "description", content: "Entra no ecossistema privado da Marca Milionária." },
      { property: "og:title", content: "Entrar — MM Club" },
      { property: "og:description", content: "Entra no ecossistema privado da Marca Milionária." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { redirect } = useSearch({ from: "/auth" });
  const [joinIntent, setJoinIntent] = useState<ReturnType<typeof readIntendedPlan>>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeEmail, setActiveEmail] = useState<string | null>(null);

  useEffect(() => {
    setJoinIntent(readIntendedPlan());
    supabase.auth.getSession().then(({ data }) => {
      setActiveEmail(data.session?.user?.email ?? null);
    });
  }, []);

  async function switchAccount() {
    await supabase.auth.signOut();
    setActiveEmail(null);
    setEmail("");
    setPassword("");
    toast.success("Sessão terminada. Entra com outra conta.");
  }



  async function sendReset() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setFormError("Escreve o teu email primeiro.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      // Uniform response: never reveal whether the email exists.
      if (error && /rate limit|too many/i.test(error.message)) throw error;
      toast.success(
        "Se existir uma conta com esse email, enviámos instruções para definir uma nova palavra-passe.",
      );
    } catch (err) {
      const message = getAuthErrorMessage(err);
      setFormError(message);
      toast.error(message);
      void reportAuthFailure({ data: { stage: "recovery" } }).catch(() => {});
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {

    e.preventDefault();
    setFormError(null);
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) throw error;
      if (!data.session) throw new Error("Sessão não criada. Tenta novamente.");
      const intended = readIntendedPlan();
      if (redirect) {
        navigate({ to: redirect });
        return;
      }
      if (intended) {
        // Só retomamos o plano se a conta ainda não tiver subscrição ativa.
        const { data: subs } = await supabase
          .from("billing_subscriptions")
          .select("status")
          .eq("user_id", data.session.user.id)
          .in("status", ["active", "trialing", "past_due", "grace_period"])
          .limit(1);
        if (subs && subs.length > 0) {
          clearIntendedPlan();
        } else {
          const offerPath = intendedOfferPath(intended);
          navigate(
            offerPath
              ? ({ to: offerPath } as never)
              : { to: "/checkout", search: { plan: intended.slug } },
          );
          return;
        }
      }
      navigate({ to: "/dashboard" });

    } catch (err) {
      const message = getAuthErrorMessage(err);
      setFormError(message);
      toast.error(message);
      void reportAuthFailure({
        data: { stage: "login" },
      }).catch(() => {});
    } finally {
      setLoading(false);
    }

  }




  return (
    <AuthShell
      eyebrow="Área do aluno"
      title="Bem-vindo de volta ao"
      accent="MM Club."
      subtitle="Entra com o email e a palavra-passe da tua conta para continuar onde ficaste."
    >
      {activeEmail && (
        <div className="mt-8 rounded-[6px] border border-border bg-surface-1 p-4">
          <p className="text-sm text-muted-foreground">
            Sessão ativa como <span className="font-medium text-foreground">{activeEmail}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate({ to: redirect ?? "/dashboard" })}
              className="rounded-[6px] bg-[oklch(0.24_0.05_245)] px-4 py-2 text-sm font-medium text-white"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={switchAccount}
              className="rounded-[6px] border border-border bg-white px-4 py-2 text-sm font-medium"
            >
              Entrar com outra conta
            </button>
          </div>
        </div>
      )}

      {!activeEmail && (
        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          <Field
            label="Email"
            icon={Mail}
            type="email"
            value={email}
            onChange={(value) => {
              setEmail(value);
              setFormError(null);
            }}
            autoComplete="email"
            placeholder="o-teu-email@exemplo.com"
            required
          />
          <div>
            <Field
              label="Palavra-passe"
              icon={Lock}
              type="password"
              value={password}
              onChange={(value) => {
                setPassword(value);
                setFormError(null);
              }}
              autoComplete="current-password"
              required
              minLength={6}
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={sendReset}
                disabled={loading}
                className="text-xs font-medium text-primary underline-offset-4 transition hover:underline disabled:opacity-50"
              >
                Esqueci-me da palavra-passe
              </button>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[6px] border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className={authButtonClass}>
            {loading ? "A entrar…" : "Entrar"}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </button>
        </form>
      )}

      {!activeEmail && (
        <p className="mt-8 text-sm text-muted-foreground">
          Ainda não és aluno?{" "}
          <Link to="/aplicacao" className="font-semibold text-foreground underline decoration-primary decoration-2 underline-offset-4">
            Candidata-te ao MM Club
          </Link>
        </p>
      )}
    </AuthShell>
  );
}

function getAuthErrorMessage(err: unknown) {
  const raw = err instanceof Error ? err.message : "Erro inesperado";
  const normalized = raw.toLowerCase();

  if (normalized.includes("invalid login credentials")) {
    return "Email ou palavra-passe incorretos. Confirma os dados e tenta novamente.";
  }
  if (normalized.includes("banned")) {
    return "Esta conta está bloqueada. Fala connosco em mmclub.pt/suporte.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Confirma o teu email antes de entrar.";
  }
  if (normalized.includes("rate limit") || normalized.includes("too many")) {
    return "Muitas tentativas seguidas. Espera alguns minutos e tenta novamente.";
  }
  if (
    normalized.includes("already registered") ||
    normalized.includes("already exists") ||
    normalized.includes("user already")
  ) {
    // Uniform message: never confirm whether an email is registered.
    return "Não foi possível concluir o registo com esses dados. Se já tens conta, entra ou recupera a palavra-passe.";
  }
  if (normalized.includes("password") && normalized.includes("weak")) {
    return "Escolhe uma palavra-passe mais forte (mínimo 8 caracteres, evita passwords comuns).";
  }
  if (normalized.includes("pwned") || normalized.includes("compromised")) {
    return "Essa palavra-passe apareceu em fugas de dados conhecidas. Escolhe outra.";
  }

  // Never surface raw backend errors to the browser.
  return "Não foi possível concluir a operação. Confirma os dados e tenta novamente.";
}

function Field({
  label,
  icon: Icon,
  type = "text",
  value,
  onChange,
  autoComplete,
  required,
  minLength,
  placeholder,
}: {
  label: string;
  icon: typeof Mail;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="group relative mt-2">
        <Icon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition group-focus-within:text-primary" />
        {type === "password" ? (
          <PasswordInput
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete={autoComplete}
            required={required}
            minLength={minLength}
            placeholder={placeholder}
            className={authFieldClass}
          />
        ) : (
          <input
            type={type}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete={autoComplete}
            required={required}
            minLength={minLength}
            placeholder={placeholder}
            className={authFieldClass}
          />
        )}
      </div>
    </label>
  );
}
