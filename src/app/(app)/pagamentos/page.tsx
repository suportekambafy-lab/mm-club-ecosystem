"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, CreditCard, ExternalLink, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/db";
import { euros, paraNumero } from "@/lib/formato";
import { useSessao } from "@/components/Sessao";
import { Abas, Botao, Cabecalho, Campo, Chip, Modal, Vazio, campo } from "@/components/ui";

type Grupo = "a_vista" | "recorrente" | "outros" | "sinais";
type Link = { id: string; grupo: Grupo; valor: number; descricao: string | null; url: string; ordem: number };
const GRUPOS = [["a_vista", "À vista"], ["recorrente", "Recorrente"], ["outros", "Outros"], ["sinais", "Sinais"]] as const;

export default function Pagamentos() {
  const { perfil } = useSessao();
  const gestao = perfil?.papel === "fundador" || perfil?.papel === "gestor";
  const [links, setLinks] = useState<Link[]>([]);
  const [grupo, setGrupo] = useState<Grupo>("a_vista");
  const [editar, setEditar] = useState(false);
  const [novo, setNovo] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [f, setF] = useState({ valor: "", descricao: "", url: "" });
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("links_pagamento").select("*").order("valor");
    setLinks(((data ?? []) as Link[]).map((l) => ({ ...l, valor: Number(l.valor) })));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  async function criar() {
    const valor = paraNumero(f.valor);
    if (!Number.isFinite(valor) || valor <= 0) return setErro("Indica o valor.");
    if (!/^https:\/\//.test(f.url.trim())) return setErro("O link tem de começar por https://");
    const { error } = await supabase.from("links_pagamento").insert({ grupo, valor, descricao: f.descricao || null, url: f.url.trim() });
    if (error) return setErro("Não foi possível guardar o link.");
    setF({ valor: "", descricao: "", url: "" }); setErro(null); setNovo(false);
    await carregar();
  }
  async function apagar(id: string) {
    await supabase.from("links_pagamento").delete().eq("id", id);
    await carregar();
  }
  const doGrupo = links.filter((l) => l.grupo === grupo);

  return (
    <>
      <Cabecalho titulo="Links de pagamento" sub="Copie o link e envie ao lead. O pagamento é feito na plataforma do link.">
        {gestao && <Botao variante={editar ? "primario" : "secundario"} icone={editar ? Check : Pencil} onClick={() => setEditar((v) => !v)}>{editar ? "Concluir" : "Editar links"}</Botao>}
        {gestao && <Botao variante="ouro" icone={Plus} onClick={() => setNovo(true)}>Novo link</Botao>}
      </Cabecalho>
      <Abas className="mt-4" itens={GRUPOS} valor={grupo} onChange={setGrupo} />
      <div className="mt-4">
        {doGrupo.length === 0 ? <Vazio icone={CreditCard} titulo="Ainda não há links aqui" texto={gestao ? "Cria o primeiro com «Novo link»: valor, descrição e o endereço de pagamento." : "A gerência ainda não adicionou links de pagamento."} /> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {doGrupo.map((l) => (
              <article key={l.id} className="rounded-2xl border border-line bg-white p-4">
                <div className="flex items-start justify-between"><p className="num text-[22px] font-extrabold">{euros(l.valor)}</p><Chip tom="ambar">{GRUPOS.find((g) => g[0] === l.grupo)?.[1]}</Chip></div>
                <p className="text-[13px] text-muted">{l.descricao || "Pagamento único"}</p>
                <p className="mt-3 truncate rounded-lg bg-paper px-3 py-2 font-mono text-[12px] text-muted">{l.url.replace(/^https:\/\//, "")}</p>
                <div className="mt-3 flex items-center gap-1.5">
                  <Botao pequeno variante="primario" icone={copiado === l.id ? Check : Copy} onClick={() => { navigator.clipboard?.writeText(l.url); setCopiado(l.id); }}>{copiado === l.id ? "Copiado" : "Copiar link"}</Botao>
                  <a href={`https://wa.me/?text=${encodeURIComponent(l.url)}`} target="_blank" rel="noreferrer" aria-label="Enviar por WhatsApp" title="Enviar por WhatsApp" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><MessageCircle size={15} /></a>
                  <a href={l.url} target="_blank" rel="noreferrer" aria-label="Abrir o link" title="Abrir o link" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><ExternalLink size={15} /></a>
                  {editar && <button type="button" aria-label="Apagar link" onClick={() => apagar(l.id)} className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-[#b5372b] hover:bg-danger/10"><Trash2 size={15} /></button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <Modal aberto={novo} onFechar={() => setNovo(false)} titulo="Novo link de pagamento" sub={`Fica em «${GRUPOS.find((g) => g[0] === grupo)?.[1]}».`} rodape={<><Botao variante="fantasma" onClick={() => setNovo(false)}>Cancelar</Botao><Botao variante="primario" onClick={criar}>Guardar link</Botao></>}>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Valor (€)"><input className={campo} inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} autoFocus /></Campo>
          <Campo rotulo="Descrição"><input className={campo} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Pagamento único · 3× 97 €" /></Campo>
        </div>
        <Campo rotulo="Link"><input className={campo} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" /></Campo>
        {erro && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[13.5px]">{erro}</p>}
      </Modal>
    </>
  );
}
