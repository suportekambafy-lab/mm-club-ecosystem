import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { listLiveSales } from "@/lib/commercial/transactions.functions";
import { revenueDaily } from "@/lib/commercial/goal.functions";
import { monthlyGoalOptions } from "@/lib/commercial/queries";
import { CHECKOUT_IDLE_MS, CHECKOUT_LIVE_CHANNEL, mergeVisitors, stageCounts, visitorVisible, type CheckoutPresence, type CheckoutVisitor } from "@/lib/mmpay/checkout-live";
import { LiveGlobe, type GlobePin } from "@/components/commercial/live-globe";
import mmIcon from "@/assets/mm-icon.png.asset.json";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/comercial/ao-vivo")({
  head: () => ({ meta: [{ title: "Live View — Comercial MM Club" }, { name: "description", content: "Vendas e visitantes dos checkouts MMpay em tempo real." }, { property: "og:title", content: "Live View — Comercial MM Club" }, { property: "og:description", content: "Vendas e visitantes MMpay em tempo real." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: LiveView,
});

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

function LiveView() {
  const now = useNow(15_000);
  const live = useQuery({ queryKey: ["commercial-live-sales"], queryFn: () => listLiveSales(), refetchInterval: 10_000 });
  const tracked = useCheckoutVisitors(now);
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

  const goal = useQuery({ ...monthlyGoalOptions, refetchInterval: 20_000 });
  const range = live.data ? { fromIso: live.data.monthStartIso, toIso: live.data.monthEndIso } : null;
  const daily = useQuery({ queryKey: ["commercial-revenue-daily", range?.fromIso, range?.toIso], queryFn: () => revenueDaily({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000 });

  const sales = useMemo(() => live.data?.sales ?? [], [live.data]);
  const today = lisbonDay(new Date(now));
  const salesToday = sales.filter(s => lisbonDay(s.at) === today);
  const todayCents = salesToday.reduce((t, s) => t + s.amountCents, 0);
  const monthCents = goal.data?.revenueCents ?? sales.reduce((t, s) => t + s.amountCents, 0);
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

  return <div ref={rootRef} className="live-space min-h-[calc(100vh-4rem)] overflow-y-auto px-4 pb-10 pt-5 text-[#eef2ff] sm:px-5 sm:pt-6 md:px-10">
    <header className="flex flex-wrap items-center gap-3">
      <img src={mmIcon.url} alt="" className="h-8 w-8" />
      <span className="text-[13px] font-bold tracking-[0.18em]">MM CLUB</span>
      <span className="hidden text-[13px] text-[#9aa6cc] sm:inline">Comercial · Live View</span>
      <div className="ml-auto flex items-center gap-3">
        <span className="flex h-7 items-center gap-2 rounded-full border border-[rgba(127,178,255,0.6)] bg-[rgba(127,178,255,0.14)] px-3 text-[13px] font-semibold text-[#a9c8ff]"><span className="h-[7px] w-[7px] animate-pulse rounded-full bg-[#7fb2ff]" />Ao vivo</span>
        <span className="hidden text-sm font-semibold first-letter:uppercase sm:inline">{dateLabel}</span>
        <button type="button" onClick={toggleFull} aria-label={full ? "Sair do ecrã inteiro" : "Ecrã inteiro"} className="grid h-9 w-9 place-items-center rounded-lg border border-[#26305a] bg-white/5 text-[#c3cbe6] hover:bg-white/10">{full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
      </div>
    </header>

    <div className="mt-5 grid gap-5 sm:mt-6 sm:gap-6 xl:grid-cols-[360px_minmax(0,1fr)_300px]">
      <section aria-label="Resumo do mês" className="flex min-w-0 flex-col gap-4">
        <div>
          <p className="text-[13px] text-[#9aa6cc]">Vendas totais · {new Date(now).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon", month: "long" })}</p>
          <div className="mt-1 flex flex-wrap items-start gap-x-3">
            <span className="text-4xl font-bold tabular-nums tracking-tight sm:text-5xl md:text-6xl">{goal.data || live.data ? fmt(monthCents) : "…"}</span>
            {fresh && <span className="mt-2 text-lg font-bold text-[#ffd27a]">+{fmt(fresh.amountCents, fresh.currency)}</span>}
          </div>
          {goal.data && <p className="mt-2 text-[13px] text-[#9aa6cc]">{goal.data.percent}% da meta de {fmt(goal.data.goalCents)}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Vendas no mês" value={String(sales.length)} sub={sales.length ? `ticket médio ${fmt(Math.round(sales.reduce((t, s) => t + s.amountCents, 0) / sales.length))}` : "—"} />
          <Stat label="Vendas hoje" value={fmt(todayCents)} sub={`${salesToday.length} ${salesToday.length === 1 ? "venda" : "vendas"}`} />
          <Stat label="Visitantes agora" value={String(people.length + extraPaying.length)} sub={`${count("paying")} a pagar`} />
          <Stat label="Última venda" value={latest ? ago(latest.at, now) : "—"} sub={latest ? fmt(latest.amountCents, latest.currency) : "ainda sem vendas"} />
        </div>
        <div className="rounded-2xl border border-[#1f2a5c] bg-[rgba(18,28,70,0.55)] p-4">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-[#9aa6cc]"><span>Vendas por dia</span>{best && best.cents > 0 && <span className="text-[#ffd27a]">Melhor dia {best.day.slice(8)}/{best.day.slice(5, 7)} · {fmt(best.cents)}</span>}</div>
          <div className="mt-3 flex h-28 items-end gap-[3px]">
            {days.map((d, i) => <div key={d.day} title={`${d.day.slice(8)}/${d.day.slice(5, 7)}: ${fmt(d.cents)}`} className={cn("flex-1 rounded-t-[3px]", best && d.day === best.day && d.cents > 0 ? "bg-[#ffc44d]" : i === days.length - 1 ? "bg-[#7fb2ff]" : "bg-[#3b5fd0]")} style={{ height: `${Math.max((d.cents / maxDay) * 100, 2)}%` }} />)}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-[#6f7aa3]"><span>1</span><span>Hoje</span></div>
        </div>
        <div className="rounded-2xl border border-[#1f2a5c] bg-[rgba(18,28,70,0.55)] p-4">
          <p className="text-xs text-[#9aa6cc]">Agora nos checkouts</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {([["A ver", count("viewing")], ["A preencher", count("filling")], ["A pagar", count("paying")]] as const).map(([l, n]) => <div key={l}><p className="text-2xl font-bold tabular-nums">{n}</p><p className="text-[11px] text-[#9aa6cc]">{l}</p></div>)}
          </div>
          <ul aria-label="Quem está agora no checkout" className="mt-3 space-y-1.5 border-t border-[#1f2a5c] pt-3">
            {visible.slice(0, 8).map(({ key, p, online, lastSeen }) => <li key={key} className={cn("flex items-center gap-2 text-[12.5px]", !online && "opacity-60")}>
              <span className={cn("h-2 w-2 shrink-0 rounded-full", !online ? "bg-[#5d6a92]" : p.stage === "paying" ? "animate-pulse bg-[#ffc44d]" : p.stage === "filling" ? "bg-[#a9c8ff]" : "bg-[#5d74b8]")} />
              <span className="min-w-0 flex-1 truncate">{place(p.city, p.country) || "Localização desconhecida"} <span className="text-[#9aa6cc]">· {p.title}</span></span>
              <span className={cn("shrink-0", online && p.stage === "paying" ? "font-semibold text-[#ffd27a]" : "text-[#9aa6cc]")}>{online ? STAGE_PT[p.stage] ?? p.stage : `Saiu há ${Math.max(0, Math.floor((now - lastSeen) / 60_000))} min`}</span>
              {online && <span className="w-12 shrink-0 text-right tabular-nums text-[#6f7aa3]">{ago(p.since, now)}</span>}
            </li>)}
            {extraPaying.slice(0, Math.max(0, 8 - visible.length)).map(r => <li key={r.id} className="flex items-center gap-2 text-[12.5px]">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", r.status === "paid" ? "bg-[#ffc44d]" : "animate-pulse bg-[#ffc44d]")} />
              <span className="min-w-0 flex-1 truncate">{place(r.city, r.country) || "Localização desconhecida"} <span className="text-[#9aa6cc]">· {r.product}</span></span>
              <span className="shrink-0 font-semibold text-[#ffd27a]">{r.status === "paid" ? "Pagou" : "A pagar"}</span>
              <span className="w-12 shrink-0 text-right tabular-nums text-[#6f7aa3]">{ago(r.at, now)}</span>
            </li>)}
            {visible.length + extraPaying.length > 8 && <li className="text-[11.5px] text-[#9aa6cc]">+{visible.length + extraPaying.length - 8} visitantes</li>}
            {!visible.length && !extraPaying.length && <li className="text-[12.5px] text-[#9aa6cc]">Ninguém no checkout nos últimos 5 minutos.</li>}
          </ul>
          <p className="mt-2 text-[11px] text-[#6f7aa3]">Conta quem esteve no checkout nos últimos {CHECKOUT_IDLE_MS / 60_000} minutos, como no Shopify.</p>
        </div>
      </section>

      <section aria-label="Mapa ao vivo" className="flex min-w-0 flex-col items-center justify-center">
        <div className="w-full max-w-[min(640px,92vw)]"><LiveGlobe pins={pins} /></div>
        <div className="mt-3 flex flex-wrap justify-center gap-5 text-xs text-[#9aa6cc]">
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#ffc44d]" />Vendas do mês</span>
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#7fb2ff]" />Visitantes agora</span>
        </div>
        {sales.length > withCity && <p className="mt-2 text-center text-[11px] text-[#6f7aa3]">{withCity ? `${withCity} de ${sales.length} vendas com cidade.` : "As vendas passam a aparecer no globo a partir de agora."} As anteriores não guardaram a cidade.</p>}
      </section>

      <section aria-label="Vendas ao vivo" className="flex max-h-[440px] min-w-0 flex-col xl:max-h-[760px] gap-2 overflow-hidden rounded-2xl border border-[#22306a] bg-[rgba(12,20,56,0.72)] p-3.5">
        <h2 className="mb-1 text-sm font-semibold">Vendas ao vivo</h2>
        <div className="flex flex-col gap-2 overflow-y-auto pr-0.5">
          {sales.slice(0, 30).map((s, i) => <div key={s.id} className={cn("flex items-center gap-2.5 rounded-xl border px-2.5 py-2", i === 0 && now - Date.parse(s.at) < 3_600_000 ? "border-[#ffc44d] bg-[rgba(255,196,77,0.12)]" : "border-[#1f2a5c] bg-[rgba(20,30,74,0.55)]")}>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#2f5bd3] text-[13px] font-bold text-[#e3ecff]">€</span>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2"><span className="text-sm font-bold tabular-nums">{fmt(s.amountCents, s.currency)}</span><span className="truncate text-[11.5px] text-[#c3cbe6]">{place(s.city, s.country) || s.buyer || ""}</span></div>
              <div className="flex justify-between gap-2 text-[11.5px] text-[#9aa6cc]"><span className="truncate">{s.product}</span><span className="shrink-0">{ago(s.at, now)}</span></div>
            </div>
          </div>)}
          {live.isPending && <p className="py-6 text-center text-sm text-[#9aa6cc]">A carregar…</p>}
          {live.isError && <p className="py-6 text-center text-sm text-[#ff9b8a]">Não foi possível carregar as vendas.</p>}
          {live.data && !sales.length && <p className="py-6 text-center text-sm text-[#9aa6cc]">Ainda sem vendas este mês.</p>}
        </div>
        <Link to="/comercial/transacoes" className="mt-auto pt-1 text-center text-xs text-[#8fb4ff] hover:text-[#c3d6ff]">Ver todas as transações</Link>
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
  return <div className="rounded-2xl border border-[#1f2a5c] bg-[rgba(18,28,70,0.55)] px-4 py-3"><p className="text-xs text-[#9aa6cc]">{label}</p><p className="mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl">{value}</p><p className="mt-0.5 truncate text-xs text-[#9aa6cc]">{sub}</p></div>;
}
function DarkList({ title, rows, empty }: { title: string; rows: string[][]; empty: string }) {
  return <div className="rounded-2xl border border-[#1f2a5c] bg-[rgba(18,28,70,0.55)] p-4"><p className="mb-3 text-sm font-medium">{title}</p>
    {rows.length === 0 ? <p className="text-sm text-[#9aa6cc]">{empty}</p> : <ul className="space-y-2 text-sm">{rows.map(([a, b]) => <li key={a} className="flex justify-between gap-3"><span className="truncate">{a}</span><span className="text-[#9aa6cc]">{b}</span></li>)}</ul>}</div>;
}
