import { Suspense, useState } from "react";
import { useSuspenseQuery, useQueryClient, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { commercialMembers, giveCommercialAccess } from "@/lib/commercial/commercial.functions";
import { commercialMembersOptions } from "@/lib/commercial/members-query";
import { Button } from "@/components/ui/button";
import { KeyRound, Search, Loader2, Pencil, Trash2, UserPlus } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { MemberAccountDialog, type AccountDialogState } from "@/components/commercial/member-account-dialog";
import { ResendAccessButton } from "@/components/commercial/resend-access-button";
import { ChangeEmailButton } from "@/components/commercial/change-email-button";
import { toast } from "sonner";
import { manualAccessSchema, type AccessDuration } from "@/lib/commercial/rules";
import { AccessDurationPicker } from "@/components/commercial/access-duration-picker";
import { superAdminStudioCredits } from "@/lib/super-admin-credits.functions";
import { StudioCreditsDialog } from "@/components/commercial/studio-credits-dialog";
import { Coins } from "lucide-react";
import { PhoneCell } from "@/components/commercial/phone-cell";

type MembersResult = Awaited<ReturnType<typeof commercialMembers>>;
type Member = MembersResult["members"][number];
const date = (value: string) => new Date(value).toLocaleDateString("pt-PT");
/**
 * Lista de utilizadores (Comercial › Utilizadores e Webinar › Utilizadores). Só acesso total; o servidor também recusa.
 * victor 12/12/2026: na lista fica só "Reenviar acesso"; os outros botões (novo utilizador, dar acesso, créditos,
 * corrigir, eliminar) só aparecem com `full` (o fundador no Comercial). As funções continuam todas no servidor.
 * victor 17/12/2026: com `manage` aparecem só "Novo utilizador" e "Dar acesso" (usado em /webinar/utilizadores, só super admin).
 * victor 18/12/2026: com `addStudent` aparece ao lado do título um botão pequeno "Adicionar aluno" (Comercial › Utilizadores):
 * cria a conta já com acesso e envia logo o email de boas-vindas do MM Club. A lista continua só com "Reenviar acesso".
 */
export function MembersPage({ full = false, manage = full, addStudent = false }: { full?: boolean; manage?: boolean; addStudent?: boolean }) {
  
  const { data } = useSuspenseQuery(commercialMembersOptions);
  const qc = useQueryClient();
  const find = useServerFn(commercialMembers);
  const give = useServerFn(giveCommercialAccess);
  const [search,setSearch] = useState("");
  const [results,setResults] = useState<(MembersResult & { term: string }) | null>(null);
  const [selected,setSelected] = useState<Member | null>(null);
  const [months,setMonths] = useState<AccessDuration>(1);
  const [reason,setReason] = useState("");
  const [busy,setBusy] = useState(false);
  const [accountDialog,setAccountDialog] = useState<AccountDialogState | null>(null);
  async function refreshAfterEmail() {
    await qc.invalidateQueries({queryKey:["commercial-members"]});
    if (results) { try { setResults({ ...(await find({data:{search: results.term}})), term: results.term }); } catch { setResults(null); } }
  }
  async function refreshMembers() { setResults(null); setSearch(""); await qc.invalidateQueries({queryKey:["commercial-members"]}); }
  const current = results ?? data;
  const members = current.members;
  const nf = (n: number) => n.toLocaleString("pt-PT");
  const creditsFn = useServerFn(superAdminStudioCredits);
  const memberIds = members.map(m => m.id);
  const credits = useQuery({ queryKey: ["super-admin-credits", memberIds], queryFn: () => creditsFn({ data: { userIds: memberIds } }), staleTime: 30_000, enabled: full });
  const showCredits = full && credits.data?.allowed === true;
  const [creditsFor,setCreditsFor] = useState<Member | null>(null);
  async function searchMembers(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { const term = search.trim(); setResults(term ? { ...(await find({data:{search: term}})), term } : null); } catch { toast.error("Não foi possível pesquisar."); } finally { setBusy(false); }
  }
  async function grant(e: React.FormEvent) {
    e.preventDefault(); if(!selected) return;
    const parsed = manualAccessSchema.safeParse({userId:selected.id,months,reason});
    if(!parsed.success) return toast.error("Indica o motivo do acesso (mínimo 3 caracteres).");
    setBusy(true);
    try {
      const result = await give({data:parsed.data});
      toast.success(result.expiresAt ? `Acesso atribuído até ${date(result.expiresAt)}` : "Acesso vitalício atribuído.");
      setSelected(null); setReason(""); setResults(null); setSearch("");
      await qc.invalidateQueries({queryKey:["commercial-members"]});
    } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível atribuir acesso."); } finally { setBusy(false); }
  }
  return <div className="commercial-enter space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="font-display text-3xl">Utilizadores</h1><p className="mt-2 text-sm text-admin-muted">Membros da plataforma MM Club</p></div>{manage ? <Button onClick={()=>setAccountDialog({mode:"create"})}><UserPlus />Novo utilizador</Button> : addStudent && <Button size="sm" onClick={()=>setAccountDialog({mode:"create",student:true})}><UserPlus />Adicionar aluno</Button>}</div>
    <form onSubmit={searchMembers} className="flex max-w-2xl gap-2">
      <label className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-admin-muted"/><input aria-label="Pesquisar utilizadores" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome, email ou telefone" className="h-10 w-full rounded-md border border-admin-border bg-admin-panel pl-10 pr-3 text-sm" /></label>
      <Button type="submit" disabled={busy} variant="outline">{busy ? <Loader2 className="animate-spin"/> : <Search/>}Pesquisar</Button>
    </form>
    <p className="text-sm text-admin-muted" aria-live="polite">{results
      ? <>{nf(results.matched)} {results.matched === 1 ? "resultado" : "resultados"} de {nf(results.total)} para “{results.term}”{results.matched > members.length ? ` · a mostrar os primeiros ${members.length}` : ""} · <button type="button" className="underline" onClick={()=>{ setResults(null); setSearch(""); }}>Limpar</button></>
      : <>{nf(current.total)} {current.total === 1 ? "utilizador" : "utilizadores"}{current.total > members.length ? ` · a mostrar os ${members.length} mais recentes; usa a pesquisa para encontrar os outros` : ""}</>}</p>
    <div className="overflow-x-auto rounded-lg border border-admin-border">
      <table className="w-full text-left text-sm"><thead className="bg-admin-panel text-admin-muted"><tr><th className="p-4">Utilizador</th><th className="p-4">Telefone</th><th className="p-4">Acesso ao clube</th>{showCredits && <th className="p-4">Créditos Studio</th>}<th className="p-4">Ações</th></tr></thead>
      <tbody>{members.map(member=><tr key={member.id} className="border-t border-admin-border">
        <td className="p-4"><p className="font-medium">{member.display_name || "Membro MM"}</p><p className="mt-1 text-xs text-admin-muted">{member.email || "—"}</p></td>
        <td className="p-4"><PhoneCell phone={member.phone} /></td>
        <td className="p-4"><p className={member.hasAccess ? "text-primary" : "text-admin-muted"}>{member.hasAccess ? "Ativo" : "Sem acesso"}</p>{member.hasAccess && <p className="mt-1 text-xs text-admin-muted">{member.expiresAt ? `Até ${date(member.expiresAt)}` : "Sem data de fim"}</p>}</td>
        {showCredits && <td className="p-4"><button type="button" onClick={()=>setCreditsFor(member)} title="Ver e adicionar créditos" className="inline-flex items-center gap-1.5 rounded-md border border-admin-border px-2.5 py-1.5 tabular-nums hover:bg-admin-panel"><Coins className="h-4 w-4 text-primary"/>{(credits.data?.balances[member.id] ?? 0).toLocaleString("pt-PT")}</button></td>}
        <td className="p-4"><div className="flex items-center gap-2">{manage && <Button variant="outline" onClick={()=>{setSelected(member);setReason("");}}><KeyRound/>Dar acesso</Button>}<ChangeEmailButton target={{ userId: member.id, buyer: member.display_name, email: member.email }} onChanged={refreshAfterEmail} /><ResendAccessButton sale={{ userId: member.id, buyer: member.display_name, email: member.email }} showLabel />{full && <><Button variant="ghost" size="icon" title="Corrigir nome ou email" aria-label={`Corrigir ${member.display_name || member.id}`} onClick={()=>setAccountDialog({mode:"edit",member})}><Pencil /></Button><Button variant="ghost" size="icon" className="text-destructive" title="Eliminar utilizador" aria-label={`Eliminar ${member.display_name || member.id}`} onClick={()=>setAccountDialog({mode:"delete",member})}><Trash2 /></Button></>}</div></td>
      </tr>)}{!members.length && <tr><td colSpan={showCredits ? 5 : 4} className="p-8 text-center text-admin-muted">Nenhum utilizador encontrado.</td></tr>}</tbody></table>
    </div>
    {creditsFor && <StudioCreditsDialog member={creditsFor} onClose={()=>setCreditsFor(null)} onSaved={()=>qc.invalidateQueries({queryKey:["super-admin-credits"]})} />}
    {accountDialog && <MemberAccountDialog state={accountDialog} onClose={()=>setAccountDialog(null)} onSaved={refreshMembers} />}
    {selected && <Dialog open onOpenChange={open => { if (!open && !busy) setSelected(null); }}><DialogContent className="admin-shell commercial-shell max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg border-admin-border bg-admin-bg text-foreground">
      <DialogTitle className="pr-6 text-xl font-semibold">Dar acesso ao MM Club</DialogTitle>
      <DialogDescription className="mt-2 break-words text-sm text-admin-muted">{selected.display_name} · {selected.email}</DialogDescription>
      <form onSubmit={grant} className="mt-6 space-y-5">
        <AccessDurationPicker value={months} onChange={setMonths} disabled={busy} />
        <label className="block text-sm">Motivo<textarea required minLength={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} className="mt-2 min-h-24 w-full rounded-md border border-admin-border bg-admin-panel p-3" /></label>
        <p className="text-xs text-admin-muted">{months === "lifetime" ? "Acesso vitalício, sem data de fim." : `Acesso durante ${months === 1 ? "1 mês" : `${months} meses`} a partir de agora, com bloqueio automático no fim.`} Não cria cobranças nem altera a subscrição existente.</p>
        <Button type="submit" disabled={busy} className="w-full">{busy ? <Loader2 className="animate-spin"/>:<KeyRound/>}Confirmar acesso</Button>
      </form>
    </DialogContent></Dialog>}
  </div>;
}