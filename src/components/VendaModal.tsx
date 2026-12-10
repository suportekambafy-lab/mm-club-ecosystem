"use client";

import { useState } from "react";
import { FORMAS, supabase, type Lead } from "@/lib/db";
import { iso, paraNumero } from "@/lib/formato";
import { useCrm } from "./Crm";
import { useSessao } from "./Sessao";
import { Botao, Campo, Modal, area, campo } from "./ui";

/** Regista uma venda (ou só o sinal). Sem lead, cria o lead e a venda de uma vez. */
export function VendaModal({ aberto, onFechar, lead, soSinal }: { aberto: boolean; onFechar: () => void; lead?: Lead | null; soSinal?: boolean }) {
  const crm = useCrm();
  const { perfil } = useSessao();
  const produtos = crm.produtos.filter((p) => p.ativo);
  const [f, setF] = useState(() => ({
    nome: "", whatsapp: "", email: "", produto: "", valor: "", data: iso(new Date()), forma: FORMAS[0], parcelas: "3",
    closer: lead?.closer_id ?? (perfil?.vende ? perfil.id : ""), sdr: lead?.sdr_id ?? "", sinal: !!soSinal, recebido: "", fecho: "", teveCall: false, obs: "",
  }));
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((a) => ({ ...a, [k]: v }));
  const recorrente = f.forma === "Pagamento Recorrente";

  async function guardar() {
    const valor = paraNumero(f.valor);
    const nome = lead?.nome ?? f.nome.trim();
    if (!nome) return setErro("Falta o nome do cliente.");
    if (!Number.isFinite(valor) || valor <= 0) return setErro("Indica o valor da venda.");
    if (!f.closer) return setErro("Escolhe o closer.");
    const parcelas = recorrente ? Math.max(2, Math.round(paraNumero(f.parcelas) || 2)) : 1;
    const recebido = f.recebido.trim() === "" ? (f.sinal ? 0 : recorrente ? valor / parcelas : valor) : paraNumero(f.recebido);
    if (!Number.isFinite(recebido) || recebido < 0) return setErro("O valor recebido não é válido.");
    if (f.sinal && recebido <= 0) return setErro("Indica o valor do sinal pago.");
    setAGuardar(true);
    setErro(null);

    let leadId = lead?.id ?? null;
    const etapa = f.sinal ? "sinal" : "venda";
    if (!leadId) {
      const { data, error } = await supabase.from("leads").insert({ nome, whatsapp: f.whatsapp || null, email: f.email || null, origem: "Venda direta", etapa, closer_id: f.closer, sdr_id: f.sdr || null }).select("id").single();
      if (error) { setAGuardar(false); return setErro("Não foi possível criar o lead."); }
      leadId = data.id;
    } else {
      await supabase.from("leads").update({ etapa, etapa_desde: new Date().toISOString(), closer_id: f.closer, sdr_id: f.sdr || lead?.sdr_id || null, ...(f.sinal && f.fecho ? { follow_up_em: `${f.fecho}T10:00:00`, follow_up_acao: "Fechar o sinal", follow_up_resp: f.closer } : {}) }).eq("id", leadId);
    }
    const { data: venda, error } = await supabase.from("vendas").insert({
      lead_id: leadId, cliente_nome: nome, email: lead?.email ?? (f.email || null), whatsapp: lead?.whatsapp ?? (f.whatsapp || null),
      produto: f.produto || null, valor, data_venda: f.data, forma_pagamento: f.forma, parcelas, closer_id: f.closer, sdr_id: f.sdr || null,
      e_sinal: f.sinal, sinal_em: f.sinal ? f.data : null, fecho_previsto: f.sinal ? f.fecho || null : null, teve_call: f.teveCall, observacoes: f.obs || null,
    }).select("id").single();
    if (error || !venda) { setAGuardar(false); return setErro("Não foi possível registar a venda."); }
    if (recebido > 0) await supabase.from("recebimentos").insert({ venda_id: venda.id, valor: recebido, data: f.data, tipo: f.sinal ? "sinal" : "venda", confirmado: true });
    if (!f.sinal && parcelas > 1) {
      await supabase.from("planos").insert({ venda_id: venda.id, aluno_nome: nome, email: lead?.email ?? (f.email || null), whatsapp: lead?.whatsapp ?? (f.whatsapp || null), valor_total: valor, n_parcelas: parcelas, valor_parcela: Math.round((valor / parcelas) * 100) / 100, data_entrada: f.data, pagas: recebido > 0 ? 1 : 0, metodo: f.forma });
    }
    await crm.registar(leadId!, f.sinal ? "sinal" : "venda", `${f.produto || "Venda"} · ${valor} €`);
    await crm.avisar(f.sinal ? "sinal" : "venda", f.sinal ? "Sinal recebido" : "Venda registada", `${nome} · ${valor} € · Closer ${crm.nomeDe(f.closer)}`);
    await crm.recarregar("leads", "vendas", "recebimentos", "planos", "alunos", "eventos");
    setAGuardar(false);
    onFechar();
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={f.sinal && soSinal ? "Registar sinal" : lead ? "Registar venda" : "Nova venda concluída"} sub={lead ? lead.nome : "Cria o lead e a venda de uma vez."}
      rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={guardar} disabled={aGuardar}>{f.sinal ? "Registar sinal" : "Registar venda"}</Botao></>}>
      {!lead && (
        <>
          <Campo rotulo="Nome"><input className={campo} value={f.nome} onChange={(e) => set("nome", e.target.value)} autoFocus /></Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="WhatsApp"><input className={campo} value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="+351 9…" /></Campo>
            <Campo rotulo="E-mail"><input type="email" className={campo} value={f.email} onChange={(e) => set("email", e.target.value)} /></Campo>
          </div>
        </>
      )}
      <div>
        <span className="mb-1.5 block text-[13px] font-semibold">Produto</span>
        {produtos.length === 0 ? <p className="text-[13px] text-muted">Ainda não há produtos. Cria-os em Configurações.</p> : (
          <div className="flex flex-wrap gap-2">
            {produtos.map((p) => (
              <button key={p.id} type="button" onClick={() => setF((a) => ({ ...a, produto: p.nome, valor: a.valor || (p.preco ? String(p.preco) : "") }))} className={`h-10 rounded-xl border px-4 text-[13.5px] font-semibold ${f.produto === p.nome ? "border-gold bg-gold-wash text-gold-deep" : "border-line bg-white hover:bg-black/[0.03]"}`}>{p.nome}</button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo={f.sinal ? "Valor total de fechamento (€)" : "Valor da venda (€)"} dica={f.sinal ? "O valor que o cliente vai pagar no total." : undefined}><input className={campo} inputMode="decimal" value={f.valor} onChange={(e) => set("valor", e.target.value)} placeholder="Ex.: 997" /></Campo>
        <Campo rotulo={f.sinal ? "Data do sinal" : "Data da venda"}><input type="date" className={campo} value={f.data} onChange={(e) => set("data", e.target.value)} /></Campo>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo={f.sinal ? "Como pagou o sinal" : "Forma de pagamento"}>
          <select className={campo} value={f.forma} onChange={(e) => set("forma", e.target.value)}>{FORMAS.filter((x) => !f.sinal || x !== "Pagamento Recorrente").map((x) => <option key={x}>{x}</option>)}</select>
        </Campo>
        {recorrente && !f.sinal && <Campo rotulo="Nº de parcelas"><input className={campo} inputMode="numeric" value={f.parcelas} onChange={(e) => set("parcelas", e.target.value)} /></Campo>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Closer"><select className={campo} value={f.closer} onChange={(e) => set("closer", e.target.value)}><option value="">Escolher closer</option>{crm.closers.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
        <Campo rotulo="SDR"><select className={campo} value={f.sdr} onChange={(e) => set("sdr", e.target.value)}><option value="">Sem SDR</option>{crm.ativos.filter((p) => p.papel === "sdr" || p.papel === "fundador" || p.papel === "gestor").map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
      </div>
      {!soSinal && <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" checked={f.sinal} onChange={(e) => set("sinal", e.target.checked)} className="h-4 w-4 accent-[#b59049]" />Pagou só um sinal por agora</label>}
      <div className="rounded-xl bg-black/[0.035] p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13.5px] font-semibold">{f.sinal ? "Valor do sinal pago (€)" : "Valor líquido recebido"}</span>
          <span className="flex items-center gap-1.5"><input className={`${campo} !w-28 text-right`} inputMode="decimal" value={f.recebido} onChange={(e) => set("recebido", e.target.value)} placeholder={f.sinal ? "0" : "auto"} aria-label="Valor recebido" />€</span>
        </div>
        <p className="mt-1.5 text-[12px] text-muted">{f.sinal ? "O sinal não conta como venda até o resto ser pago. O lead fica em Follow-up com tarefa para o closer no fecho previsto." : "Em branco, conta o valor todo (ou a primeira parcela num pagamento recorrente). Só conta como recebido depois de um fundador confirmar."}</p>
      </div>
      {f.sinal && <Campo rotulo="Fecho previsto" dica="Quando o cliente deve pagar o resto. Aparece em Vendas › Sinais para o follow-up."><input type="date" className={campo} value={f.fecho} onChange={(e) => set("fecho", e.target.value)} /></Campo>}
      <div className="flex items-center gap-3 text-[13.5px]">
        <span className="font-semibold">Teve call?</span>
        {[true, false].map((v) => <button key={String(v)} type="button" onClick={() => set("teveCall", v)} className={`h-8 rounded-lg border px-3 font-semibold ${f.teveCall === v ? "border-gold bg-gold-wash text-gold-deep" : "border-line"}`}>{v ? "Sim" : "Não"}</button>)}
      </div>
      <Campo rotulo="Observações (opcional)"><textarea className={area} value={f.obs} onChange={(e) => set("obs", e.target.value)} /></Campo>
      {erro && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[13.5px]">{erro}</p>}
    </Modal>
  );
}
