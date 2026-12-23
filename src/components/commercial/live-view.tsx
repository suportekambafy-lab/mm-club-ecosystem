import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { listLiveSales } from "@/lib/commercial/transactions.functions";
import { revenueDaily } from "@/lib/commercial/goal.functions";
import { monthlyGoalOptions, webinarGoalOptions } from "@/lib/commercial/queries";
import { CHECKOUT_IDLE_MS, CHECKOUT_LIVE_CHANNEL, mergeVisitors, stageCounts, visitorVisible, type CheckoutPresence, type CheckoutVisitor } from "@/lib/mmpay/checkout-live";
import { DayBars } from "@/components/commercial/day-bars";
import { LiveGlobe, type GlobePin } from "@/components/commercial/live-globe";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { cn } from "@/lib/utils";


const fmt = (c: number, cur = "EUR") => new Intl.NumberFormat("pt-PT", { style: "currency", currency: cur.toUpperCase() }).format(c / 100);
const lisbonDay = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const ago = (iso: string, now: number) => {
  const m = Math.floor((now - Date.parse(iso)) / 60_000);
  if (m < 1) return "agora";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h`;
  return new Date(iso).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit" });
};
const place = (city?: string | null, country?: string | null) => [city, country].filter(Boolean).join(", ");

const STORE_KEY = "mm.live.checkout-visitors";
/** Lembra quem esteve no checkout mesmo depois de recarregar o Live View (só neste navegador). */
function loadVisitors(): Record<string, CheckoutVisitor> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as { savedAt: number; visitors: Record<string, CheckoutVisitor> } | null;
    if (!raw?.visitors) return {};
    const out: Record<string, CheckoutVisitor> = {};
    for (const [k, v] of Object.entries(raw.visitors)) {
      const gone = v.online ? { ...v, online: false, lastSeen: Math.min(raw.savedAt, Date.now() - v.activeAt >= CHECKOUT_IDLE_MS ? v.activeAt : raw.savedAt) } : v;
      if (Date.now() - gone.lastSeen < CHECKOUT_IDLE_MS || Object.values(gone.stageAt).some(t => t != null && Date.now() - t < CHECKOUT_IDLE_MS)) out[k] = gone;
    }
    return out;
  } catch { return {}; }
}

function useCheckoutVisitors(now: number) {
  const [visitors, setVisitors] = useState<Record<string, CheckoutVisitor>>(loadVisitors);
  useEffect(() => {
    const ch = supabase.channel(CHECKOUT_LIVE_CHANNEL);
    const sync = () => setVisitors(prev => mergeVisitors(prev, ch.presenceState() as Record<string, CheckoutPresence[]>, Date.now()));
    ch.on("presence", { event: "sync" }, sync).on("presence", { event: "join" }, sync).on("presence", { event: "leave" }, sync).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, []);
  useEffect(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify({ savedAt: Date.now(), visitors })); } catch { /* sem armazenamento */ } }, [visitors, now]);
  return useMemo(() => Object.values(visitors).filter(v => visitorVisible(v, now) || Object.values(v.stageAt).some(t => t != null && now - t < CHECKOUT_IDLE_MS)), [visitors, now]);
}

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

const STAGE_PT: Record<string, string> = { viewing: "A ver", filling: "A preencher", paying: "A pagar" };

/**
 * Live View. scope "comercial" (/comercial/ao-vivo): só vendas do Comercial; "all" (/webinar/ao-vivo): todas.
 */
export function LiveView({ scope = "comercial" }: { scope?: "comercial" | "all" }) {
  const all = scope === "all";
  const now = useNow(15_000);
  const live = useQuery({ queryKey: ["commercial-live-sales", scope], queryFn: () => listLiveSales({ data: { scope } }), refetchInterval: 10_000 });
  // Só quem está num checkout aberto por um link do Comercial; as vendas diretas ficam na /webinar.
  const allVisitors = useCheckoutVisitors(now);
  const tracked = useMemo(() => (all ? allVisitors : allVisitors.filter(v => v.p.commercial)), [allVisitors, all]);
  // Como no Shopify: conta quem esteve no checkout nos últimos 5 minutos, mesmo que já tenha saído.
  const visible = useMemo(() => tracked.filter(v => visitorVisible(v, now)).sort((a, b) => Number(b.online) - Number(a.online) || Date.parse(a.p.since) - Date.parse(b.p.since)), [tracked, now]);
  const people = useMemo(() => visible.map(v => v.p), [visible]);
  const presenceStages = useMemo(() => stageCounts(tracked, now), [tracked, now]);
  // "A pagar" também vem do servidor: na Viva ou na Klarna a pessoa já não está no site.
  const payingServer = useMemo(() => (live.data?.payingNow ?? []).filter(r => now - Date.parse(r.at) < CHECKOUT_IDLE_MS), [live.data, now]);
  const stages = { ...presenceStages, paying: Math.max(presenceStages.paying, payingServer.length) };
  const extraPaying = payingServer.slice(0, Math.max(0, payingServer.length - visible.filter(v => v.p.stage === "paying").length));
  const rootRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => { const on = () => setFull(Boolean(document.fullscreenElement)); document.addEventListener("fullscreenchange", on); return () => document.removeEventListener("fullscreenchange", on); }, []);

  const goal = useQuery({ ...monthlyGoalOptions, refetchInterval: 20_000, enabled: !all });
  // No /webinar (todas as vendas) a percentagem é contra a meta própria do Webinar, não a do Comercial.
  const webinarGoal = useQuery({ ...webinarGoalOptions, enabled: all });
  const goalCents = all ? webinarGoal.data?.goalCents : goal.data?.goalCents;
  const range = live.data ? { fromIso: live.data.monthStartIso, toIso: live.data.monthEndIso } : null;
  const daily = useQuery({ queryKey: ["commercial-revenue-daily", all ? "all" : "comercial", range?.fromIso, range?.toIso], queryFn: () => revenueDaily({ data: { ...range!, scope: all ? "all" : "comercial" } }), enabled: Boolean(range), refetchInterval: 60_000 });

  const sales = useMemo(() => live.data?.sales ?? [], [live.data]);
  const today = lisbonDay(new Date(now));
  const salesToday = sales.filter(s => lisbonDay(s.at) === today);
  const todayCents = salesToday.reduce((t, s) => t + s.amountCents, 0);
  // Comercial: o mesmo valor da meta do mês. Webinar: a soma das vendas do mês, igual ao banner da Visão geral
  // (Comercial pelo valor contratado, incluindo fechos à mão; o resto pelo valor pago).
  const salesCents = sales.reduce((t, s) => t + s.amountCents, 0);
  const monthCents = all ? salesCents : goal.data?.revenueCents ?? salesCents;
  const latest = sales[0];
  const fresh = latest && now - Date.parse(latest.at) < 6 * 3_600_000 ? latest : null;
  const count = (st: keyof typeof stages) => stages[st];
  const days = (daily.data?.days ?? []).filter(d => d.day <= today);
  const maxDay = Math.max(1, ...days.map(d => d.cents));
  const best = days.reduce<{ day: string; cents: number } | null>((b, d) => (!b || d.cents > b.cents ? d : b), null);

  const pins = useMemo<GlobePin[]>(() => [
    ...sales.filter(s => s.lat != null && s.lng != null).slice(0, 150).map((s, i) => ({ lat: s.lat!, lng: s.lng!, kind: "sale" as const, highlight: i === 0 && now - Date.parse(s.at) < 3_600_000, label: place(s.city, s.country) || "Venda", sub: `${fmt(s.amountCents, s.currency)} · ${ago(s.at, now)}` })),
    ...extraPaying.filter(r => r.lat != null && r.lng != null).map(r => ({ lat: r.lat!, lng: r.lng!, kind: "visitor" as const, highlight: true, label: place(r.city, r.country) || "Visitante", sub: "a pagar agora" })),
    ...people.filter(p => p.lat != null && p.lng != null).map(p => ({ lat: p.lat!, lng: p.lng!, kind: "visitor" as const, highlight: p.stage === "paying", label: place(p.city, p.country) || "Visitante", sub: p.stage === "paying" ? "a pagar agora" : "no checkout" })),
  ], [sales, people, extraPaying, now]);

  const byLocation = useMemo(() => tally(people.map(p => place(p.city, p.country) || "Desconhecido")), [people]);
  const byCheckout = useMemo(() => tally(people.map(p => p.title)), [people]);
  const topProducts = useMemo(() => {
    const m = new Map<string, { n: number; c: number }>();
    for (const r of sales) { const g = m.get(r.product) ?? { n: 0, c: 0 }; g.n++; g.c += r.amountCents; m.set(r.product, g); }
    return [...m.entries()].sort((a, b) => b[1].c - a[1].c).slice(0, 5);
  }, [sales]);
  const withCity = sales.filter(s => s.lat != null).length;

  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.();
  }

  const dateLabel = new Date(now).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon", weekday: "short", day: "numeric", month: "short" });

  return <div ref={rootRef} className="live-space min-h-[calc(100vh-4rem)] overflow-y-auto px-4 pb-10 pt-5 text-[#f4f1ea] sm:px-5 sm:pt-6 md:px-10">
    <header className="flex flex-wrap items-center gap-3">
      <img src={mmIconGold} alt="" className="h-8 w-8" />
      <span className="text-[13px] font-bold tracking-[0.18em]">MM CLUB</span>
      <span className="hidden text-[13px] text-[#a9b8c6] sm:inline">{all ? "Webinar" : "Comercial"} · Live View</span>
      <div className="ml-auto flex items-center gap-3">
        <span className="flex h-7 items-center gap-2 rounded-full border border-[rgba(207,224,238,0.6)] bg-[rgba(207,224,238,0.14)] px-3 text-[13px] font-semibold text-[#cfe0ee]"><span className="h-[7px] w-[7px] animate-pulse rounded-full bg-[#cfe0ee]" />Ao vivo</span>
        <span className="hidden text-sm font-semibold first-letter:uppercase sm:inline">{dateLabel}</span>
        <button type="button" onClick={toggleFull} aria-label={full ? "Sair do ecrã inteiro" : "Ecrã inteiro"} className="grid h-9 w-9 place-items-center rounded-lg border border-[#1c3c58] bg-white/5 text-[#cdd6df] hover:bg-white/10">{full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
      </div>
    </header>

    <div className="mt-5 grid gap-5 sm:mt-6 sm:gap-6 xl:grid-cols-[360px_minmax(0,1fr)_300px]">
      <section aria-label="Resumo do mês" className="crm-numbox flex flex-col gap-4">
        <div>
          <p className="text-[13px] text-[#a9b8c6]">{all ? "Vendas totais" : "Vendas do Comercial"} · {new Date(now).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon", month: "long" })}</p>
          <div className="mt-1 flex flex-wrap items-start gap-x-3">
            <span className="whitespace-nowrap text-[clamp(2rem,14cqi,3.75rem)] font-bold leading-none tabular-nums tracking-tight">{goal.data || live.data ? fmt(monthCents) : "…"}</span>
            {fresh && <span className="mt-2 text-lg font-bold text-[#E2C389]">+{fmt(fresh.amountCents, fresh.currency)}</span>}
          </div>
          {(all ? live.data : goal.data) && goalCents != null && <p className="mt-2 text-[13px] text-[#a9b8c6]">{goalCents > 0 ? `${Math.min(100, Math.floor((monthCents / goalCents) * 100))}% da meta de ${fmt(goalCents)}` : "Sem meta definida"}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Vendas no mês" value={String(sales.length)} sub={sales.length ? `ticket médio ${fmt(Math.round(salesCents / sales.length))}` : "—"} />
          <Stat label="Vendas hoje" value={fmt(todayCents)} sub={`${salesToday.length} ${salesToday.length === 1 ? "venda" : "vendas"}`} />
          <Stat label="Visitantes agora" value={String(people.length + extraPaying.length)} sub={`${count("paying")} a pagar`} />
          <Stat label="Última venda" value={latest ? ago(latest.at, now) : "—"} sub={latest ? fmt(latest.amountCents, latest.currency) : "ainda sem vendas"} />
        </div>
        <div className="rounded-2xl border border-[#1c3c58] bg-[rgba(12,44,68,0.55)] p-4">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-[#a9b8c6]"><span>Vendas por dia</span>{best && best.cents > 0 && <span className="text-[#E2C389]">Melhor dia {best.day.slice(8)}/{best.day.slice(5, 7)} · {fmt(best.cents)}</span>}</div>
          <DayBars dark className="mt-3 h-28" days={days} max={maxDay} minPct={2} format={c => fmt(c)} barClass={(d, i, on) => on ? "bg-white" : best && d.day === best.day && d.cents > 0 ? "bg-[#D3B78A]" : i === days.length - 1 ? "bg-[#cfe0ee]" : "bg-[#2f5579]"} />
          <div className="mt-1.5 flex justify-between text-[11px] text-[#7d90a2]"><span>1</span><span>Hoje</span></div>
        </div>
        <div className="rounded-2xl border border-[#1c3c58] bg-[rgba(12,44,68,0.55)] p-4">
          <p className="text-xs text-[#a9b8c6]">Agora nos checkouts</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {([["A ver", count("viewing")], ["A preencher", count("filling")], ["A pagar", count("paying")]] as const).map(([l, n]) => <div key={l}><p className="text-2xl font-bold tabular-nums">{n}</p><p className="text-[11px] text-[#a9b8c6]">{l}</p></div>)}
          </div>
          <ul aria-label="Quem está agora no checkout" className="mt-3 space-y-1.5 border-t border-[#1c3c58] pt-3">
            {visible.slice(0, 8).map(({ key, p, online, lastSeen }) => <li key={key} className={cn("flex items-center gap-2 text-[12.5px]", !online && "opacity-60")}>
              <span className={cn("h-2 w-2 shrink-0 rounded-full", !online ? "bg-[#5f7487]" : p.stage === "paying" ? "animate-pulse bg-[#D3B78A]" : p.stage === "filling" ? "bg-[#cfe0ee]" : "bg-[#6f8aa3]")} />
              <span className="min-w-0 flex-1 truncate">{place(p.city, p.country) || "Localização desconhecida"} <span className="text-[#a9b8c6]">· {p.title}</span></span>
              <span className={cn("shrink-0", online && p.stage === "paying" ? "font-semibold text-[#E2C389]" : "text-[#a9b8c6]")}>{online ? STAGE_PT[p.stage] ?? p.stage : `Saiu há ${Math.max(0, Math.floor((now - lastSeen) / 60_000))} min`}</span>
              {online && <span className="w-12 shrink-0 text-right tabular-nums text-[#7d90a2]">{ago(p.since, now)}</span>}
            </li>)}
            {extraPaying.slice(0, Math.max(0, 8 - visible.length)).map(r => <li key={r.id} className="flex items-center gap-2 text-[12.5px]">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", r.status === "paid" ? "bg-[#D3B78A]" : "animate-pulse bg-[#D3B78A]")} />
              <span className="min-w-0 flex-1 truncate">{place(r.city, r.country) || "Localização desconhecida"} <span className="text-[#a9b8c6]">· {r.product}</span></span>
              <span className="shrink-0 font-semibold text-[#E2C389]">{r.status === "paid" ? "Pagou" : "A pagar"}</span>
              <span className="w-12 shrink-0 text-right tabular-nums text-[#7d90a2]">{ago(r.at, now)}</span>
            </li>)}
            {visible.length + extraPaying.length > 8 && <li className="text-[11.5px] text-[#a9b8c6]">+{visible.length + extraPaying.length - 8} visitantes</li>}
            {!visible.length && !extraPaying.length && <li className="text-[12.5px] text-[#a9b8c6]">Ninguém no checkout nos últimos 5 minutos.</li>}
          </ul>
        </div>
      </section>

      <section aria-label="Mapa ao vivo" className="flex min-w-0 flex-col items-center justify-center">
        <div className="w-full max-w-[min(640px,92vw)]"><LiveGlobe pins={pins} /></div>
        <div className="mt-3 flex flex-wrap justify-center gap-5 text-xs text-[#a9b8c6]">
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#D3B78A]" />Vendas do mês</span>
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#cfe0ee]" />Visitantes agora</span>
        </div>
        {sales.length > withCity && <p className="mt-2 text-center text-[11px] text-[#7d90a2]">{withCity ? `${withCity} de ${sales.length} vendas com cidade.` : "As vendas passam a aparecer no globo a partir de agora."} As anteriores não guardaram a cidade.</p>}
      </section>

      <section aria-label="Vendas ao vivo" className="flex max-h-[440px] min-w-0 flex-col xl:max-h-[760px] gap-2 overflow-hidden rounded-2xl border border-[#204262] bg-[rgba(9,34,54,0.75)] p-3.5">
        <h2 className="mb-1 text-sm font-semibold">Vendas ao vivo</h2>
        <div className="flex flex-col gap-2 overflow-y-auto pr-0.5">
          {sales.slice(0, 30).map((s, i) => <div key={s.id} className={cn("flex items-center gap-2.5 rounded-xl border px-2.5 py-2", i === 0 && now - Date.parse(s.at) < 3_600_000 ? "border-[#D3B78A] bg-[rgba(211,183,138,0.12)]" : "border-[#1c3c58] bg-[rgba(14,48,74,0.55)]")}>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#B9915B] text-[13px] font-bold text-[#072135]">€</span>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2"><span className="text-sm font-bold tabular-nums">{fmt(s.amountCents, s.currency)}</span><span className="truncate text-[11.5px] text-[#cdd6df]">{place(s.city, s.country) || s.buyer || ""}</span></div>
              <div className="flex justify-between gap-2 text-[11.5px] text-[#a9b8c6]"><span className="truncate">{s.product}</span><span className="shrink-0">{ago(s.at, now)}</span></div>
            </div>
          </div>)}
          {live.isPending && <p className="py-6 text-center text-sm text-[#a9b8c6]">A carregar…</p>}
          {live.isError && <p className="py-6 text-center text-sm text-[#ff9b8a]">Não foi possível carregar as vendas.</p>}
          {live.data && !sales.length && <p className="py-6 text-center text-sm text-[#a9b8c6]">Ainda sem vendas este mês.</p>}
        </div>
        <Link to={all ? "/webinar/vendas" : "/comercial/transacoes"} className="mt-auto pt-1 text-center text-xs text-[#D3B78A] hover:text-[#E8D5AE]">Ver todas as transações</Link>
      </section>
    </div>

    <div className="mt-6 grid gap-4 md:grid-cols-3">
      <DarkList title="Visitantes por localização" rows={byLocation.map(([k, n]) => [k, String(n)])} empty="Sem visitantes agora" />
      <DarkList title="Checkouts abertos" rows={byCheckout.map(([k, n]) => [k, String(n)])} empty="Ninguém num checkout" />
      <DarkList title="Produtos mais vendidos no mês" rows={topProducts.map(([k, g]) => [`${k} · ${g.n}×`, fmt(g.c)])} empty="Ainda sem vendas este mês" />
    </div>
  </div>;
}

function tally(xs: string[]) { const m = new Map<string, number>(); xs.forEach(x => m.set(x, (m.get(x) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); }
function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return <div className="crm-numbox rounded-2xl border border-[#1c3c58] bg-[rgba(12,44,68,0.55)] px-4 py-3"><p className="text-xs text-[#a9b8c6]">{label}</p><p className="crm-num mt-1 font-bold">{value}</p><p className="mt-0.5 truncate text-xs text-[#a9b8c6]">{sub}</p></div>;
}
function DarkList({ title, rows, empty }: { title: string; rows: string[][]; empty: string }) {
  return <div className="rounded-2xl border border-[#1c3c58] bg-[rgba(12,44,68,0.55)] p-4"><p className="mb-3 text-sm font-medium">{title}</p>
    {rows.length === 0 ? <p className="text-sm text-[#a9b8c6]">{empty}</p> : <ul className="space-y-2 text-sm">{rows.map(([a, b]) => <li key={a} className="flex justify-between gap-3"><span className="truncate">{a}</span><span className="text-[#a9b8c6]">{b}</span></li>)}</ul>}</div>;
}
