import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, FileSignature, Mail, MessageCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { parseEuros } from "@/lib/commercial/register-sale-rules";
import {
  ACCESS_LABEL,
  contractMessage,
  whatsappLink,
  type ContractAccess,
} from "@/lib/contract/contract-rules";
import {
  commercialContracts,
  resendSignedContract,
  saleContract,
  saveSaleContract,
  staffContractPdf,
} from "@/lib/contract/contract.functions";
import { savePdf } from "@/lib/contract/save-file";
import { cn } from "@/lib/utils";

type Contract = NonNullable<Awaited<ReturnType<typeof saleContract>>>;
const FIELD =
  "mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";
const LABEL = "block text-[13px] font-medium text-foreground/80";
const LIST_KEY = ["commercial-contracts"];
const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });
const linkOf = (c: { token: string }) => `${window.location.origin}/contrato/${c.token}`;
const fail = (e: unknown, text: string) => toast.error(e instanceof Error ? e.message : text);

async function copyLink(c: { token: string }) {
  try {
    await navigator.clipboard.writeText(linkOf(c));
    toast.success("Link do contrato copiado.");
  } catch {
    window.prompt("Copia o link do contrato:", linkOf(c));
  }
}

export function ContractState({ c }: { c: Pick<Contract, "signed_at" | "opened_at"> }) {
  const [text, cls] = c.signed_at
    ? ["Assinado", "bg-[oklch(0.95_0.05_160)] text-[oklch(0.4_0.11_160)]"]
    : c.opened_at
      ? ["Aberto, por assinar", "bg-[oklch(0.95_0.04_250)] text-[oklch(0.45_0.16_255)]"]
      : ["Por assinar", "bg-muted text-muted-foreground"];
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium",
        cls,
      )}
    >
      {text}
    </span>
  );
}

