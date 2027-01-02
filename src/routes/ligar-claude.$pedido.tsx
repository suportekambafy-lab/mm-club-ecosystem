import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { AuthShell, authButtonClass } from "@/components/landing/auth-shell";
import { supabase } from "@/integrations/supabase/client";
import { approveClaudeConnection } from "@/lib/claude-connector/approve.functions";

export const Route = createFileRoute("/ligar-claude/$pedido")({
  head: () => ({
    meta: [
      { title: "Ligar o Claude | MM Club" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ConnectClaudePage,
});

function ConnectClaudePage() {
  const { pedido } = Route.useParams();
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? null));
  }, []);

  async function approve() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await approveClaudeConnection({ data: { pedido } });
      window.location.assign(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível ligar. Tenta outra vez.");
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Ligação ao Claude"
      title="Mostrar o faturamento"
      accent="no teu iPhone."
      subtitle="O Claude (claude.ai) pede para ler os totais do faturamento do MM Club."
    >
      <ul className="mt-8 space-y-2 text-sm text-muted-foreground">
        <li>Vê os totais de vendas, a meta do mês e o produto e valor das últimas vendas.</li>
        <li>Não vê nomes, emails ou telefones de clientes.</li>
        <li>Não consegue alterar nada no MM Club.</li>
      </ul>
      {email === undefined ? (
        <Loader2 className="mt-8 h-5 w-5 animate-spin" aria-label="A carregar" />
      ) : email === null ? (
        <Link
          to="/auth"
          search={{ redirect: `/ligar-claude/${pedido}` }}
          className={`${authButtonClass} mt-8`}
        >
          Entrar para continuar
        </Link>
      ) : (
        <>
          <p className="mt-8 text-sm text-muted-foreground">
            Sessão ativa como <span className="font-medium text-foreground">{email}</span>
          </p>
          <button
            type="button"
            onClick={approve}
            disabled={busy}
            className={`${authButtonClass} mt-3`}
          >
            {busy ? "A ligar…" : "Autorizar"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
    </AuthShell>
  );
}
