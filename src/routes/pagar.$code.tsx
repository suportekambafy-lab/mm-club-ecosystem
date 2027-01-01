import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import {
  confirmKlarnaMmpayOrder,
  reportKlarnaOutcome,
  confirmMmpayPayment,
  getMmpayLink,
  getVisitorCountry,
  startKlarnaMmpayPayment,
  startMmpayCheckout,
} from "@/lib/mmpay.functions";
import { installmentAmounts, intervalLabel } from "@/lib/mmpay/subscription-rules";
import { formatMoney } from "@/lib/billing/types";
import { trackMeta } from "@/lib/meta/pixel";
import { useTrackCheckoutPresence } from "@/lib/mmpay/checkout-live";
import { MMLogo } from "@/components/mm/logo";
import { CardBrandsLogo, KlarnaLogo, MbWayLogo } from "@/components/mmpay/payment-logos";
import { CountryPhoneInput } from "@/components/mmpay/country-phone-input";
import { buildInternationalPhone, DEFAULT_COUNTRY, findCountry } from "@/lib/mmpay/countries";
import { checkoutErrorMessage } from "@/lib/mmpay/rules";

export const Route = createFileRoute("/pagar/$code")({
  validateSearch: z.object({ session_id: z.string().optional(), ref: z.string().regex(/^[A-Za-z0-9]{10}$/).optional().catch(undefined) }),
  head: () => ({
    meta: [
      { title: "Pagamento seguro — MM Club" },
      { name: "description", content: "Conclui o teu pagamento ao MM Club em segurança." },
      { property: "og:title", content: "Pagamento seguro — MM Club" },
      { property: "og:description", content: "Conclui o teu pagamento ao MM Club em segurança." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: MmpayPage,
});

type PayMethod = "card" | "mb_way" | "klarna";

const METHOD_OPTIONS: Array<{
  id: PayMethod;
  label: string;
  hint: string;
  Logo: (props: { className?: string }) => React.ReactNode;
}> = [
  { id: "card", label: "Cartão", hint: "Visa, Mastercard, Apple Pay e Google Pay", Logo: CardBrandsLogo },
  { id: "mb_way", label: "MB WAY", hint: "Confirma na app MB WAY", Logo: MbWayLogo },
  { id: "klarna", label: "Klarna", hint: "Paga em 3 vezes sem juros", Logo: KlarnaLogo },
];

async function loadKlarnaSdk(): Promise<any> {
  const w = window as any;
  if (w.Klarna) return w.Klarna;
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://x.klarnacdn.net/kp/lib/v1/api.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Não foi possível carregar o Klarna. Tenta novamente."));
    document.head.appendChild(s);
  });
  return (window as any).Klarna;
}

function MmpayPage() {
  const { code } = useParams({ from: "/pagar/$code" });
  const { session_id, ref } = Route.useSearch();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [countryTouched, setCountryTouched] = useState(false);
  const fullPhone = buildInternationalPhone(country, phone);
  const [method, setMethod] = useState<PayMethod>("card");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bumpChosen, setBumpChosen] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [klarna, setKlarna] = useState<{ clientToken: string; sessionRef: string } | null>(null);
  const [klarnaPaid, setKlarnaPaid] = useState(false);
  const [klarnaPaymentId, setKlarnaPaymentId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["mmpay-link", code],
    queryFn: () => getMmpayLink({ data: { code } }),
    staleTime: 60_000,
  });
  const confirmQuery = useQuery({
    queryKey: ["mmpay-confirm", session_id],
    queryFn: () => confirmMmpayPayment({ data: { code, sessionId: session_id! } }),
    enabled: Boolean(session_id),
  });

  const link = data?.found ? data.link : null;
  const bump = link?.orderBump ?? null;
  const withExtra = Boolean(bump && bumpChosen);
  const payCents = (link?.amountCents ?? 0) + (bump && bumpChosen ? bump.amountCents : 0);

  // Abre no país de quem está a ver (pelo IP); se não houver, usa a língua do navegador.
  const visitorCountry = useQuery({
    queryKey: ["mmpay-visitor-country"],
    queryFn: () => getVisitorCountry(),
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => {
    if (countryTouched) return;
    const fromIp = findCountry(visitorCountry.data?.country)?.code;
    if (fromIp) return setCountry(fromIp);
    if (visitorCountry.isFetched) {
      const region = typeof navigator !== "undefined" ? navigator.language?.split("-")[1] : undefined;
      const fromBrowser = findCountry(region)?.code;
      if (fromBrowser) setCountry(fromBrowser);
    }
  }, [visitorCountry.data?.country, visitorCountry.isFetched, countryTouched]);

  const allowedMethods = (link?.paymentMethods ?? ["card"]) as PayMethod[];

  useEffect(() => { if (allowedMethods.length && !allowedMethods.includes(method)) setMethod(allowedMethods[0]); }, [allowedMethods.join(","), method]);
  const metaData = link ? { value: link.amountCents / 100, currency: (link.currency || "eur").toUpperCase(), content_name: link.title, content_ids: [code], content_type: "product" } : null;
  const isPaid = klarnaPaid || Boolean(session_id && confirmQuery.data?.paid);
  useTrackCheckoutPresence(link && !session_id && !isPaid ? { code, title: link.title, commercial: Boolean(ref), stage: pending || klarna ? "paying" : (email || name || phone) ? "filling" : "viewing", method, amountCents: payCents, currency: link.currency || "eur" } : null);
  useEffect(() => { if (metaData && !session_id) void trackMeta("ViewContent", metaData); }, [link?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!isPaid || !metaData) return;
    const key = `mm.purchase.${session_id ?? code + "-klarna"}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch { /* noop */ }
    const paymentId = klarnaPaymentId ?? confirmQuery.data?.paymentId ?? null;
    // Mesmo event_id que o servidor envia para a API de conversões: o Meta conta a compra uma vez.
    const paidCents = klarnaPaid ? payCents : (confirmQuery.data?.amountCents ?? link?.amountCents ?? 0);
    void trackMeta("Purchase", { ...metaData, value: paidCents / 100 }, { email: email || null, phone: fullPhone || null }, paymentId ? { eventId: `mmpay_${paymentId}` } : {});
  }, [isPaid, link?.title]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setError("Para continuar, aceita os termos e o acesso imediato ao conteúdo digital.");
      return;
    }
    setPending(true);
    setError(null);
    if (metaData) {
      const [fn, ...rest] = name.trim().split(/\s+/);
      void trackMeta("InitiateCheckout", { ...metaData, value: payCents / 100 }, { email: email.trim(), phone: fullPhone, firstName: fn || null, lastName: rest.pop() ?? null });
    }
    try {
      if (method === "klarna") {
        const res = await startKlarnaMmpayPayment({
          data: { code, email: email.trim(), name: name.trim(), phone: fullPhone, ref, ...(withExtra ? { bump: true } : {}) },
        });
        let Klarna: any;
        try {
          Klarna = await loadKlarnaSdk();
        } catch (err) {
          reportKlarna(res.sessionRef, "sdk_error");
          throw err;
        }
        Klarna.Payments.init({ client_token: res.clientToken });
        setKlarna(res);
        Klarna.Payments.load(
          { container: "#klarna-widget", payment_method_category: "pay_later" },
          {},
          (r: { show_form?: boolean }) => {
            if (r && r.show_form === false) {
              reportKlarna(res.sessionRef, "not_available");
              setError("O Klarna não está disponível para este pagamento. Experimenta cartão ou MB WAY.");
              setPending(false);
              return;
            }
            authorizeKlarna(res);
          },
        );
        return;
      }
      const res = await startMmpayCheckout({
        data: { code, email: email.trim(), name: name.trim(), phone: fullPhone, origin: window.location.origin, method, ref, ...(withExtra ? { bump: true } : {}) },
      });
      window.location.href = res.checkoutUrl;
    } catch (err) {
      setError(checkoutErrorMessage(err, "Não foi possível abrir o pagamento. Tenta novamente."));
      setPending(false);
    }
  };

  /** Conta ao servidor o que a Klarna respondeu, para a equipa ver o motivo nas transações. Nunca bloqueia o cliente. */
  const reportKlarna = (sessionRef: string, outcome: "not_available" | "declined" | "closed" | "invalid_fields" | "sdk_error", fields?: string[]) => {
    void reportKlarnaOutcome({ data: { code, sessionRef, outcome, ...(fields?.length ? { fields: fields.slice(0, 10) } : {}) } }).catch(() => {});
  };

  const authorizeKlarna = (klarna: { clientToken: string; sessionRef: string }) => {
    const Klarna = (window as any).Klarna;
    Klarna.Payments.authorize(
      { payment_method_category: "pay_later" },
      {},
      async (res: { approved?: boolean; show_form?: boolean; authorization_token?: string; error?: { invalid_fields?: string[] } }) => {
        if (!res.approved || !res.authorization_token) {
          const invalid = res.error?.invalid_fields ?? [];
          if (invalid.length) reportKlarna(klarna.sessionRef, "invalid_fields", invalid);
          else if (res.show_form === false) reportKlarna(klarna.sessionRef, "declined");
          else reportKlarna(klarna.sessionRef, "closed");
          setError("O Klarna não aprovou este pagamento. Experimenta outro método.");
          setPending(false);
          return;
        }
        try {
          const done = await confirmKlarnaMmpayOrder({
            data: { code, sessionRef: klarna.sessionRef, authorizationToken: res.authorization_token },
          });
          if (done.paid) { setKlarnaPaymentId(done.paymentId ?? null); setKlarnaPaid(true); }
          else setError("Não foi possível concluir o pagamento. Fala com a equipa MM Club.");
        } catch (err) {
          setError(checkoutErrorMessage(err, "Não foi possível concluir o pagamento."));
        }
        setPending(false);
      },
    );
  };

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 py-5 sm:py-5">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-24 h-[420px] bg-[radial-gradient(ellipse_at_top,oklch(0.82_0.13_82_/_0.16),transparent_60%)]"
      />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="relative w-full max-w-md"
      >
        <div className="mb-3 flex justify-center sm:mb-3">
          <MMLogo size={36} />
        </div>

        {isLoading || (session_id && confirmQuery.isLoading) ? (
          <div className="h-96 animate-pulse rounded-3xl bg-surface-1 ring-1 ring-border" />
        ) : klarnaPaid || (session_id && confirmQuery.data?.paid) ? (
          <div className="rounded-3xl bg-surface-1 p-8 text-center ring-1 ring-border">
            <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
            <h1 className="mt-4 font-display text-2xl tracking-tight text-foreground">Pagamento confirmado</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Obrigado! {link ? `Recebemos o pagamento de «${link.title}». ` : ""}Vais receber o recibo por email e a
              equipa MM Club entra em contacto contigo.
            </p>
          </div>
        ) : !link ? (
          <div className="rounded-3xl bg-surface-1 p-8 text-center ring-1 ring-border">
            <h1 className="font-display text-2xl tracking-tight text-foreground">Link indisponível</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Este link de pagamento já não está ativo. Fala com a equipa MM Club para receberes um novo.
            </p>
            <a
              href="mailto:geral@mmclub.pt"
              className="mt-6 inline-flex items-center justify-center rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
            >
              Contactar o MM Club
            </a>
          </div>
        ) : (
          <form onSubmit={submit} className="overflow-hidden rounded-[2rem] bg-surface-1 shadow-[var(--shadow-soft)] ring-1 ring-border/60">
            {link.coverUrl ? (
              <img src={link.coverUrl} alt={link.title} className="aspect-[3/1] w-full object-cover sm:aspect-[7/2]" />
            ) : null}
            <div className="p-4 sm:p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Pagamento MM Club</p>
              <h1 className="mt-2 font-display text-xl leading-tight tracking-tight text-foreground sm:text-2xl">{link.title}</h1>
              {link.description ? (
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {link.description}
                </p>
              ) : null}

              {link.billing.type === "subscription" && link.billing.totalCycles && link.billing.totalCents ? (
                <div className="mt-4 rounded-2xl bg-background px-4 py-3 ring-1 ring-border">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-3xl leading-none tracking-tight text-foreground sm:text-4xl">
                      {formatMoney(link.billing.totalCents, link.currency)}
                    </span>
                    <span className="text-sm text-muted-foreground">total</span>
                  </div>
                  {(() => {
                    const parts = installmentAmounts(link.billing.totalCents, link.billing.totalCycles, link.billing.scheduleCents);
                    const allEqual = parts.every((c) => c === parts[0]) || !link.billing.scheduleCents?.length;
                    return allEqual ? (
                      <p className="mt-1.5 text-sm font-medium text-foreground">
                        {link.billing.totalCycles}x de {formatMoney(parts[0], link.currency)}{" "}
                        {intervalLabel(link.billing.interval, link.billing.intervalCount)}
                      </p>
                    ) : (
                      <div className="mt-1.5 text-sm text-foreground">
                        <p className="font-medium">
                          Hoje: {formatMoney(parts[0], link.currency)}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Depois: {parts.slice(1).map((c) => formatMoney(c, link.currency)).join(" + ")}{" "}
                          {intervalLabel(link.billing.interval, link.billing.intervalCount)}
                        </p>
                      </div>
                    );
                  })()}
                  <p className="mt-1 text-xs text-muted-foreground">
                    1.ª prestação cobrada hoje; as restantes são debitadas automaticamente no mesmo cartão.
                  </p>
                </div>
              ) : (
                <div className="mt-4 rounded-2xl bg-background px-4 py-2.5 ring-1 ring-border">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-3xl leading-none tracking-tight text-foreground sm:text-4xl">
                      {formatMoney(link.amountCents, link.currency)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {link.billing.type === "subscription"
                        ? intervalLabel(link.billing.interval, link.billing.intervalCount)
                        : "pagamento único"}
                    </span>
                  </div>
                  {link.billing.type !== "subscription" && (link.paymentMethods ?? []).includes("klarna") ? (
                    <p className="mt-1 text-sm text-muted-foreground">
                      ou <span className="font-semibold text-foreground">3x de {formatMoney(Math.ceil(link.amountCents / 3), link.currency)}</span> sem juros
                    </p>
                  ) : null}
                </div>
              )}

              {session_id && confirmQuery.data && !confirmQuery.data.paid ? (
                <p className="mt-4 rounded-xl border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
                  O pagamento ainda não foi concluído. Se usaste MB WAY, confirma na app e atualiza esta página.
                </p>
              ) : null}

              <label className="mt-4 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@exemplo.com"
                className="mt-2 w-full rounded-full border border-border bg-background px-5 py-3 text-sm text-foreground outline-none focus:border-primary"
              />
              <label className="mt-3 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Nome
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="O teu nome"
                className="mt-2 w-full rounded-full border border-border bg-background px-5 py-3 text-sm text-foreground outline-none focus:border-primary"
              />
              <label className="mt-3 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Telemóvel
              </label>
              <CountryPhoneInput
                country={country}
                onCountryChange={(c) => {
                  setCountry(c);
                  setCountryTouched(true);
                }}
                value={phone}
                onChange={setPhone}
              />

              {bump ? (
                <label
                  className={`mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-dashed p-4 transition-colors ${
                    withExtra ? "border-primary bg-primary/10" : "border-primary/50 bg-background hover:border-primary"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={bumpChosen}
                    disabled={pending}
                    onChange={(e) => {
                      setBumpChosen(e.target.checked);
                      setKlarna(null);
                      setError(null);
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3 text-sm font-semibold leading-snug text-foreground">
                      <span className="min-w-0 break-words">Sim, quero juntar: {bump.title}</span>
                      <span className="shrink-0 tabular-nums">+{formatMoney(bump.amountCents, link.currency)}</span>
                    </span>
                    {bump.description ? (
                      <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{bump.description}</span>
                    ) : null}
                  </span>
                </label>
              ) : null}

              <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Método de pagamento
              </p>
              <div className={`mx-auto mt-2 grid w-full max-w-[17rem] gap-2 ${link?.billing.type === "subscription" ? "grid-cols-1" : "grid-cols-3"}`}>
                {METHOD_OPTIONS.filter((o) => (link?.paymentMethods ?? ["card"]).includes(o.id)).map((opt, i) => {
                  const Logo = opt.Logo;
                  const selected = method === opt.id;
                  return (
                    <motion.button
                      key={opt.id}
                      type="button"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.15 + i * 0.08, duration: 0.35 }}
                      whileHover={{ y: -3 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        setMethod(opt.id);
                        setKlarna(null);
                        setError(null);
                      }}
                      title={opt.hint}
                      className={`relative flex h-[5.5rem] flex-col items-center justify-center overflow-hidden rounded-2xl p-1.5 ring-1 transition-colors ${
                        selected
                          ? "text-primary ring-primary"
                          : "bg-background text-muted-foreground ring-border hover:text-foreground"
                      }`}
                    >
                      {selected ? (
                        <motion.span
                          layoutId="mmpay-method-bg"
                          className="absolute inset-0 bg-primary/10"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        />
                      ) : null}
                      <motion.span
                        className="relative flex w-full items-center justify-center"
                        animate={selected ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                        transition={{ duration: 0.4 }}
                      >
                        <Logo className="h-9 w-full" />
                      </motion.span>
                      <span className="relative mt-1 flex h-[2.1rem] w-full flex-col items-center justify-center gap-0.5">
                        {opt.id === "klarna" && link ? (
                          <motion.span
                            className="rounded-full bg-[#FFB3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#17120F]"
                            animate={{ scale: [1, 1.08, 1] }}
                            transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
                          >
                            3x {formatMoney(Math.ceil(payCents / 3), link.currency)}
                          </motion.span>
                        ) : (
                          <span className="w-full truncate text-center text-[11px] font-semibold leading-tight">
                            {opt.label}
                          </span>
                        )}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
              <AnimatePresence mode="wait">
                <motion.p
                  key={method}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25 }}
                  className="mt-3 text-center text-xs text-muted-foreground"
                >
                  {method === "klarna" && link ? (
                    <>
                      Paga em <span className="font-semibold text-foreground">3x de {formatMoney(Math.ceil(payCents / 3), link.currency)}</span> sem juros com Klarna
                    </>
                  ) : (
                    METHOD_OPTIONS.find((o) => o.id === method)?.hint
                  )}
                </motion.p>
              </AnimatePresence>

              <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-left text-[11px] leading-snug text-muted-foreground">
                <input
                  type="checkbox"
                  required
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked);
                    if (e.target.checked) setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
                />
                <span>
                  Li e aceito os{" "}
                  <Link to="/termos" target="_blank" className="font-medium text-foreground underline">
                    Termos do Contrato
                  </Link>
                  . Peço o acesso imediato ao conteúdo digital e sei que perco o direito de desistência de 14 dias
                  assim que começar a usar qualquer conteúdo.
                </span>
              </label>

              {error ? (
                <p className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {error}
                </p>
              ) : null}

              {bump ? (
                <p aria-live="polite" className="mt-4 flex items-baseline justify-between text-sm text-muted-foreground">
                  Total a pagar
                  <span className="text-lg font-semibold tabular-nums text-foreground">{formatMoney(payCents, link.currency)}</span>
                </p>
              ) : null}

              <div id="klarna-widget" aria-hidden className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" />
              {(
                <button
                  type="submit"
                  disabled={pending}
                  className="group mt-4 flex w-full items-center gap-2 rounded-full bg-foreground py-1.5 pl-6 pr-1.5 text-sm font-semibold text-background shadow-[var(--shadow-soft)] transition hover:-translate-y-0.5 disabled:opacity-60"
                >
                  <span className="flex flex-1 items-center gap-2">
                    {pending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> A abrir pagamento…
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4" /> Pagar com segurança
                      </>
                    )}
                  </span>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:-rotate-45">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </button>
              )}

              <div className="mt-4 border-t border-border pt-3">
                <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  Pagamento seguro processado pela Viva.com ou Klarna. O MM Club nunca vê os dados do teu cartão.
                </p>
              </div>
            </div>
          </form>
        )}

        <footer className="mt-5 text-center text-xs text-muted-foreground sm:mt-6">
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Link to="/termos" className="underline hover:text-foreground">Termos do Contrato</Link>
            <Link to="/privacidade" className="underline hover:text-foreground">Privacidade</Link>
          </nav>
          <p className="mt-3">© {new Date().getFullYear()} MM Club · Kambafy, LLC</p>
        </footer>
      </motion.div>
    </main>
  );
}
