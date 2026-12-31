import { useRouteContext } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, CopyPlus, ImagePlus, Link2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { MmpaySubscriptions } from "@/components/mmpay/subscriptions-panel";
import { firstThenSplit, installmentAmounts, intervalLabel, isValidSchedule, splitInstallments, type BillingInterval } from "@/lib/mmpay/subscription-rules";
import type { MmpayMethod } from "@/lib/mmpay/rules";
import { MAX_BUMP_DESCRIPTION_LENGTH, MAX_BUMP_TITLE_LENGTH, validateOrderBump, type OrderBump } from "@/lib/mmpay/order-bump";
import { LINK_KIND_LABEL, linkInArea, validateLinkKind, type LinkArea, type LinkKind } from "@/lib/mmpay/link-kind";
import { createMmpayLink, deleteMmpayLink, listMmpayLinks, setMmpayLinkActive, updateMmpayLink, uploadMmpayCover } from "@/lib/mmpay.functions";
import { COVER_MIME_TYPES, MAX_COVER_BYTES, MAX_DESCRIPTION_LENGTH } from "@/lib/mmpay/rules";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/billing/types";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";


const inputCls =
  "mt-2 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary";
const labelCls = "text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground";

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    r.readAsDataURL(file);
  });
}

type Purpose = "pagamento" | "sinal";
const PURPOSE_LABEL: Record<Purpose, string> = { pagamento: "Pagamento", sinal: "Sinal" };
const purposeHint = (area: LinkArea): Record<Purpose, string> => ({
  pagamento: `Uma venda normal. O link fica só no ${LINK_KIND_LABEL[area]}.`,
  sinal: "Só reserva o lugar: nunca dá acesso ao MM Club, seja qual for o valor. O acesso vem quando o cliente paga o resto por um link de pagamento. Aparece no Comercial e no Webinar.",
});

