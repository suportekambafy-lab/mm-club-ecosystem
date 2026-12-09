import { Suspense, useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { commercialMembers, giveCommercialAccess } from "@/lib/commercial/commercial.functions";
import { commercialMembersOptions } from "@/lib/commercial/members-query";
import { Button } from "@/components/ui/button";
import { KeyRound, Search, Loader2, Pencil, Trash2, UserPlus, Mail } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { MemberAccountDialog, type AccountDialogState } from "@/components/commercial/member-account-dialog";
import { resendAccessEmail } from "@/lib/commercial/members.functions";
import { toast } from "sonner";
import { manualAccessSchema, type AccessDuration } from "@/lib/commercial/rules";
import { AccessDurationPicker } from "@/components/commercial/access-duration-picker";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { superAdminStudioCredits } from "@/lib/super-admin-credits.functions";
import { StudioCreditsDialog } from "@/components/commercial/studio-credits-dialog";
import { Coins } from "lucide-react";

export const Route = createFileRoute("/_authenticated/comercial/utilizadores")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  loader: ({ context }) => { void context.queryClient.prefetchQuery(commercialMembersOptions); },
  pendingComponent: PageSkeleton,
  head: () => ({ meta: [
    { title:"Utilizadores — Comercial MM Club" }, {name:"description",content:"Utilizadores e acessos manuais da equipa comercial MM Club."},
    {property:"og:title",content:"Utilizadores — Comercial MM Club"},{property:"og:description",content:"Utilizadores e acessos da equipa SDR e closer."},
    {property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex,nofollow"},
  ] }), component: () => <Suspense fallback={<PageSkeleton />}><CommercialMembers /></Suspense>,
});
type Member = Awaited<ReturnType<typeof commercialMembers>>[number];
const date = (value: string) => new Date(value).toLocaleDateString("pt-PT");
function CommercialMembers() {
  
  const { data } = useSuspenseQuery(commercialMembersOptions);
  const qc = useQueryClient();
  const find = useServerFn(commercialMembers);
  const give = useServerFn(giveCommercialAccess);
  const resend = useServerFn(resendAccessEmail);
  const [search,setSearch] = useState("");
  const [results,setResults] = useState<Member[] | null>(null);
  const [selected,setSelected] = useState<Member | null>(null);
  const [months,setMonths] = useState<AccessDuration>(1);
  const [reason,setReason] = useState("");
  const [busy,setBusy] = useState(false);
  const [resending,setResending] = useState<string | null>(null);
  const [accountDialog,setAccountDialog] = useState<AccountDialogState | null>(null);
  async function refreshMembers() { setResults(null); setSearch(""); await qc.invalidateQueries({queryKey:["commercial-members"]}); }
  const members = results ?? data;
  const creditsFn = useServerFn(superAdminStudioCredits);
  const memberIds = members.map(m => m.id);
  const credits = useQuery({ queryKey: ["super-admin-credits", memberIds], queryFn: () => creditsFn({ data: { userIds: memberIds } }), staleTime: 30_000 });
  const showCredits = credits.data?.allowed === true;
  const [creditsFor,setCreditsFor] = useState<Member | null>(null);
  async function resendAccess(member: Member) {
    setResending(member.id);
    try {
      const result = await resend({ data: { userId: member.id } });
      toast.success(`Enviámos a ${result.email} um email com uma nova palavra-passe. O membro deve verificar o spam se não aparecer.`);
    } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível reenviar o email."); } finally { setResending(null); }
  }
  async function searchMembers(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { setResults(await find({data:{search}})); } catch { toast.error("Não foi possível pesquisar."); } finally { setBusy(false); }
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
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="font-display text-3xl">Utilizadores</h1><p className="mt-2 text-sm text-admin-muted">Membros da plataforma MM Club</p></div><Button onClick={()=>setAccountDialog({mode:"create"})}><UserPlus />Novo utilizador</Button></div>
    <form onSubmit={searchMembers} className="flex max-w-2xl gap-2">
      <label className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-admin-muted"/><input aria-label="Pesquisar utilizadores" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome ou email" className="h-10 w-full rounded-md border border-admin-border bg-admin-panel pl-10 pr-3 text-sm" /></label>
      <Button type="submit" disabled={busy} variant="outline">{busy ? <Loader2 className="animate-spin"/> : <Search/>}Pesquisar</Button>
    </form>
    <div className="overflow-x-auto rounded-lg border border-admin-border">
      <table className="w-full text-left text-sm"><thead className="bg-admin-panel text-admin-muted"><tr><th className="p-4">Utilizador</th><th className="p-4">Acesso ao clube</th>{showCredits && <th className="p-4">Créditos Studio</th>}<th className="p-4">Ações</th></tr></thead>
      <tbody>{members.map(member=><tr key={member.id} className="border-t border-admin-border">
        <td className="p-4"><p className="font-medium">{member.display_name || "Membro MM"}</p><p className="mt-1 text-xs text-admin-muted">{member.email || "—"}</p></td>
        <td className="p-4"><p className={member.hasAccess ? "text-primary" : "text-admin-muted"}>{member.hasAccess ? "Ativo" : "Sem acesso"}</p>{member.hasAccess && <p className="mt-1 text-xs text-admin-muted">{member.expiresAt ? `Até ${date(member.expiresAt)}` : "Sem data de fim"}</p>}</td>
        {showCredits && <td className="p-4"><button type="button" onClick={()=>setCreditsFor(member)} title="Ver e adicionar créditos" className="inline-flex items-center gap-1.5 rounded-md border border-admin-border px-2.5 py-1.5 tabular-nums hover:bg-admin-panel"><Coins className="h-4 w-4 text-primary"/>{(credits.data?.balances[member.id] ?? 0).toLocaleString("pt-PT")}</button></td>}
        <td className="p-4"><div className="flex items-center gap-2"><Button variant="outline" onClick={()=>{setSelected(member);setReason("");}}><KeyRound/>Dar acesso</Button><Button variant="ghost" title="Enviar acesso (nova palavra-passe por email)" aria-label={`Reenviar acesso a ${member.display_name || member.email || member.id}`} disabled={resending !== null} onClick={()=>resendAccess(member)}>{resending === member.id ? <Loader2 className="animate-spin"/> : <Mail />}</Button><><Button variant="ghost" size="icon" title="Corrigir nome ou email" aria-label={`Corrigir ${member.display_name || member.id}`} onClick={()=>setAccountDialog({mode:"edit",member})}><Pencil /></Button><Button variant="ghost" size="icon" className="text-destructive" title="Eliminar utilizador" aria-label={`Eliminar ${member.display_name || member.id}`} onClick={()=>setAccountDialog({mode:"delete",member})}><Trash2 /></Button></></div></td>
      </tr>)}{!members.length && <tr><td colSpan={showCredits ? 4 : 3} className="p-8 text-center text-admin-muted">Nenhum utilizador encontrado.</td></tr>}</tbody></table>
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