/** O que se faz com um contrato: enviar o link enquanto falta assinar; depois, abrir o PDF ou reenviá-lo. */
export function ContractActions({
  c,
  onDone,
  compact = false,
}: {
  c: Contract;
  onDone: () => void;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<"pdf" | "email" | null>(null);
  const size = compact ? "sm" : "default";
  if (!c.signed_at)
    return (
      <div className="flex flex-wrap gap-2">
        <Button type="button" size={size} variant={compact ? "outline" : "default"} asChild>
          <a
            href={whatsappLink(c.phone, contractMessage(c.name, linkOf(c)))}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle className="mr-1.5 h-4 w-4" />
            WhatsApp
          </a>
        </Button>
        <Button type="button" size={size} variant="outline" onClick={() => void copyLink(c)}>
          <Copy className="mr-1.5 h-4 w-4" />
          Copiar link
        </Button>
      </div>
    );
  async function run(kind: "pdf" | "email") {
    setBusy(kind);
    try {
      if (kind === "pdf") savePdf(await staffContractPdf({ data: { id: c.id } }));
      else {
        const r = await resendSignedContract({ data: { id: c.id } });
        toast.success(`Contrato enviado para ${r.email}.`);
        onDone();
      }
    } catch (e) {
      fail(e, "Não foi possível concluir.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size={size}
        variant="outline"
        disabled={busy !== null}
        onClick={() => void run("pdf")}
      >
        <Download className="mr-1.5 h-4 w-4" />
        {busy === "pdf" ? "A preparar…" : "PDF"}
      </Button>
      <Button
        type="button"
        size={size}
        variant="outline"
        disabled={busy !== null}
        onClick={() => void run("email")}
      >
        <Mail className="mr-1.5 h-4 w-4" />
        {busy === "email" ? "A enviar…" : c.emailed_at ? "Reenviar email" : "Enviar email"}
      </Button>
    </div>
  );
}

export type ContractSale = {
  kind: "mmpay" | "lead";
  id: string;
  buyer: string | null;
  email: string | null;
  phone?: string | null;
  product: string | null;
  grossCents: number;
  plan: { cycles: number | null } | null;
};

/** Contrato dentro da ficha da venda (Victor, 31/12/2026): os dados já vêm da venda, o closer confirma e envia o link. */
export function SaleContract({ sale }: { sale: ContractSale }) {
  const qc = useQueryClient();
  const key = ["commercial-sale-contract", sale.kind, sale.id];
  const q = useQuery({
    queryKey: key,
    queryFn: () => saleContract({ data: { kind: sale.kind, saleId: sale.id } }),
    retry: 1,
  });
  const [editing, setEditing] = useState(false);
  const c = q.data;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: LIST_KEY });
  };
  return (
    <section className="space-y-4 rounded-2xl border border-border p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold">
          <FileSignature className="h-4 w-4 text-primary" />
          Contrato
        </h3>
        {c && <ContractState c={c} />}
        {c && <span className="text-xs tabular-nums text-muted-foreground">{c.code}</span>}
      </div>
      {q.isLoading && <p className="text-[13px] text-muted-foreground">A carregar…</p>}
      {q.isError && <p className="text-[13px] text-muted-foreground">{q.error.message}</p>}
      {q.isSuccess && !c && !editing && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-muted-foreground">
            O cliente ainda não tem contrato desta venda.
          </p>
          <Button type="button" onClick={() => setEditing(true)}>
            Criar contrato
          </Button>
        </div>
      )}
      {q.isSuccess && editing && !c?.signed_at && (
        <ContractForm
          sale={sale}
          current={c ?? null}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            qc.setQueryData(key, saved);
            setEditing(false);
            refresh();
          }}
        />
      )}
      {c && !editing && (
        <>
          <p className="text-[13px] text-muted-foreground">
            {c.signed_at ? (
              <>
                Assinado por <b className="text-foreground">{c.name}</b> a {when(c.signed_at)}.{" "}
                {c.emailed_at
                  ? `Cópia enviada para ${c.email}.`
                  : "A cópia ainda não saiu por email."}
              </>
            ) : (
              <>
                <b className="text-foreground">{c.name}</b>, {c.terms.product},{" "}
                {formatSaleAmount(c.terms.totalCents)}
                {c.terms.installments > 1 ? ` em ${c.terms.installments}x` : ""}, acesso:{" "}
                {ACCESS_LABEL[c.terms.access].toLowerCase()}.
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <ContractActions c={c} onDone={refresh} />
            {!c.signed_at && (
              <Button type="button" variant="ghost" onClick={() => setEditing(true)}>
                Corrigir dados
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const euros = (cents: number) =>
  (cents / 100).toLocaleString("pt-PT", {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
    useGrouping: false,
  });

function ContractForm({
  sale,
  current,
  onSaved,
  onCancel,
}: {
  sale: ContractSale;
  current: Contract | null;
  onSaved: (c: Contract) => void;
  onCancel: () => void;
}) {
  const t = current?.terms;
  const [f, setF] = useState({
    name: current?.name ?? sale.buyer ?? "",
    email: current?.email ?? sale.email ?? "",
    phone: current?.phone ?? sale.phone ?? "",
    product: t?.product ?? sale.product ?? "",
    amount: euros(t?.totalCents ?? sale.grossCents),
    installments: String(t?.installments ?? sale.plan?.cycles ?? 1),
    access: (t?.access ?? "6") as ContractAccess,
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const totalCents = parseEuros(f.amount);
  const installments = Math.round(Number(f.installments));
  const missing =
    f.name.trim().length < 3
      ? "Escreve o nome do cliente."
      : !/^\S+@\S+\.\S+$/.test(f.email.trim())
        ? "Escreve o email do cliente."
        : f.product.trim().length < 2
          ? "Escreve o programa."
          : !totalCents
            ? "Escreve o valor total."
            : !(installments >= 1 && installments <= 36)
              ? "Prestações: de 1 a 36."
              : null;
  async function save() {
    if (missing || !totalCents) return;
    setBusy(true);
    try {
      onSaved(
        await saveSaleContract({
          data: {
            kind: sale.kind,
            saleId: sale.id,
            name: f.name,
            email: f.email,
            phone: f.phone.trim() || null,
            terms: { product: f.product, totalCents, installments, access: f.access },
          },
        }),
      );
      toast.success(
        current
          ? "Contrato corrigido. O link é o mesmo."
          : "Contrato criado. Envia o link ao cliente.",
      );
    } catch (e) {
      fail(e, "Não foi possível guardar o contrato.");
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted-foreground">
        Confirma os dados: é isto que o cliente vai assinar.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={LABEL}>
          Nome completo
          <input
            value={f.name}
            maxLength={120}
            onChange={(e) => set("name", e.target.value)}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          E-mail
          <input
            type="email"
            value={f.email}
            onChange={(e) => set("email", e.target.value)}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          WhatsApp
          <input
            inputMode="tel"
            maxLength={40}
            value={f.phone}
            onChange={(e) => set("phone", e.target.value)}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Programa
          <input
            value={f.product}
            maxLength={160}
            onChange={(e) => set("product", e.target.value)}
            className={FIELD}
          />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={LABEL}>
          Valor total (€)
          <input
            inputMode="decimal"
            value={f.amount}
            onChange={(e) => set("amount", e.target.value)}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Prestações
          <input
            type="number"
            min={1}
            max={36}
            value={f.installments}
            onChange={(e) => set("installments", e.target.value)}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Acesso
          <select
            value={f.access}
            onChange={(e) => set("access", e.target.value as ContractAccess)}
            className={FIELD}
          >
            {(Object.keys(ACCESS_LABEL) as ContractAccess[]).map((k) => (
              <option key={k} value={k}>
                {ACCESS_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {missing && <p className="mr-auto text-xs text-muted-foreground">{missing}</p>}
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="button" disabled={busy || Boolean(missing)} onClick={() => void save()}>
          {busy ? "A guardar…" : current ? "Guardar" : "Criar link"}
        </Button>
      </div>
    </div>
  );
}

/** Aba Contratos, em Vendas: quem já assinou e quem falta. */
export function ContractsList() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: LIST_KEY,
    queryFn: () => commercialContracts(),
    refetchInterval: 60_000,
    retry: 1,
  });
  const [needle, setNeedle] = useState("");
  const [state, setState] = useState<"" | "falta" | "assinado">("");
  const all = q.data ?? [];
  const text = needle.trim().toLocaleLowerCase("pt");
  const rows = all.filter(
    (c) =>
      (!state || (state === "assinado") === Boolean(c.signed_at)) &&
      (!text ||
        [c.name, c.email, c.phone, c.code].some((v) => v?.toLocaleLowerCase("pt").includes(text))),
  );
  const signed = all.filter((c) => c.signed_at).length;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {q.data
          ? `${signed} ${signed === 1 ? "assinado" : "assinados"}, ${all.length - signed} por assinar. `
          : ""}
        Para criar um contrato, abre a venda na Visão geral.{" "}
        <a
          href="/contrato/exemplo"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Ver um exemplo
        </a>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[170px] flex-1 sm:max-w-[320px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label="Procurar contrato"
            placeholder="Procurar por nome, email ou código"
            value={needle}
            onChange={(e) => setNeedle(e.target.value)}
            className={cn(FIELD, "mt-0 pl-9")}
          />
        </label>
        <select
          aria-label="Estado"
          value={state}
          onChange={(e) => setState(e.target.value as typeof state)}
          className={cn(FIELD, "mt-0 w-auto")}
        >
          <option value="">Todos</option>
          <option value="falta">Por assinar</option>
          <option value="assinado">Assinados</option>
        </select>
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {rows.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 text-sm">
            <div className="min-w-0 flex-1 basis-56">
              <p className="truncate font-semibold">{c.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {c.terms.product}, {formatSaleAmount(c.terms.totalCents)}
              </p>
            </div>
            <div className="basis-44">
              <ContractState c={c} />
              <p className="mt-1 text-xs text-muted-foreground">
                {c.signed_at
                  ? `a ${when(c.signed_at)}${c.emailed_at ? "" : ", email por enviar"}`
                  : `criado por ${c.creator} a ${when(c.created_at)}`}
              </p>
            </div>
            <ContractActions
              compact
              c={c}
              onDone={() => void qc.invalidateQueries({ queryKey: LIST_KEY })}
            />
          </li>
        ))}
        {!rows.length && (
          <li className="py-12 text-center text-sm text-muted-foreground">
            {q.isError
              ? q.error.message
              : q.isLoading
                ? "A carregar…"
                : all.length
                  ? "Nenhum contrato com estes filtros."
                  : "Ainda não há contratos."}
          </li>
        )}
      </ul>
    </div>
  );
}
