"use client";

import { useCallback, useEffect, useState } from "react";
import { MailPlus, Trash2, UsersRound } from "lucide-react";
import { NOME_PAPEL, supabase, type Papel, type Perfil } from "@/lib/db";
import { paraNumero } from "@/lib/formato";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Avatar, Botao, Cabecalho, Campo, Chip, Modal, Tabela, Td, Th, Vazio, campo } from "@/components/ui";

type Convite = { email: string; nome: string | null; papel: Papel; cargo: string | null; vende: boolean; comissao: number | null };
const PAPEIS = Object.entries(NOME_PAPEL) as [Papel, string][];

export default function Equipa() {
  const crm = useCrm();
  const { perfil } = useSessao();
  const gestao = perfil?.papel === "fundador" || perfil?.papel === "gestor";
  const [convites, setConvites] = useState<Convite[]>([]);
  const [inativos, setInativos] = useState(false);
  const [convidar, setConvidar] = useState(false);
  const [editar, setEditar] = useState<Perfil | null>(null);
  const [f, setF] = useState({ nome: "", email: "", papel: "sdr" as Papel, cargo: "", vende: false, comissao: "" });
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!gestao) return;
    const { data } = await supabase.from("convites").select("*").order("created_at");
    setConvites((data ?? []) as Convite[]);
  }, [gestao]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  async function enviar() {
    const email = f.email.trim().toLowerCase();
    if (!f.nome.trim() || !/^\S+@\S+\.\S+$/.test(email)) return setErro("Indica o nome e um e-mail válido.");
    const { error } = await supabase.from("convites").upsert({ email, nome: f.nome.trim(), papel: f.papel, cargo: f.cargo || null, vende: f.vende || f.papel === "closer", comissao: f.comissao ? paraNumero(f.comissao) : null });
    if (error) return setErro("Não foi possível guardar o convite.");
    setF({ nome: "", email: "", papel: "sdr", cargo: "", vende: false, comissao: "" }); setErro(null); setConvidar(false);
    await carregar();
  }
  async function guardarPerfil() {
    if (!editar) return;
    await supabase.from("profiles").update({ nome: editar.nome, papel: editar.papel, cargo: editar.cargo, vende: editar.vende, comissao: editar.comissao, fixo: editar.fixo, ativo: editar.ativo }).eq("id", editar.id);
    setEditar(null);
    await crm.recarregar("equipa");
  }
  const pendentes = convites.filter((c) => !crm.equipa.some((p) => p.email === c.email));
  const lista = crm.equipa.filter((p) => inativos || p.ativo);
  const url = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <>
      <Cabecalho titulo="Equipa" sub="Convide colaboradores, defina papéis e desative acessos">
        {gestao && <Botao variante="primario" icone={MailPlus} onClick={() => setConvidar(true)}>Convidar colaborador</Botao>}
      </Cabecalho>
      <div className="mt-5">
        {lista.length === 0 ? <Vazio icone={UsersRound} titulo="Ainda não há ninguém na equipa" /> : (
          <Tabela cabecalho={<><Th>Colaborador</Th><Th>Papel</Th><Th>Vende</Th><Th>Comissão</Th><Th>Estado</Th><Th /></>}>
            {lista.map((p) => (
              <tr key={p.id}>
                <Td><span className="flex items-center gap-3"><Avatar nome={p.nome} tamanho={32} /><span><span className="block font-bold">{p.nome}</span><span className="text-[12px] text-muted">{p.email}</span></span></span></Td>
                <Td><span className="block font-semibold">{NOME_PAPEL[p.papel]}</span><span className="text-[12px] text-muted">{p.cargo ?? NOME_PAPEL[p.papel]}</span></Td>
                <Td>{p.vende ? <Chip tom="ambar">Sim</Chip> : <span className="text-muted">Não</span>}</Td>
                <Td className="num">{p.comissao != null ? `${p.comissao}%` : ""}</Td>
                <Td><Chip tom={p.ativo ? "verde" : "cinza"}>{p.ativo ? "Ativo" : "Inativo"}</Chip></Td>
                <Td>{gestao && <Botao pequeno variante="fantasma" onClick={() => setEditar({ ...p })}>Editar</Botao>}</Td>
              </tr>
            ))}
          </Tabela>
        )}
        {crm.equipa.some((p) => !p.ativo) && <button type="button" onClick={() => setInativos((v) => !v)} className="mt-3 text-[13px] font-semibold text-gold-deep hover:underline">{inativos ? "Esconder" : "Mostrar"} inativos e ex-colaboradores ({crm.equipa.filter((p) => !p.ativo).length})</button>}
      </div>

      {gestao && pendentes.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 text-[15px] font-bold">Convites à espera</h2>
          <p className="mb-3 text-[13px] text-muted">Estas pessoas entram em {url}/comercial/login, escolhem «Criar conta» com este e-mail e ficam logo com o papel indicado.</p>
          <Tabela cabecalho={<><Th>Nome</Th><Th>E-mail</Th><Th>Papel</Th><Th /></>}>
            {pendentes.map((c) => <tr key={c.email}><Td className="font-semibold">{c.nome}</Td><Td className="text-muted">{c.email}</Td><Td>{NOME_PAPEL[c.papel]}{c.cargo ? ` · ${c.cargo}` : ""}</Td><Td><button type="button" aria-label="Retirar convite" onClick={async () => { await supabase.from("convites").delete().eq("email", c.email); await carregar(); }} className="text-muted hover:text-text"><Trash2 size={15} /></button></Td></tr>)}
          </Tabela>
        </>
      )}

      <Modal aberto={convidar} onFechar={() => setConvidar(false)} titulo="Convidar colaborador" sub="A pessoa cria a conta no login do CRM com este e-mail e entra já com o papel escolhido." rodape={<><Botao variante="fantasma" onClick={() => setConvidar(false)}>Cancelar</Botao><Botao variante="primario" onClick={enviar}>Guardar convite</Botao></>}>
        <Campo rotulo="Nome"><input className={campo} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus /></Campo>
        <Campo rotulo="E-mail"><input type="email" className={campo} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Papel"><select className={campo} value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value as Papel })}>{PAPEIS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
          <Campo rotulo="Cargo (opcional)"><input className={campo} value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} placeholder="Ex.: Diretor comercial" /></Campo>
          <Campo rotulo="Comissão % (opcional)"><input className={campo} inputMode="decimal" value={f.comissao} onChange={(e) => setF({ ...f, comissao: e.target.value })} /></Campo>
        </div>
        <label className="flex items-start gap-2 rounded-xl border border-line p-3 text-[13.5px]"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#b59049]" checked={f.vende} onChange={(e) => setF({ ...f, vende: e.target.checked })} /><span><b>Também vende</b><span className="block text-[12.5px] text-muted">Recebe calls na agenda, aparece como closer e tem o painel «As minhas vendas».</span></span></label>
        {erro && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[13.5px]">{erro}</p>}
      </Modal>

      {editar && (
        <Modal aberto onFechar={() => setEditar(null)} titulo={`Editar ${editar.nome}`} sub={editar.email ?? undefined} rodape={<><Botao variante="fantasma" onClick={() => setEditar(null)}>Cancelar</Botao><Botao variante="primario" onClick={guardarPerfil}>Guardar</Botao></>}>
          <Campo rotulo="Nome"><input className={campo} value={editar.nome} onChange={(e) => setEditar({ ...editar, nome: e.target.value })} /></Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Papel"><select className={campo} value={editar.papel} onChange={(e) => setEditar({ ...editar, papel: e.target.value as Papel })}>{PAPEIS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
            <Campo rotulo="Cargo"><input className={campo} value={editar.cargo ?? ""} onChange={(e) => setEditar({ ...editar, cargo: e.target.value || null })} /></Campo>
            <Campo rotulo="Comissão %"><input className={campo} inputMode="decimal" value={editar.comissao ?? ""} onChange={(e) => setEditar({ ...editar, comissao: e.target.value ? paraNumero(e.target.value) : null })} /></Campo>
            <Campo rotulo="Fixo mensal (€)"><input className={campo} inputMode="decimal" value={editar.fixo ?? ""} onChange={(e) => setEditar({ ...editar, fixo: e.target.value ? paraNumero(e.target.value) : null })} /></Campo>
          </div>
          <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" className="h-4 w-4 accent-[#b59049]" checked={editar.vende} onChange={(e) => setEditar({ ...editar, vende: e.target.checked })} />Também vende</label>
          <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" className="h-4 w-4 accent-[#b59049]" checked={editar.ativo} disabled={editar.id === perfil?.id} onChange={(e) => setEditar({ ...editar, ativo: e.target.checked })} />Acesso ativo</label>
        </Modal>
      )}
    </>
  );
}
