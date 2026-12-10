"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Check, CheckCheck, ChevronsLeft, ChevronsRight, ChevronsUpDown, Eye, LogOut } from "lucide-react";
import { MENU } from "@/lib/menu";
import { NOME_PAPEL, supabase, type Papel } from "@/lib/db";
import { euros, haQuanto, nomeDoMes } from "@/lib/formato";
import { resumo } from "@/lib/metricas";
import { Avatar } from "./ui";
import { useSessao } from "./Sessao";
import { useCrm } from "./Crm";

/** Meta do mês corrente: faturado, níveis e o nível em vista (o primeiro ainda por bater). */
export function useMetaDoMes() {
  const crm = useCrm();
  return useMemo(() => {
    const h = crm.hoje;
    const mes = { inicio: new Date(h.getFullYear(), h.getMonth(), 1), fim: new Date(h.getFullYear(), h.getMonth() + 1, 0) };
    const r = resumo(crm, mes);
    const porBater = crm.niveis.findIndex((n) => r.bruto < n);
    return { faturado: r.bruto, vendas: r.fechadas.length, niveis: crm.niveis, nivelAuto: porBater === -1 ? Math.max(crm.niveis.length - 1, 0) : porBater };
  }, [crm]);
}

function Elo({ externo, ...p }: { externo?: boolean; href: string; className?: string; title?: string; children: React.ReactNode; "aria-current"?: "page" }) {
  return externo ? <a {...p} /> : <Link {...p} />;
}

const VER_COMO: { papel: Papel; nome: string; nota: string }[] = [
  { papel: "fundador", nome: "Fundador", nota: "Acesso completo" },
  { papel: "gestor", nome: "Gestor", nota: "Comercial, sem financeiro" },
  { papel: "closer", nome: "Closer", nota: "As suas calls e vendas" },
  { papel: "sdr", nome: "SDR", nota: "Leads sem SDR e os seus" },
];

