"use client";

import { useState } from "react";
import { NOME_PAPEL, supabase } from "@/lib/db";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Avatar, Botao, Cabecalho, Campo, Cartao, campo } from "@/components/ui";

const AVISOS: [string, string][] = [
  ["novo_lead", "Novo lead"], ["atribuido", "Lead atribuído a mim"], ["call_marcada", "Call marcada"], ["call_remarcada", "Call remarcada"],
  ["call_cancelada", "Call cancelada"], ["no_show", "No-show para recuperar"], ["venda", "Venda registada"], ["sinal", "Sinal recebido"],
  ["pagamento_confirmado", "Pagamento confirmado"], ["pagamento_por_confirmar", "Pagamento por confirmar"],
];

export default function PerfilPagina() {
  const { perfil, sessao, recarregarPerfil } = useSessao();
  const crm = useCrm();
  const [nome, setNome] = useState(perfil?.nome ?? "");
  const [telefone, setTelefone] = useState(perfil?.telefone ?? "");
  const [notif, setNotif] = useState<Record<string, boolean>>(perfil?.notif ?? {});
  const [s1, setS1] = useState("");
  const [s2, setS2] = useState("");
  const [msg, setMsg] = useState<{ onde: string; texto: string; erro?: boolean } | null>(null);
  if (!perfil) return null;

  async function guardar(dados: Record<string, unknown>, onde: string) {
    const { error } = await supabase.from("profiles").update(dados).eq("id", perfil!.id);
    setMsg({ onde, texto: error ? "Não foi possível guardar." : "Guardado.", erro: !!error });
    await recarregarPerfil();
    await crm.recarregar("equipa");
  }
  async function senha() {
    if (s1.length < 10) return setMsg({ onde: "senha", texto: "A senha precisa de pelo menos 10 caracteres.", erro: true });
    if (s1 !== s2) return setMsg({ onde: "senha", texto: "As duas senhas não são iguais.", erro: true });
    const { error } = await supabase.auth.updateUser({ password: s1 });
    setMsg({ onde: "senha", texto: error ? "Não foi possível alterar a senha." : "Senha alterada.", erro: !!error });
    if (!error) { setS1(""); setS2(""); }
  }
  async function link() {
    const { error } = await supabase.auth.resetPasswordForEmail(sessao!.user.email!, { redirectTo: `${window.location.origin}/comercial/login` });
    setMsg({ onde: "senha", texto: error ? "Não foi possível enviar o e-mail." : "Enviámos um link para o teu e-mail.", erro: !!error });
  }
  const Aviso = ({ onde }: { onde: string }) => (msg?.onde === onde ? <span role="status" className={`ml-3 text-[13px] ${msg.erro ? "text-[#b5372b]" : "text-emerald-700"}`}>{msg.texto}</span> : null);

  return (
    <>
      <Cabecalho titulo="Meu perfil" />
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Cartao>
            <div className="flex items-center gap-4"><Avatar nome={perfil.nome} tamanho={64} /><div><p className="text-[18px] font-bold">{perfil.nome}</p><p className="text-[13px] text-muted">{perfil.cargo ?? NOME_PAPEL[perfil.papel]}</p><p className="text-[13px] text-muted">{perfil.email}</p></div></div>
            <div className="mt-5 space-y-3">
              <Campo rotulo="Nome"><input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
              <Campo rotulo="Telefone profissional"><input className={campo} value={telefone} onChange={(e) => setTelefone(e.target.value)} /></Campo>
              <div><Botao variante="primario" onClick={() => guardar({ nome: nome.trim() || perfil.nome, telefone: telefone || null }, "dados")}>Guardar</Botao><Aviso onde="dados" /></div>
            </div>
          </Cartao>
          <Cartao titulo="Senha" sub="Pelo menos 10 caracteres">
            <div className="space-y-3">
              <Campo rotulo="Nova senha"><input type="password" autoComplete="new-password" className={campo} value={s1} onChange={(e) => setS1(e.target.value)} /></Campo>
              <Campo rotulo="Repetir nova senha"><input type="password" autoComplete="new-password" className={campo} value={s2} onChange={(e) => setS2(e.target.value)} /></Campo>
              <div className="flex flex-wrap items-center gap-2"><Botao variante="primario" onClick={senha}>Alterar senha</Botao><Botao variante="fantasma" onClick={link}>Receber link por e-mail</Botao><Aviso onde="senha" /></div>
            </div>
          </Cartao>
        </div>
        <Cartao titulo="Notificações" sub="Escolha o que quer ver no sino do CRM">
          <ul className="divide-y divide-line">
            {AVISOS.map(([k, nomeAviso]) => (
              <li key={k}><label className="flex items-center justify-between py-2.5 text-[14px]">{nomeAviso}<input type="checkbox" className="h-4 w-4 accent-[#b59049]" checked={notif[k] !== false} onChange={(e) => setNotif({ ...notif, [k]: e.target.checked })} /></label></li>
            ))}
          </ul>
          <div className="mt-3"><Botao variante="primario" onClick={() => guardar({ notif }, "notif")}>Guardar preferências</Botao><Aviso onde="notif" /></div>
          <p className="mt-3 text-[12.5px] text-muted">Os avisos no telemóvel (com o CRM fechado) ainda não estão ativos nesta versão.</p>
        </Cartao>
      </div>
    </>
  );
}
