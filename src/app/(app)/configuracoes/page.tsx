"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Lock, Plus, Trash2 } from "lucide-react";
import { supabase, type Produto } from "@/lib/db";
import { diaHora, paraNumero } from "@/lib/formato";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Avatar, Botao, Cabecalho, Cartao, Chip, Vazio, area, campo } from "@/components/ui";

const ENDERECO = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/form-intake`;

export default function Configuracoes() {
  const crm = useCrm();
  const { perfil } = useSessao();
  const gestao = perfil?.papel === "fundador" || perfil?.papel === "gestor";
  const [ordem, setOrdem] = useState<Record<string, string>>({});
  const [novoProduto, setNovoProduto] = useState("");
  const [origens, setOrigens] = useState(crm.origens.join("\n"));
  const [motivos, setMotivos] = useState(crm.motivos.join("\n"));
  const [envios, setEnvios] = useState<{ id: string; origem: string | null; created_at: string }[]>([]);
  const [ok, setOk] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("form_envios").select("id, origem, created_at").order("created_at", { ascending: false }).limit(8);
    setEnvios(data ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  if (!gestao) return <Vazio icone={Lock} titulo="Só a gerência vê as configurações" />;

  async function guardarOrdem() {
    await Promise.all(crm.closers.map((c) => supabase.from("profiles").update({ ordem_agenda: (ordem[c.id] ?? String(c.ordem_agenda ?? "")) ? Number(ordem[c.id] ?? c.ordem_agenda) : null }).eq("id", c.id)));
    await crm.recarregar("equipa");
    setOk("ordem");
  }
  async function produto(p: Produto, dados: Partial<Produto>) {
    await supabase.from("produtos").update(dados).eq("id", p.id);
    await crm.recarregar("produtos");
  }
  async function addProduto() {
    if (!novoProduto.trim()) return;
    await supabase.from("produtos").insert({ nome: novoProduto.trim(), ordem: crm.produtos.length });
    setNovoProduto("");
    await crm.recarregar("produtos");
  }
  async function lista(chave: "origens" | "motivos_perda", texto: string) {
    const valor = [...new Set(texto.split("\n").map((x) => x.trim()).filter(Boolean))];
    await supabase.from("config").upsert({ chave, valor });
    await crm.recarregar("config");
    setOk(chave);
  }
  const exemplo = `fetch("${ENDERECO}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({\n    nome, email, whatsapp, pais, profissao,\n    origem: "Formulário MM Club",\n    submission_id: crypto.randomUUID(),\n    // ...restantes respostas\n  }),\n});`;

  return (
    <>
      <Cabecalho titulo="Configurações" sub="Produtos, listas usadas no CRM e integração do formulário" />
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Cartao titulo="Ordem para encher a agenda" sub="Os SDRs veem os horários livres por esta ordem ao marcar calls. Mesmo número = tanto faz quem fica.">
          {crm.closers.length === 0 ? <p className="text-[13.5px] text-muted">Ainda sem closers. Convida-os em Equipa.</p> : (
            <>
              <ul className="divide-y divide-line">{crm.closers.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2"><Avatar nome={c.nome} tamanho={26} /><span className="flex-1 text-[14px] font-semibold">{c.nome}</span>
                  <select aria-label={`Ordem de ${c.nome}`} className={`${campo} !w-40`} value={ordem[c.id] ?? String(c.ordem_agenda ?? "")} onChange={(e) => { setOrdem({ ...ordem, [c.id]: e.target.value }); setOk(null); }}><option value="">Fora da ordem</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}º</option>)}</select>
                </li>
              ))}</ul>
              <Botao className="mt-3" onClick={guardarOrdem}>{ok === "ordem" ? "Guardado" : "Guardar ordem"}</Botao>
            </>
          )}
        </Cartao>

        <Cartao titulo="Produtos" sub="Preço de referência sugerido ao registar uma venda (o valor real é o da venda)">
          {crm.produtos.length === 0 && <p className="mb-2 text-[13.5px] text-muted">Ainda sem produtos. Acrescenta o primeiro.</p>}
          <ul className="divide-y divide-line">{crm.produtos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-[120px] flex-1 text-[14px] font-semibold">{p.nome}</span>
              <input aria-label={`Preço de ${p.nome}`} className={`${campo} !w-24 text-right`} inputMode="decimal" defaultValue={p.preco ?? ""} placeholder="Sem preço" onBlur={(e) => { const v = e.target.value ? paraNumero(e.target.value) : null; if (v !== p.preco && (v === null || Number.isFinite(v))) produto(p, { preco: v }); }} />
              <label className="flex items-center gap-1.5 text-[12.5px]" title="Conta para o ticket médio"><input type="checkbox" className="h-4 w-4 accent-[#b59049]" checked={p.conta_ticket} onChange={(e) => produto(p, { conta_ticket: e.target.checked })} />Ticket</label>
              <label className="flex items-center gap-1.5 text-[12.5px]"><input type="checkbox" className="h-4 w-4 accent-[#b59049]" checked={p.ativo} onChange={(e) => produto(p, { ativo: e.target.checked })} />Ativo</label>
              <button type="button" aria-label={`Apagar ${p.nome}`} onClick={async () => { await supabase.from("produtos").delete().eq("id", p.id); await crm.recarregar("produtos"); }} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><Trash2 size={14} /></button>
            </li>
          ))}</ul>
          <div className="mt-3 flex gap-2"><input aria-label="Nome do novo produto" className={campo} value={novoProduto} onChange={(e) => setNovoProduto(e.target.value)} placeholder="Nome do produto" onKeyDown={(e) => e.key === "Enter" && addProduto()} /><Botao icone={Plus} onClick={addProduto}>Adicionar</Botao></div>
        </Cartao>

        <Cartao titulo="Formulário de captação" sub="Cada envio cria um lead em Novo lead e avisa a equipa">
          <div className="flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-paper px-3 py-2 text-[12px]">{ENDERECO}</code><button type="button" aria-label="Copiar endereço" onClick={() => navigator.clipboard?.writeText(ENDERECO)} className="grid h-9 w-9 place-items-center rounded-lg border border-line hover:bg-black/[0.03]"><Copy size={14} /></button></div>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-ink p-4 text-[12px] leading-relaxed text-gold-light">{exemplo}</pre>
          <p className="mb-1.5 mt-4 text-[13px] font-bold">Últimos envios</p>
          {envios.length === 0 ? <p className="text-[13px] text-muted">Ainda sem envios.</p> : <ul className="divide-y divide-line">{envios.map((e) => <li key={e.id} className="flex items-center justify-between py-1.5 text-[13px]"><span><span className="num text-muted">{diaHora(e.created_at)}</span> · {e.origem ?? "Formulário"}</span><Chip tom="verde">Lead criado</Chip></li>)}</ul>}
        </Cartao>

        <div className="space-y-4">
          <Cartao titulo="Origens de lead" sub="Uma por linha">
            <textarea aria-label="Origens de lead" className={`${area} min-h-[150px]`} value={origens} onChange={(e) => { setOrigens(e.target.value); setOk(null); }} />
            <Botao className="mt-2" onClick={() => lista("origens", origens)}>{ok === "origens" ? "Guardado" : "Guardar"}</Botao>
          </Cartao>
          <Cartao titulo="Motivos de perda" sub="Uma por linha">
            <textarea aria-label="Motivos de perda" className={`${area} min-h-[150px]`} value={motivos} onChange={(e) => { setMotivos(e.target.value); setOk(null); }} />
            <Botao className="mt-2" onClick={() => lista("motivos_perda", motivos)}>{ok === "motivos_perda" ? "Guardado" : "Guardar"}</Botao>
          </Cartao>
        </div>
      </div>
    </>
  );
}