export function Moldura({ children }: { children: React.ReactNode }) {
  const caminho = usePathname();
  const { perfil, sair } = useSessao();
  const { verComo, setVerComo } = useCrm();
  const [recolhido, setRecolhido] = useState(false);
  const [menuAcesso, setMenuAcesso] = useState(false);
  const largo = recolhido ? "" : "lg:";
  const so = (c: string) => (recolhido ? "" : c);

  return (
    <div className="flex min-h-screen">
      <aside className={`sticky top-0 z-30 flex h-screen shrink-0 flex-col bg-ink text-white ${recolhido ? "w-[72px]" : "w-[72px] lg:w-[248px]"}`}>
        <div className={`flex h-[76px] items-center justify-center ${so("lg:justify-start lg:px-6")}`}>
          <Image src="/comercial/brand/isotipo.png" alt="MM Club" width={222} height={256} className={`h-9 w-auto ${so("lg:hidden")}`} priority />
          {!recolhido && <Image src="/comercial/brand/logo-claro.png" alt="MM Club" width={426} height={160} className="hidden h-11 w-auto lg:block" priority />}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {MENU.map((grupo) => {
            const itens = grupo.itens.filter((i) => !i.papeis || i.papeis.includes(verComo));
            if (!itens.length) return null;
            return (
              <div key={grupo.grupo} className="mt-4 first:mt-1">
                <p className={`mb-1.5 px-3 text-[11.5px] font-medium text-white/40 ${recolhido ? "sr-only" : "sr-only lg:not-sr-only lg:mb-1.5 lg:block lg:px-3"}`}>{grupo.grupo}</p>
                <ul className="space-y-0.5">
                  {itens.map((item) => {
                    const ativo = caminho === item.href;
                    const Icone = item.icone;
                    return (
                      <li key={item.href} className="relative">
                        {ativo && <span className="ouro absolute -left-3 bottom-2 top-2 w-[3px] rounded-r" aria-hidden />}
                        <Elo
                          externo={item.externo} href={item.href} aria-current={ativo ? "page" : undefined} title={item.nome}
                          className={`flex h-10 items-center justify-center gap-3 rounded-xl px-3 text-[14.5px] font-medium transition-colors ${so("lg:justify-start")} ${
                            ativo ? "bg-gold/[0.12] text-white ring-1 ring-inset ring-gold/40" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                          }`}
                        >
                          <Icone size={18} strokeWidth={1.8} className={ativo ? "text-gold" : ""} />
                          <span className={recolhido ? "sr-only" : "sr-only lg:not-sr-only"}>{item.nome}</span>
                        </Elo>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
          <button type="button" onClick={() => setRecolhido((v) => !v)} aria-label="Recolher menu" className={`mt-3 hidden h-9 w-full items-center gap-3 rounded-xl px-3 text-[13px] font-medium text-white/40 hover:text-white/80 lg:flex ${recolhido ? "justify-center" : ""}`}>
            {recolhido ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
            {!recolhido && "Recolher"}
          </button>
        </nav>

        <div className="relative border-t border-white/10 p-3">
          {perfil?.papel === "fundador" && (
            <>
              {menuAcesso && (
                <div role="menu" className="absolute bottom-full left-3 z-40 mb-1 w-[222px] rounded-xl bg-white p-1 text-text shadow-2xl">
                  {VER_COMO.map((v) => (
                    <button key={v.papel} type="button" role="menuitem" onClick={() => { setVerComo(v.papel); setMenuAcesso(false); }} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-black/[0.04]">
                      <span><span className="block text-[13.5px] font-bold">{v.nome}</span><span className="block text-[12px] text-muted">{v.nota}</span></span>
                      {verComo === v.papel && <Check size={15} className="text-gold-deep" />}
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => setMenuAcesso((v) => !v)} aria-haspopup="menu" aria-expanded={menuAcesso} className={`mb-3 hidden h-10 w-full items-center gap-2 rounded-xl border border-white/10 px-3 text-[13px] font-medium text-white/70 hover:bg-white/[0.05] ${so("lg:flex")}`}>
                <Eye size={15} className="text-white/45" />
                <span className="flex-1 text-left">Acesso: {VER_COMO.find((v) => v.papel === verComo)?.nome ?? NOME_PAPEL[verComo]}</span>
                <ChevronsUpDown size={14} className="text-white/40" />
              </button>
            </>
          )}
          <div className={`flex items-center justify-center gap-3 ${so("lg:justify-start lg:px-1")}`}>
            <Link href="/perfil" title="Meu perfil" className="flex min-w-0 flex-1 items-center justify-center gap-3 lg:justify-start">
              <span className="rounded-full ring-1 ring-gold/50"><Avatar nome={perfil?.nome} tamanho={38} /></span>
              <span className={`min-w-0 ${recolhido ? "hidden" : "hidden lg:block"}`}>
                <span className="block truncate text-[14px] font-semibold">{perfil?.nome || "—"}</span>
                <span className="block truncate text-[12px] text-white/45">{perfil?.cargo || (perfil ? NOME_PAPEL[perfil.papel] : "")}</span>
              </span>
            </Link>
            <button type="button" onClick={sair} aria-label="Sair" title="Sair" className={`h-9 w-9 place-items-center rounded-lg text-white/45 hover:bg-white/[0.07] hover:text-white ${recolhido ? "hidden" : "hidden lg:grid"}`}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between gap-4 border-b border-line bg-paper/90 px-5 backdrop-blur sm:px-8">
          <PilulaDaMeta />
          <Sino />
        </header>
        <main className="flex-1 px-5 py-7 sm:px-8">
          <div className="mx-auto max-w-[1320px]">{children}</div>
        </main>
      </div>
    </div>
  );
}

function PilulaDaMeta() {
  const { hoje, aCarregar } = useCrm();
  const m = useMetaDoMes();
  const meta = m.niveis[m.nivelAuto] ?? 0;
  const pct = meta > 0 ? (m.faturado / meta) * 100 : 0;
  return (
    <Link href="/" aria-label={`Meta de ${nomeDoMes(hoje)}: ${euros(m.faturado)} de ${meta ? euros(meta) : "sem meta"}`} className="flex h-10 min-w-0 items-center gap-3 rounded-full border border-line bg-white px-4 text-[13.5px] sm:gap-4">
      <span className="hidden truncate text-muted sm:inline">Meta de {nomeDoMes(hoje)}</span>
      <span className="num whitespace-nowrap font-bold">
        {aCarregar ? "—" : euros(m.faturado)}
        <span className="font-medium text-muted"> / {meta > 0 ? euros(meta) : "sem meta"}</span>
      </span>
      <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-black/[0.07] md:block" aria-hidden>
        <span className="ouro block h-full rounded-full" style={{ width: `${Math.min(pct, 100)}%` }} />
      </span>
      <span className="num rounded-full bg-gold-wash px-2.5 py-0.5 text-[12.5px] font-bold text-gold-deep">{Math.round(pct)}%</span>
    </Link>
  );
}

type Aviso = { id: string; tipo: string; titulo: string; texto: string | null; created_at: string };

function Sino() {
  const { perfil, recarregarPerfil } = useSessao();
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(async () => {
    if (!perfil) return;
    const { data } = await supabase.from("notificacoes").select("id, tipo, titulo, texto, created_at").or(`para.is.null,para.eq.${perfil.id}`).order("created_at", { ascending: false }).limit(40);
    setAvisos(((data ?? []) as Aviso[]).filter((a) => perfil.notif?.[a.tipo] !== false).slice(0, 30));
  }, [perfil]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
    const t = setInterval(carregar, 60000);
    return () => clearInterval(t);
  }, [carregar]);

  const lidasAte = perfil?.notif_lidas_ate ?? "";
  const porLer = avisos.filter((a) => a.created_at > lidasAte).length;

  async function marcarLidas() {
    if (!perfil) return;
    await supabase.from("profiles").update({ notif_lidas_ate: new Date().toISOString() }).eq("id", perfil.id);
    await recarregarPerfil();
  }

  return (
    <div className="relative">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-label={`Notificações, ${porLer} por ler`} className="relative grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-black/5 hover:text-text">
        <Bell size={19} strokeWidth={1.8} />
        {porLer > 0 && <span className="ouro num absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10.5px] font-bold text-ink">{porLer > 9 ? "9+" : porLer}</span>}
      </button>
      {aberto && (
        <div className="absolute right-0 top-12 z-40 w-[340px] rounded-2xl border border-line bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[14px] font-bold">Notificações</p>
            <button type="button" onClick={marcarLidas} className="flex items-center gap-1 text-[12.5px] font-semibold text-gold-deep hover:underline"><CheckCheck size={14} /> Marcar tudo como lido</button>
          </div>
          <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
            {avisos.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-muted">Sem notificações por agora.</li>}
            {avisos.map((a) => (
              <li key={a.id} className="flex gap-3 px-4 py-3">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.created_at > lidasAte ? "bg-gold" : "bg-transparent"}`} />
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold">{a.titulo}</span>
                  {a.texto && <span className="block truncate text-[12.5px] text-muted">{a.texto}</span>}
                  <span className="block text-[12px] text-muted/80">{haQuanto(a.created_at)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
