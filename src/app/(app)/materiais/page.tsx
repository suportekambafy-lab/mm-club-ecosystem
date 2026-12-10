"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, ExternalLink, ImagePlus, Plus, Search, Star, Trash2 } from "lucide-react";
import { supabase } from "@/lib/db";
import { diaMes } from "@/lib/formato";
import { useSessao } from "@/components/Sessao";
import { Abas, Botao, Cabecalho, Campo, Modal, Vazio, area, campo } from "@/components/ui";

type Aba = "biblioteca" | "provas";
type Material = { id: string; aba: Aba; categoria: string | null; titulo: string; descricao: string | null; url: string | null; capa_url: string | null; destaque: boolean; updated_at: string };
const https = (u: string) => /^https:\/\//.test(u.trim());

export default function Materiais() {
  const { perfil } = useSessao();
  const gestao = perfil?.papel === "fundador" || perfil?.papel === "gestor";
  const [itens, setItens] = useState<Material[]>([]);
  const [aba, setAba] = useState<Aba>("biblioteca");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [novo, setNovo] = useState(false);
  const [capa, setCapa] = useState<Material | null>(null);
  const [f, setF] = useState({ titulo: "", categoria: "", descricao: "", url: "", capa_url: "" });
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("materiais").select("*").order("destaque", { ascending: false }).order("updated_at", { ascending: false });
    setItens((data ?? []) as Material[]);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  async function criar() {
    if (!f.titulo.trim()) return setErro("Falta o título.");
    if (f.url && !https(f.url)) return setErro("O link tem de começar por https://");
    if (f.capa_url && !https(f.capa_url)) return setErro("O link da capa tem de começar por https://");
    const { error } = await supabase.from("materiais").insert({ aba, titulo: f.titulo.trim(), categoria: f.categoria || null, descricao: f.descricao || null, url: f.url.trim() || null, capa_url: f.capa_url.trim() || null });
    if (error) return setErro("Não foi possível guardar.");
    setF({ titulo: "", categoria: "", descricao: "", url: "", capa_url: "" }); setErro(null); setNovo(false);
    await carregar();
  }
  const mudar = async (id: string, p: Partial<Material>) => { await supabase.from("materiais").update({ ...p, updated_at: new Date().toISOString() }).eq("id", id); await carregar(); };
  const daAba = itens.filter((m) => m.aba === aba);
  const categorias = [...new Set(daAba.map((m) => m.categoria).filter(Boolean) as string[])];
  const lista = daAba.filter((m) => (!cat || m.categoria === cat) && (!q || m.titulo.toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <Cabecalho titulo="Materiais" sub="Treinamentos, scripts e processos do MM Club"><Abas itens={[["biblioteca", "Biblioteca"], ["provas", "Provas sociais"]] as const} valor={aba} onChange={(a) => { setAba(a); setCat(""); }} /></Cabecalho>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-[260px]"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={`${campo} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar material" aria-label="Procurar material" /></label>
        <select aria-label="Categoria" className={`${campo} !w-auto`} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{categorias.map((c) => <option key={c}>{c}</option>)}</select>
        {gestao && <Botao variante="primario" icone={Plus} className="ml-auto" onClick={() => setNovo(true)}>Adicionar material</Botao>}
      </div>
      <div className="mt-4">
        {lista.length === 0 ? <Vazio icone={BookOpen} titulo={aba === "biblioteca" ? "A biblioteca está vazia" : "Ainda não há provas sociais"} texto={gestao ? "Adiciona pastas, scripts ou vídeos com «Adicionar material»." : "A gerência ainda não adicionou materiais."} /> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((m) => (
              <article key={m.id} className="overflow-hidden rounded-2xl border border-line bg-white">
                <div className="heroi relative grid aspect-[16/10] place-items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.capa_url ? <img src={m.capa_url} alt="" className="h-full w-full object-cover" /> : <span className="bg-gradient-to-r from-gold to-gold-light bg-clip-text px-6 text-center text-[22px] font-extrabold uppercase leading-tight text-transparent">{m.titulo}</span>}
                  {m.destaque && <span className="ouro absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full text-ink"><Star size={14} fill="currentColor" /></span>}
                </div>
                <div className="p-4">
                  {m.categoria && <p className="text-[12px] text-muted">{m.categoria}</p>}
                  <h3 className="text-[15px] font-bold">{m.titulo}</h3>
                  {m.descricao && <p className="mt-1 text-[13px] leading-relaxed text-muted">{m.descricao}</p>}
                  <div className="mt-3 flex items-center gap-1.5">
                    {m.url && <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line px-3 text-[13px] font-semibold hover:bg-black/[0.03]"><ExternalLink size={14} />Abrir</a>}
                    <span className="text-[12px] text-muted">Atualizado {diaMes(m.updated_at)}</span>
                    {gestao && <span className="ml-auto flex">
                      <button type="button" aria-label="Trocar capa" title="Trocar capa" onClick={() => setCapa(m)} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><ImagePlus size={15} /></button>
                      <button type="button" aria-label="Destacar" title="Destacar" aria-pressed={m.destaque} onClick={() => mudar(m.id, { destaque: !m.destaque })} className={`grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5 ${m.destaque ? "text-gold-deep" : "text-muted"}`}><Star size={15} /></button>
                      <button type="button" aria-label="Remover" title="Remover" onClick={async () => { await supabase.from("materiais").delete().eq("id", m.id); await carregar(); }} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><Trash2 size={15} /></button>
                    </span>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <Modal aberto={novo} onFechar={() => setNovo(false)} titulo="Adicionar material" rodape={<><Botao variante="fantasma" onClick={() => setNovo(false)}>Cancelar</Botao><Botao variante="primario" onClick={criar}>Adicionar</Botao></>}>
        <Campo rotulo="Título"><input className={campo} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} autoFocus /></Campo>
        <Campo rotulo="Categoria"><input className={campo} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} placeholder="Ex.: Treinamento SDR" list="categorias" /><datalist id="categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist></Campo>
        <Campo rotulo="Descrição"><textarea className={area} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
        <Campo rotulo="Link (Drive, vídeo, documento)"><input className={campo} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" /></Campo>
        <Campo rotulo="Link da imagem de capa (opcional)"><input className={campo} value={f.capa_url} onChange={(e) => setF({ ...f, capa_url: e.target.value })} placeholder="https://…" /></Campo>
        {erro && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[13.5px]">{erro}</p>}
      </Modal>
      {capa && (
        <Modal aberto onFechar={() => setCapa(null)} titulo="Trocar capa" sub={capa.titulo} rodape={<><Botao variante="fantasma" onClick={() => setCapa(null)}>Cancelar</Botao><Botao variante="primario" onClick={async () => { const u = (capa.capa_url ?? "").trim(); if (u && !https(u)) return; await mudar(capa.id, { capa_url: u || null }); setCapa(null); }}>Guardar</Botao></>}>
          <Campo rotulo="Link da imagem" dica="Tem de começar por https://. Em branco, fica a capa com o título."><input className={campo} value={capa.capa_url ?? ""} onChange={(e) => setCapa({ ...capa, capa_url: e.target.value })} autoFocus /></Campo>
        </Modal>
      )}
    </>
  );
}