/** Página MMpay (links de pagamento), usada no /comercial e no /webinar: cada um mostra os seus links e os sinais. */
export function MmpayAdminPage({ area }: { area: LinkArea }) {
  const { isAdmin, userId } = useRouteContext({ strict: false }) as { isAdmin?: boolean; userId?: string };
  const canManage = (link: { createdBy: string | null }) => Boolean(isAdmin) || link.createdBy === userId;
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [amountEur, setAmountEur] = useState("");
  const [description, setDescription] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [methods, setMethods] = useState<MmpayMethod[]>(["card", "mb_way", "klarna"]);
  const [bumpOn, setBumpOn] = useState(false);
  const [bumpTitle, setBumpTitle] = useState("");
  const [bumpEur, setBumpEur] = useState("");
  const [bumpDescription, setBumpDescription] = useState("");
  const [bumpLifetime, setBumpLifetime] = useState(false);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const kind: LinkKind | null = purpose === "pagamento" ? area : purpose;
  const [purposeFilter, setPurposeFilter] = useState<"all" | Purpose>("all");
  const [uploading, setUploading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [billingType, setBillingType] = useState<"one_time" | "subscription">("one_time");
  const [interval, setBillingInterval] = useState<BillingInterval | "">("");
  const [intervalCount, setIntervalCount] = useState("");
  const [durationKind, setDurationKind] = useState<"" | "indefinite" | "fixed">("");
  const [cycles, setCycles] = useState("");
  const [splitMode, setSplitMode] = useState<"equal" | "first" | "custom">("equal");
  const [firstEur, setFirstEur] = useState("");
  const [customEur, setCustomEur] = useState<string[]>([]);
  const [tab, setTab] = useState<"one_time" | "subscription">("one_time");
  const [formOpen, setFormOpen] = useState(false);
  const [productFilter, setProductFilter] = useState<"all" | "adesao" | "mentoria">("all");

  const loadBump = (b: OrderBump | null | undefined) => {
    setBumpOn(Boolean(b));
    setBumpTitle(b?.title ?? "");
    setBumpEur(b ? String(b.amountCents / 100).replace(".", ",") : "");
    setBumpDescription(b?.description ?? "");
    setBumpLifetime(b?.lifetime ?? false);
  };

  const resetForm = () => {
    setEditingId(null);
    setPurpose(null);
    loadBump(null);
    setTitle("");
    setAmountEur("");
    setDescription("");
    setCoverUrl(null);
    setMethods(["card", "mb_way", "klarna"]);
    setBillingType("one_time");
    setBillingInterval("");
    setIntervalCount("");
    setDurationKind("");
    setCycles("");
    setSplitMode("equal");
    setFirstEur("");
    setCustomEur([]);
  };

  const linksQuery = useQuery({ queryKey: ["mmpay-links"], queryFn: () => listMmpayLinks() });
  const areaLinks = (linksQuery.data ?? []).filter((l) => linkInArea(l.kind, area));
  const amountCents = Math.round(Number(amountEur.replace(",", ".")) * 100);
  const countNum = Number(intervalCount);
  const cyclesNum = Number(cycles);
  const isFixedPlan = billingType === "subscription" && durationKind === "fixed";
  const subscriptionValid =
    interval !== "" && Number.isInteger(countNum) && countNum >= 1 && countNum <= 24 &&
    (durationKind === "indefinite" || (isFixedPlan && Number.isInteger(cyclesNum) && cyclesNum >= 1 && cyclesNum <= 600));
  // Com prestações, o campo de valor é o TOTAL da venda; o sistema divide em prestações exatas.
  const toCents = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);
  const scheduleCents: number[] | null =
    !isFixedPlan || !subscriptionValid || splitMode === "equal"
      ? null
      : splitMode === "first"
        ? firstThenSplit(amountCents, cyclesNum, toCents(firstEur))
        : Array.from({ length: cyclesNum }, (_, i) => toCents(customEur[i] ?? ""));
  const scheduleOk = !scheduleCents || isValidSchedule(scheduleCents, amountCents, cyclesNum);
  const customSum = scheduleCents ? scheduleCents.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0) : 0;
  const installments = isFixedPlan && subscriptionValid ? (scheduleCents ?? splitInstallments(amountCents, cyclesNum)) : null;
  const billing =
    billingType === "subscription" && subscriptionValid
      ? {
          type: "subscription" as const,
          interval: interval as BillingInterval,
          intervalCount: countNum,
          totalCycles: durationKind === "fixed" ? cyclesNum : null,
          totalCents: isFixedPlan ? amountCents : null,
          scheduleCents: scheduleCents && scheduleOk ? scheduleCents : null,
        }
      : { type: "one_time" as const };

  const orderBump: OrderBump | null =
    bumpOn && billingType === "one_time"
      ? { title: bumpTitle.trim(), description: bumpDescription.trim() || null, amountCents: toCents(bumpEur), lifetime: bumpLifetime }
      : null;
  const editingCode = editingId ? linksQuery.data?.find((l) => l.id === editingId)?.code : null;
  const bumpError = orderBump ? validateOrderBump(orderBump, { amountCents, subscription: false, code: editingCode }) : null;

  const kindError = validateLinkKind(kind, { subscription: billingType === "subscription", bumpLifetime: Boolean(orderBump?.lifetime) });

  const onCover = async (file: File | undefined) => {
    if (!file) return;
    if (!(COVER_MIME_TYPES as readonly string[]).includes(file.type)) return toast.error("Usa JPG, PNG ou WebP.");
    if (file.size > MAX_COVER_BYTES) return toast.error("A imagem tem de ter até 5 MB.");
    setUploading(true);
    try {
      const { url } = await uploadMmpayCover({
        data: { mime: file.type as (typeof COVER_MIME_TYPES)[number], base64: await toBase64(file) },
      });
      setCoverUrl(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha no envio da imagem.");
    } finally {
      setUploading(false);
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!kind) throw new Error("Escolhe se o link é Pagamento ou Sinal.");
      return createMmpayLink({
        data: { title: title.trim(), description: description.trim() || null, amountCents, coverUrl, billing, paymentMethods: billingType === "subscription" ? ["card"] : methods, orderBump, kind },
      });
    },
    onSuccess: (link) => {
      setPurposeFilter("all");
      toast.success(`Link criado: /pagar/${link.code}`);
      setTab(link.billing.type === "subscription" ? "subscription" : "one_time");
      resetForm();
      setFormOpen(false);
      void qc.invalidateQueries({ queryKey: ["mmpay-links"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (i: { id: string; active: boolean }) => setMmpayLinkActive({ data: i }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["mmpay-links"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingId) throw new Error("Seleciona um produto para editar.");
      return updateMmpayLink({ data: { id: editingId, title: title.trim(), description: description.trim() || null, amountCents, coverUrl, billing, paymentMethods: billingType === "subscription" ? ["card"] : methods, orderBump, kind } });
    },
    onSuccess: () => {
      toast.success("Produto atualizado.");
      resetForm();
      setFormOpen(false);
      void qc.invalidateQueries({ queryKey: ["mmpay-links"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMmpayLink({ data: { id } }),
    onSuccess: () => {
      setConfirmDeleteId(null);
      toast.success("Link eliminado.");
      void qc.invalidateQueries({ queryKey: ["mmpay-links"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const copyLink = async (id: string, code: string) => {
    const url = `https://mmclub.pt/pagar/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 2000);
    } catch {
      toast.error(`Copia manualmente: ${url}`);
    }
  };

  const loadBilling = (b: { type: string; interval?: BillingInterval; intervalCount?: number; totalCycles?: number | null; scheduleCents?: number[] | null }) => {
    const sched = b.scheduleCents?.length ? b.scheduleCents : null;
    setSplitMode(sched ? "custom" : "equal");
    setFirstEur(sched ? String(sched[0] / 100).replace(".", ",") : "");
    setCustomEur(sched ? sched.map((c) => String(c / 100).replace(".", ",")) : []);
    if (b.type === "subscription" && b.interval) {
      setBillingType("subscription");
      setBillingInterval(b.interval);
      setIntervalCount(String(b.intervalCount ?? ""));
      setDurationKind(b.totalCycles ? "fixed" : "indefinite");
      setCycles(b.totalCycles ? String(b.totalCycles) : "");
    } else {
      setBillingType("one_time");
      setBillingInterval("");
      setIntervalCount("");
      setDurationKind("");
      setCycles("");
    }
  };

  type LinkLike = {
    id?: string;
    title: string;
    description: string | null;
    coverUrl: string | null;
    amountCents: number;
    totalCents?: number;
    billing: { type: string; totalCycles?: number | null; totalCents?: number | null; scheduleCents?: number[] | null };
    paymentMethods?: MmpayMethod[];
    orderBump?: OrderBump | null;
    kind?: LinkKind | null;
  };
  /** Com prestações, o formulário edita o valor total; sem prestações, o valor por cobrança. */
  const formAmount = (link: LinkLike) =>
    link.billing.type === "subscription" && link.billing.totalCycles && link.billing.totalCents
      ? link.billing.totalCents
      : link.amountCents;

  const edit = (link: LinkLike & { id: string }) => {
    setEditingId(link.id);
    loadBilling(link.billing as never);
    setPurpose(link.kind === "sinal" ? "sinal" : "pagamento");
    loadBump(link.orderBump);
    setTitle(link.title);
    setDescription(link.description ?? "");
    setCoverUrl(link.coverUrl);
    setMethods(link.billing.type === "subscription" ? ["card", "mb_way", "klarna"] : (link.paymentMethods ?? ["card", "mb_way", "klarna"]));
    setAmountEur(String(formAmount(link) / 100).replace(".", ","));
    setFormOpen(true);
    setTimeout(() => document.getElementById("mmpay-title")?.focus({ preventScroll: true }), 300);
  };

  const duplicate = (link: LinkLike) => {
    setEditingId(null);
    loadBilling(link.billing as never);
    setPurpose(link.kind === "sinal" ? "sinal" : "pagamento");
    loadBump(link.orderBump);
    setTitle(`${link.title} (cópia)`);
    setDescription(link.description ?? "");
    setCoverUrl(link.coverUrl);
    setMethods(link.billing.type === "subscription" ? ["card", "mb_way", "klarna"] : (link.paymentMethods ?? ["card", "mb_way", "klarna"]));
    setAmountEur(String(formAmount(link) / 100).replace(".", ","));
    setFormOpen(true);
    setTimeout(() => document.getElementById("mmpay-price")?.focus(), 300);
    toast.info("Link duplicado — muda o preço e cria.");
  };

  const canSubmit = title.trim().length > 0 && amountCents >= 100 && !uploading && !bumpError && !kindError && purpose !== null && (billingType === "one_time" || (subscriptionValid && scheduleOk));

  // Normaliza para comparar produtos independentemente de acentos ou maiúsculas.
  const normalizeTitle = (s: string) =>
    s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const matchesProduct = (title: string) =>
    productFilter === "all" ||
    (productFilter === "adesao" && normalizeTitle(title).includes("adesao")) ||
    (productFilter === "mentoria" && normalizeTitle(title).includes("mentoria"));
  const visibleLinks = areaLinks
    .filter((l) => (l.billing.type === "subscription") === (tab === "subscription"))
    .filter((l) => tab === "one_time" ? matchesProduct(l.title) : true)
    .filter((l) => purposeFilter === "all" || (l.kind === "sinal") === (purposeFilter === "sinal"));

  return (
    <div className="commercial-enter space-y-9">
      <section className="flex items-start justify-between gap-4 border-b border-border pb-8">
        <div>
          <p className="mb-4 text-xs font-medium text-commercial-accent">PAGAMENTOS</p>
          <h1 className="commercial-page-heading">MMpay</h1>
          <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
            Cria um link de venda com título, capa, descrição e preço. O cliente escolhe como pagar: cartão
            (com Apple Pay e Google Pay), MB WAY ou Klarna em 3 vezes — numa página com a nossa marca.
          </p>
        </div>
        <Button
          type="button"
          size="icon"
          aria-label="Novo link de venda"
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
          className="mt-1 h-11 w-11 shrink-0 rounded-full"
        >
          <Plus className="h-5 w-5" />
        </Button>
      </section>

      <Dialog open={formOpen} onOpenChange={(open) => { setFormOpen(open); if (!open && editingId) resetForm(); }}>
        <DialogContent aria-describedby={undefined} className="commercial-shell max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-lg text-foreground">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">{editingId ? "Editar produto" : "Novo link de venda"}</DialogTitle>
          </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[260px_1fr]">
          <div>
            <span className={labelCls}>Imagem de capa</span>
            {coverUrl ? (
              <div className="relative mt-2">
                <img src={coverUrl} alt="Capa" className="aspect-[16/9] w-full rounded-xl object-cover ring-1 ring-border" />
                <button
                  type="button"
                  onClick={() => setCoverUrl(null)}
                  aria-label="Remover capa"
                  className="absolute right-2 top-2 rounded-full bg-background/90 p-1.5 ring-1 ring-border"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <label className="mt-2 flex aspect-[16/9] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background text-sm text-muted-foreground hover:border-primary">
                <ImagePlus className="h-6 w-6" />
                {uploading ? "A enviar…" : "Carregar imagem"}
                <input
                  type="file"
                  accept={COVER_MIME_TYPES.join(",")}
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => void onCover(e.target.files?.[0])}
                />
              </label>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-[1fr_180px]">
            <div className="md:col-span-2">
              <span className={labelCls}>Este link é um pagamento ou um sinal?</span>
              <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Pagamento ou sinal">
                {(["pagamento", "sinal"] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={purpose === k}
                    onClick={() => { setPurpose(k); if (k === "sinal") { setBillingType("one_time"); setBumpLifetime(false); } }}
                    className={cn("rounded-xl border px-3 py-3 text-sm font-medium", purpose === k ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground")}>
                    {PURPOSE_LABEL[k]}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {purpose ? purposeHint(area)[purpose] : "Escolhe um para poderes criar o link."}
              </p>
              {kindError ? <p role="alert" className="mt-1 text-xs text-destructive">{kindError}</p> : null}
            </div>
            <div className="md:col-span-2">
              <span className={labelCls}>Tipo de pagamento</span>
              <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de pagamento">
                {([["one_time", "Pagamento único"], ["subscription", "Assinatura"]] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={billingType === v} onClick={() => setBillingType(v)}
                    className={cn("rounded-xl border px-4 py-3 text-sm font-medium", billingType === v ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground")}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelCls} htmlFor="mmpay-title">Título</label>
              <input id="mmpay-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Mentoria individual E-commerce" maxLength={120} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="mmpay-price">
                {isFixedPlan ? "Valor total (EUR)" : billingType === "subscription" ? "Valor por cobrança (EUR)" : "Preço (EUR)"}
              </label>
              <input id="mmpay-price" type="text" inputMode="decimal" value={amountEur}
                onChange={(e) => setAmountEur(e.target.value)} placeholder={isFixedPlan ? "Ex.: 1997" : "Ex.: 497"} className={inputCls} />
              {installments && amountCents >= 100 && splitMode === "equal" ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {cyclesNum}x de {formatMoney(installments[0], "EUR")} {intervalLabel(interval as BillingInterval, countNum)}
                  {installments[0] !== installments[installments.length - 1]
                    ? ` (última: ${formatMoney(installments[installments.length - 1], "EUR")})`
                    : ""}
                </p>
              ) : null}
            </div>
            {billingType === "subscription" ? (
              <div className="grid gap-4 md:col-span-2 md:grid-cols-3">
                <div>
                  <label className={labelCls} htmlFor="mmpay-every">Cobrar a cada</label>
                  <input id="mmpay-every" type="number" min={1} max={24} value={intervalCount} onChange={(e) => setIntervalCount(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="mmpay-interval">Periodicidade</label>
                  <select id="mmpay-interval" value={interval} onChange={(e) => setBillingInterval(e.target.value as BillingInterval)} className={inputCls}>
                    <option value="" disabled>Escolher</option>
                    <option value="week">Semana(s)</option>
                    <option value="month">Mês(es)</option>
                    <option value="year">Ano(s)</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="mmpay-duration">Duração</label>
                  <select id="mmpay-duration" value={durationKind} onChange={(e) => setDurationKind(e.target.value as "indefinite" | "fixed")} className={inputCls}>
                    <option value="" disabled>Escolher</option>
                    <option value="indefinite">Tempo indeterminado</option>
                    <option value="fixed">Número de cobranças</option>
                  </select>
                </div>
                {durationKind === "fixed" ? (
                  <div>
                    <label className={labelCls} htmlFor="mmpay-cycles">Total de cobranças</label>
                    <input id="mmpay-cycles" type="number" min={1} max={600} value={cycles} onChange={(e) => setCycles(e.target.value)} className={inputCls} />
                  </div>
                ) : null}
                {isFixedPlan && cyclesNum >= 2 && cyclesNum <= 36 ? (
                  <div className="md:col-span-3">
                    <span className={labelCls}>Como dividir o total</span>
                    <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Como dividir o total">
                      {([["equal", "Partes iguais"], ["first", "1.º valor diferente"], ["custom", "Valor de cada um"]] as const).map(([v, l]) => (
                        <button key={v} type="button" role="radio" aria-checked={splitMode === v}
                          onClick={() => {
                            setSplitMode(v);
                            if (v === "custom" && installments) setCustomEur(installments.map((c) => String(c / 100).replace(".", ",")));
                          }}
                          className={cn("rounded-xl border px-3 py-2.5 text-xs font-medium sm:text-sm", splitMode === v ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground")}>
                          {l}
                        </button>
                      ))}
                    </div>
                    {splitMode === "first" ? (
                      <div className="mt-3 max-w-[200px]">
                        <label className={labelCls} htmlFor="mmpay-first">1.ª prestação (EUR)</label>
                        <input id="mmpay-first" type="text" inputMode="decimal" value={firstEur} onChange={(e) => setFirstEur(e.target.value)} placeholder="Ex.: 500" className={inputCls} />
                      </div>
                    ) : null}
                    {splitMode === "custom" ? (
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {Array.from({ length: cyclesNum }, (_, i) => (
                          <div key={i}>
                            <label className="text-xs text-muted-foreground" htmlFor={`mmpay-inst-${i}`}>{i + 1}.ª</label>
                            <input id={`mmpay-inst-${i}`} type="text" inputMode="decimal" value={customEur[i] ?? ""}
                              onChange={(e) => setCustomEur((prev) => { const next = [...prev]; next[i] = e.target.value; return next; })}
                              className={inputCls} />
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {scheduleCents && amountCents >= 100 ? (
                      scheduleOk ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {scheduleCents.map((c, i) => `${i + 1}.ª ${formatMoney(c, "EUR")}`).join(" · ")}
                        </p>
                      ) : (
                        <p className="mt-2 text-xs text-destructive">
                          {splitMode === "first"
                            ? "A 1.ª prestação tem de deixar pelo menos 1 € para cada uma das restantes."
                            : `As prestações somam ${formatMoney(customSum, "EUR")}; têm de somar ${formatMoney(amountCents, "EUR")} (mínimo 1 € cada).`}
                        </p>
                      )
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="md:col-span-2">
              <span className={labelCls}>Métodos de pagamento ativos</span>
              {billingType === "subscription" ? (
                <p className="mt-2 text-sm text-muted-foreground">Assinaturas aceitam apenas cartão.</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {([["card", "Cartão / Apple Pay / Google Pay"], ["mb_way", "MB WAY"], ["klarna", "Klarna"]] as const).map(([id, label]) => {
                    const on = methods.includes(id);
                    return (
                      <button key={id} type="button" aria-pressed={on}
                        onClick={() => setMethods((m) => on ? (m.length > 1 ? m.filter((x) => x !== id) : m) : [...m, id])}
                        className={`rounded-full border px-4 py-2 text-sm transition ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground hover:text-foreground"}`}>
                        {on ? "✓ " : ""}{label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {billingType === "one_time" ? (
              <div className="rounded-xl border border-border bg-background p-4 md:col-span-2">
                <label className="flex cursor-pointer items-start justify-between gap-4" htmlFor="mmpay-bump">
                  <span>
                    <span className="block text-sm font-medium">Order bump</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">Um extra que o cliente pode juntar no checkout com um toque.</span>
                  </span>
                  <Switch id="mmpay-bump" checked={bumpOn} onCheckedChange={setBumpOn} />
                </label>
                {bumpOn ? (
                  <div className="mt-4 grid gap-4 md:grid-cols-[1fr_140px]">
                    <div>
                      <label className={labelCls} htmlFor="mmpay-bump-title">Nome do extra</label>
                      <input id="mmpay-bump-title" type="text" value={bumpTitle} onChange={(e) => setBumpTitle(e.target.value)}
                        placeholder="Ex.: Acesso vitalício ao MM Club" maxLength={MAX_BUMP_TITLE_LENGTH} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="mmpay-bump-price">Preço (EUR)</label>
                      <input id="mmpay-bump-price" type="text" inputMode="decimal" value={bumpEur} onChange={(e) => setBumpEur(e.target.value)}
                        placeholder="Ex.: 49" className={inputCls} />
                    </div>
                    <div className="md:col-span-2">
                      <label className={labelCls} htmlFor="mmpay-bump-desc">Frase curta (opcional)</label>
                      <input id="mmpay-bump-desc" type="text" value={bumpDescription} onChange={(e) => setBumpDescription(e.target.value)}
                        placeholder="Ex.: Em vez de 6 meses, ficas com acesso para sempre." maxLength={MAX_BUMP_DESCRIPTION_LENGTH} className={inputCls} />
                    </div>
                    <label className="flex cursor-pointer items-start gap-2.5 text-sm md:col-span-2">
                      <input type="checkbox" checked={bumpLifetime} onChange={(e) => setBumpLifetime(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]" />
                      <span>
                        Dar acesso vitalício ao MM Club
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {bumpLifetime
                            ? "Quem comprar este extra fica com acesso sem data de fim, automaticamente."
                            : "Desligado: o site só cobra o extra. A entrega é feita pela equipa."}
                        </span>
                      </span>
                    </label>
                    {bumpError && bumpTitle.trim() && bumpEur.trim() && amountCents >= 100 ? <p role="alert" className="text-xs text-destructive md:col-span-2">{bumpError}</p> : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="md:col-span-2">
              <label className={labelCls} htmlFor="mmpay-desc">Descrição</label>
              <textarea id="mmpay-desc" value={description} onChange={(e) => setDescription(e.target.value)}
                rows={4} maxLength={MAX_DESCRIPTION_LENGTH}
                placeholder="O que o cliente recebe, entregáveis e condições." className={inputCls} />
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Button disabled={!canSubmit || createMutation.isPending || updateMutation.isPending} onClick={() => editingId ? updateMutation.mutate() : createMutation.mutate()}>
            {editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {editingId ? (updateMutation.isPending ? "A guardar…" : "Guardar alterações") : (createMutation.isPending ? "A criar…" : "Criar link de pagamento")}
          </Button>
          {editingId ? <Button variant="outline" disabled={updateMutation.isPending || uploading} onClick={resetForm}><X className="h-4 w-4" /> Cancelar</Button> : null}
        </div>
        </DialogContent>
      </Dialog>

      <section aria-label="Links de pagamento criados">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Links criados</h2>
          <div role="tablist" aria-label="Tipo de link" className="flex rounded-full border border-border bg-surface-1 p-1">
            {([["one_time", "Vendas avulsas"], ["subscription", "Assinaturas"]] as const).map(([v, l]) => {
              const count = areaLinks.filter((x) => (x.billing.type === "subscription") === (v === "subscription")).length;
              return (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={tab === v}
                  onClick={() => setTab(v)}
                  className={cn(
                    "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                    tab === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {l} · {count}
                </button>
              );
            })}
          </div>
          {tab === "one_time" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Produto</span>
              {([["all", "Todos"], ["adesao", "Adesão ao MM Club"], ["mentoria", "Mentoria individual"]] as const).map(([v, l]) => {
                const count = areaLinks
                  .filter((x) => x.billing.type !== "subscription")
                  .filter((x) =>
                    v === "all" ||
                    (v === "adesao" && normalizeTitle(x.title).includes("adesao")) ||
                    (v === "mentoria" && normalizeTitle(x.title).includes("mentoria")),
                  ).length;
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={productFilter === v}
                    onClick={() => setProductFilter(v)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors",
                      productFilter === v
                        ? "bg-primary/10 text-primary ring-primary/40"
                        : "text-muted-foreground ring-border hover:text-foreground",
                    )}
                  >
                    {l} · {count}
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="flex w-full flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Tipo</span>
            {(["all", "pagamento", "sinal"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={purposeFilter === v} onClick={() => setPurposeFilter(v)}
                className={cn("rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors", purposeFilter === v ? "bg-primary/10 text-primary ring-primary/40" : "text-muted-foreground ring-border hover:text-foreground")}>
                {v === "all" ? "Todos" : PURPOSE_LABEL[v]}
              </button>
            ))}
          </div>
        </div>

        {linksQuery.isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl border border-border bg-surface-1" />
            ))}
          </div>
        ) : visibleLinks.length === 0 ? (
          <div className="border-y border-border py-16 text-center">
            <Link2 className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
            <p className="font-medium">
              {purposeFilter !== "all"
                ? `Nenhum link de ${PURPOSE_LABEL[purposeFilter].toLowerCase()} aqui.`
                : tab === "subscription"
                ? "Ainda não criaste nenhuma assinatura."
                : productFilter === "all" || !areaLinks.some((x) => x.billing.type !== "subscription")
                  ? "Ainda não criaste nenhuma venda avulsa."
                  : "Nenhuma venda avulsa deste produto."}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">Cria o primeiro com o botão + e partilha com um cliente.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleLinks.map((link) => (
              <div key={link.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-surface-1 px-5 py-4">
                {link.coverUrl ? (
                  <img src={link.coverUrl} alt="" className="h-14 w-24 rounded-lg object-cover ring-1 ring-border" />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 break-words font-medium">
                    {link.title}
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1",
                        link.billing.type === "subscription"
                          ? "bg-primary/10 text-primary ring-primary/30"
                          : "bg-muted text-muted-foreground ring-border",
                      )}
                    >
                      {link.billing.type === "subscription" ? "Assinatura" : "Avulso"}
                    </span>
                    {link.kind === "sinal" ? (
                      <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-destructive ring-1 ring-destructive/30">
                        Sinal · sem acesso
                      </span>
                    ) : null}
                    {canManage(link) && <span
                      className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary ring-1 ring-primary/30"
                      title="Número de vendas pagas deste link"
                    >
                      {link.paidCount} {link.paidCount === 1 ? "venda" : "vendas"}
                    </span>}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {link.billing.type === "subscription" && link.billing.totalCycles && link.billing.totalCents
                      ? `${formatMoney(link.billing.totalCents, link.currency)} · ${link.billing.scheduleCents?.length ? link.billing.scheduleCents.map((c) => formatMoney(c, link.currency)).join(" + ") : `${link.billing.totalCycles}x de ${formatMoney(splitInstallments(link.billing.totalCents, link.billing.totalCycles)[0], link.currency)}`} ${intervalLabel(link.billing.interval, link.billing.intervalCount)}`
                      : `${formatMoney(link.amountCents, link.currency)}${link.billing.type === "subscription" ? ` ${intervalLabel(link.billing.interval, link.billing.intervalCount)} · sem fim` : ""}`}{" "}·{" "}{canManage(link) ? <>{link.paidCount}{" "}{link.paidCount === 1 ? "venda paga" : "vendas pagas"} ·{" "}</> : null}
                    {new Date(link.createdAt).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" })}
                  </p>
                  {link.orderBump ? (
                    <p className="mt-1 text-xs font-medium text-primary">
                      Order bump: {link.orderBump.title} · +{formatMoney(link.orderBump.amountCents, link.currency)}
                    </p>
                  ) : null}
                  <p className="mt-1 text-xs text-muted-foreground">mmclub.pt/pagar/{link.code}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canManage(link) && <Button variant="outline" size="sm" aria-label={`Editar produto ${link.title}`} disabled={updateMutation.isPending || uploading} onClick={() => edit(link)}>
                    <Pencil className="h-4 w-4" /> Editar
                  </Button>}
                  <Button variant="outline" size="sm" onClick={() => duplicate(link)}>
                    <CopyPlus className="h-4 w-4" /> Duplicar
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void copyLink(link.id, link.code)}>
                    {copiedId === link.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copiedId === link.id ? "Copiado" : "Copiar link"}
                  </Button>
                  {canManage(link) && <><button
                    type="button"
                    onClick={() => toggleMutation.mutate({ id: link.id, active: !link.active })}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-xs ring-1",
                      link.active ? "bg-primary/15 text-primary ring-primary/30" : "bg-muted text-muted-foreground ring-border",
                    )}
                  >
                    {link.active ? "Ativo" : "Inativo"}
                  </button>
                  {confirmDeleteId === link.id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(link.id)}
                        className="rounded-full bg-destructive/15 px-3 py-1.5 text-xs font-medium text-destructive ring-1 ring-destructive/30 disabled:opacity-60"
                      >
                        {deleteMutation.isPending ? "A eliminar…" : "Confirmar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        aria-label="Cancelar eliminação"
                        className="rounded-full p-1.5 text-muted-foreground ring-1 ring-border"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(link.id)}
                      aria-label={`Eliminar link ${link.title}`}
                      className="rounded-full p-1.5 text-muted-foreground ring-1 ring-border hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}</>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {isAdmin && <MmpaySubscriptions />}
    </div>
  );
}
