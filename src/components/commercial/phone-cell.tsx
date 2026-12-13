import { Copy } from "lucide-react";
import { toast } from "sonner";
import { toInternationalPhone } from "@/lib/commercial/phone-display";
import { cn } from "@/lib/utils";

/** Telefone com indicativo + botão de copiar (Vendas e Utilizadores). Não abre a linha ao clicar. */
export function PhoneCell({
  phone,
  className,
}: {
  phone: string | null | undefined;
  className?: string;
}) {
  const p = toInternationalPhone(phone);
  if (!p) return <span className={cn("text-muted-foreground", className)}>—</span>;
  const value = p.e164 ?? p.label.replace(/\s/g, "");
  const copy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(value).then(
      () => toast.success("Telefone copiado"),
      () => toast.error("Não foi possível copiar"),
    );
  };
  return (
    <span
      className={cn("inline-flex items-center gap-1 whitespace-nowrap", className)}
      onClick={(e) => e.stopPropagation()}
    >
      {p.e164 ? (
        <a
          href={`tel:${p.e164}`}
          className="tabular-nums hover:underline"
          title={p.guessed ? "Indicativo deduzido (o número foi guardado sem +)" : undefined}
        >
          {p.label}
        </a>
      ) : (
        <span className="tabular-nums text-muted-foreground" title="Sem indicativo do país">
          {p.label}
        </span>
      )}
      <button
        type="button"
        onClick={copy}
        aria-label={`Copiar ${value}`}
        title="Copiar"
        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
