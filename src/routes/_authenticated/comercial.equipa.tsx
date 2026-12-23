import { createFileRoute, redirect } from "@tanstack/react-router";
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import { teamPasswordProblem, TEAM_PASSWORD_MIN } from "@/lib/commercial/team-password-rules";
import { FEATURED_TEAM } from "@/components/commercial/team-profile";
import { TeamSkeleton } from "@/components/ui/page-skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { listCommissions, saveCommission, saveEurBrlRate } from "@/lib/commercial/commission.functions";
import { describeRule, parsePercent, type CommissionRule } from "@/lib/commercial/commission-rules";
import { teamRoleLabel } from "@/lib/commercial/team-roles";
import { listCommercialTeam, addCommercialTeamMember, updateCommercialTeamMember, removeCommercialTeamMember, setTeamMemberPassword, sendTeamAccess, syncTeamAccess, type TeamRole } from "@/lib/commercial/team.functions";

const teamOptions = queryOptions({ queryKey: ["commercial-team"], queryFn: () => listCommercialTeam() });
type Member = Awaited<ReturnType<typeof listCommercialTeam>>[number];

export const Route = createFileRoute("/_authenticated/comercial/equipa")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  loader: ({ context }) => { void context.queryClient.prefetchQuery(teamOptions); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Conhece a equipa SDR e Closer do MM Club." }, { property: "og:title", content: "Comercial MM Club" }, { property: "og:description", content: "As pessoas da equipa comercial MM Club." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  // Mostra o esqueleto logo e carrega os dados por trás, em vez de prender a página anterior.
  component: () => <Suspense fallback={<TeamSkeleton />}><CommercialTeam /></Suspense>,
  pendingComponent: TeamSkeleton,
});

const fallbackPhoto = (name: string | null) => FEATURED_TEAM.find(p => name?.toLocaleLowerCase().includes(p.match))?.photo ?? null;
const roleLabel = teamRoleLabel;

function fileToBase64(file: File) {
  return new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] ?? ""); fr.onerror = rej; fr.readAsDataURL(file); });
}

function CommercialTeam() {
  // Ver a equipa: acesso total. Mexer na equipa (cargos, comissões, câmbio): só o fundador.
  const { isFounder: isAdmin } = Route.useRouteContext() as { isFounder?: boolean };
  const { data } = useSuspenseQuery(teamOptions);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [commissionFor, setCommissionFor] = useState<Member | null>(null);
  const [passwordFor, setPasswordFor] = useState<Member | null>(null);
  const commissions = useQuery({ queryKey: ["commercial-commissions"], queryFn: () => listCommissions(), enabled: Boolean(isAdmin) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["commercial-team"] });
  // Quem já estava na equipa recebe o acesso de aluno ao MM Club (uma vez, sem mexer no que já existe).
  useEffect(() => { if (isAdmin) syncTeamAccess().catch(() => null); }, [isAdmin]);

  async function remove(m: Member) {
    if (!confirm(`Remover ${m.name ?? m.email} do sistema? Deixa de conseguir entrar na equipa e no MM Club.`)) return;
    try { await removeCommercialTeamMember({ data: { userId: m.id } }); toast.success("Colaborador removido e bloqueado."); refresh(); } catch (e) { toast.error((e as Error).message); }
  }

  return <div className="commercial-enter">
    <div className="mb-10 flex items-center justify-between border-b border-border pb-4 text-xs text-muted-foreground"><span>Comercial / Equipa</span><span>MM Club</span></div>
    <div className="commercial-team-layout">
      <header className="commercial-team-intro"><p className="mb-5 text-xs font-medium text-commercial-accent">EQUIPA COMERCIAL</p><h1 className="commercial-page-heading">A nossa equipa</h1><p className="mt-5 max-w-xs text-sm leading-7 text-muted-foreground">Sócios, gestor comercial, SDR, closers e atendentes do MM Club.</p><div className="mt-8 h-px w-12 bg-commercial-accent" />
        {isAdmin && <div className="mt-8 flex flex-wrap gap-2"><Button onClick={() => setAdding(true)}><Plus /> Adicionar colaborador</Button><SendAccessButton /></div>}
        {isAdmin && commissions.data && <RateEditor rate={commissions.data.eurBrlRate} onDone={() => qc.invalidateQueries({ queryKey: ["commercial-commissions"] })} />}
      </header>
      <div className="commercial-stagger grid gap-6 sm:grid-cols-2">{data.map(m => { const photo = m.photo ?? fallbackPhoto(m.name); return <article key={m.id} className="commercial-person overflow-hidden rounded-lg border border-border bg-card">
        <div className="commercial-person-photo flex items-center justify-center overflow-hidden bg-muted">{photo ? <img src={photo} alt={m.name || "Membro da equipa"} className="h-full w-full object-cover" /> : <span className="text-6xl font-semibold text-muted-foreground">{(m.name || "M").slice(0, 1)}</span>}</div>
        <div className="flex items-center justify-between gap-3 p-6"><div><p className="mb-2 text-xs font-medium text-commercial-accent">{roleLabel(m.roles)}</p><h2 className="text-lg font-semibold">{m.name || "Membro MM"}</h2>{isAdmin && <p className="text-xs text-muted-foreground">{m.email}</p>}{isAdmin && <button type="button" onClick={() => setCommissionFor(m)} className="mt-2 flex items-center gap-1 text-left text-xs text-commercial-accent hover:underline"><Wallet className="h-3.5 w-3.5" />{commissions.data ? describeRule(commissions.data.rules[m.id] ?? null) : "Comissão…"}</button>}</div>
          {isAdmin && <div className="flex gap-1"><Button size="icon" variant="ghost" aria-label="Definir palavra-passe" title="Definir palavra-passe" onClick={() => setPasswordFor(m)}><KeyRound /></Button><Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEditing(m)}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Remover" onClick={() => remove(m)}><Trash2 /></Button></div>}
        </div></article>; })}</div>
    </div>
    {isAdmin && <AddDialog open={adding} onClose={() => setAdding(false)} onDone={refresh} />}
    {isAdmin && commissionFor && commissions.data && <CommissionDialog member={commissionFor} rule={commissions.data.rules[commissionFor.id] ?? null} onClose={() => setCommissionFor(null)} onDone={() => qc.invalidateQueries({ queryKey: ["commercial-commissions"] })} />}
    {isAdmin && passwordFor && <PasswordDialog member={passwordFor} onClose={() => setPasswordFor(null)} />}
    {isAdmin && editing && <EditDialog member={editing} onClose={() => setEditing(null)} onDone={refresh} />}
  </div>;
}

/** SDR e Closer excluem-se; Gestor comercial e Atendente juntam-se a qualquer um. */
function RolePicker({ value, onChange }: { value: TeamRole[]; onChange: (v: TeamRole[]) => void }) {
  const opts: { id: TeamRole; label: string; hint: string }[] = [
    { id: "socio", label: "Sócio", hint: "Acesso total ao Comercial: todas as páginas e todos os números." },
    { id: "gestor", label: "Gestor comercial", hint: "Gere a equipa comercial, com acesso total ao Comercial." },
    { id: "sdr", label: "SDR", hint: "Comercial: marca as calls dos leads." },
    { id: "closer", label: "Closer", hint: "Comercial: fecha as vendas." },
    { id: "atendente", label: "Atendente (suporte)", hint: "Portal de atendimento e app MM Atendimento." },
    { id: "webinar", label: "Webinar", hint: "CRM do Webinar por inteiro (mmclub.pt/webinar). Não muda o que vê no Comercial." },
  ];
  function toggle(id: TeamRole) {
    if (value.includes(id)) return onChange(value.filter(r => r !== id));
    const other = id === "sdr" ? "closer" : id === "closer" ? "sdr" : id === "gestor" ? "socio" : id === "socio" ? "gestor" : null;
    onChange([...value.filter(r => r !== other), id]);
  }
  return <div className="space-y-2">{opts.map(o => <label key={o.id} className="flex cursor-pointer items-start gap-3 rounded-md border border-input px-3 py-2 text-sm">
    <input type="checkbox" className="mt-1 shrink-0" checked={value.includes(o.id)} onChange={() => toggle(o.id)} />
    <span><span className="font-medium">{o.label}</span><span className="block text-xs text-muted-foreground">{o.hint}</span></span>
  </label>)}<p className="text-xs text-muted-foreground">Podes escolher mais de um. SDR e Closer não vão juntos, nem Sócio e Gestor comercial. O Webinar junta-se sempre a outro cargo.</p></div>;
}

function AddDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState(""); const [name, setName] = useState(""); const [roles, setRoles] = useState<TeamRole[]>(["sdr"]); const [password, setPassword] = useState(""); const [busy, setBusy] = useState(false);
  const passwordIssue = password ? teamPasswordProblem(password) : null;
  async function save() {
    if (passwordIssue) return toast.error(passwordIssue);
    setBusy(true);
    try {
      const r = await addCommercialTeamMember({ data: { email, roles, name: name.trim() || undefined, ...(password ? { password } : {}) } });
      toast.success(r.created && r.passwordSet ? "Conta criada com a palavra-passe que escreveste. A pessoa já pode entrar." : r.invited ? "Conta criada. Enviámos um email para a pessoa escolher a palavra-passe." : r.passwordSet ? "Colaborador adicionado e palavra-passe alterada." : "Colaborador adicionado.");
      onDone(); onClose(); setEmail(""); setName(""); setPassword("");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={o => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>Adicionar colaborador</DialogTitle></DialogHeader>
    <div className="space-y-4"><div className="space-y-2"><Label>Email</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} /></div><div className="space-y-2"><Label>Nome (se ainda não tiver conta)</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Jade Almeida" /></div><div className="space-y-2"><Label>Cargos</Label><RolePicker value={roles} onChange={setRoles} /></div>
      <div className="space-y-2"><Label htmlFor="add-password">Palavra-passe (opcional)</Label><PasswordInput id="add-password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder={`Mínimo ${TEAM_PASSWORD_MIN} caracteres`} className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm" />{passwordIssue && <p className="text-xs text-destructive">{passwordIssue}</p>}</div>
      <p className="text-xs text-muted-foreground">Se escreveres a palavra-passe, a conta fica pronta a usar com ela (e, se o email já tiver conta, a palavra-passe dessa conta muda). Diz-lha tu, em privado. Sem palavra-passe, a pessoa recebe um email para escolher a sua.</p></div>
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button disabled={busy || !email || !roles.length || Boolean(passwordIssue)} onClick={save}>{busy ? "A guardar…" : "Adicionar"}</Button></DialogFooter></DialogContent></Dialog>;
}

function EditDialog({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(member.name ?? ""); const [roles, setRoles] = useState<TeamRole[]>(member.roles); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  async function save() {
    if (file && file.size > 3_000_000) return toast.error("Foto demasiado grande (máx. 3 MB).");
    setBusy(true);
    try {
      const photo = file ? { base64: await fileToBase64(file), type: file.type as "image/jpeg" | "image/png" | "image/webp" } : undefined;
      await updateCommercialTeamMember({ data: { userId: member.id, name, roles, ...(photo ? { photo } : {}) } });
      toast.success("Alterações guardadas."); onDone(); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={o => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>Editar colaborador</DialogTitle></DialogHeader>
    <div className="space-y-4"><div className="space-y-2"><Label>Nome</Label><Input value={name} onChange={e => setName(e.target.value)} /></div><div className="space-y-2"><Label>Cargos</Label><RolePicker value={roles} onChange={setRoles} /></div><div className="space-y-2"><Label>Foto (JPG, PNG ou WEBP, até 3 MB)</Label><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div></div>
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button disabled={busy || name.trim().length < 2 || !roles.length} onClick={save}>{busy ? "A guardar…" : "Guardar"}</Button></DialogFooter></DialogContent></Dialog>;
}


/** Envia a toda a equipa o email para escolher a palavra-passe e entrar no Comercial. */
function SendAccessButton() {
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!window.confirm("Enviar agora a toda a equipa o email de acesso ao Comercial? Cada pessoa recebe uma ligação para escolher a palavra-passe e entrar.")) return;
    setBusy(true);
    try {
      const r = await sendTeamAccess();
      if (r.sent.length) toast.success(`Email de acesso enviado a ${r.sent.join(", ")}.`, { duration: 15000 });
      if (r.failed.length) toast.error(`Não foi possível enviar a ${r.failed.join(", ")}. Tenta de novo daqui a uns minutos.`, { duration: 15000 });
      if (!r.sent.length && !r.failed.length) toast.info("Não há mais ninguém na equipa.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <Button variant="outline" disabled={busy} onClick={send}>{busy ? "A enviar…" : "Enviar acesso à equipa"}</Button>;
}

function RateEditor({ rate, onDone }: { rate: number; onDone: () => void }) {
  const [value, setValue] = useState(String(rate).replace(".", ","));
  const [busy, setBusy] = useState(false);
  async function save() {
    const n = Number(value.trim().replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return toast.error("Indica um câmbio válido, ex.: 6,20");
    setBusy(true);
    try { await saveEurBrlRate({ data: { rate: n } }); toast.success("Câmbio guardado. Comissões deste mês recalculadas."); onDone(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="mt-8 max-w-xs space-y-2"><Label>Câmbio 1 € = R$</Label><div className="flex gap-2"><Input inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} /><Button variant="outline" disabled={busy} onClick={save}>Guardar</Button></div><p className="text-xs text-muted-foreground">Usado nas comissões em % pagas em reais.</p></div>;
}

function CommissionDialog({ member, rule, onClose, onDone }: { member: Member; rule: CommissionRule | null; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<"percent" | "fixed">(rule?.kind ?? "percent");
  const [value, setValue] = useState(rule ? (rule.kind === "percent" ? String((rule.percentBp ?? 0) / 100) : String((rule.fixedCents ?? 0) / 100)).replace(".", ",") : "");
  const [currency, setCurrency] = useState<"EUR" | "BRL">(rule?.currency ?? "EUR");
  const [busy, setBusy] = useState(false);
  async function save() {
    let percentBp: number | null = null, fixedCents: number | null = null;
    if (kind === "percent") { percentBp = parsePercent(value); if (percentBp === null) return toast.error("Indica uma percentagem entre 0 e 100."); }
    else { const n = Number(value.trim().replace(",", ".")); if (!Number.isFinite(n) || n < 0) return toast.error("Indica um valor válido."); fixedCents = Math.round(n * 100); }
    setBusy(true);
    try {
      const r = await saveCommission({ data: { userId: member.id, kind, percentBp, fixedCents, currency } });
      toast.success(r.recomputed ? `Comissão guardada. ${r.recomputed} venda(s) deste mês recalculada(s).` : "Comissão guardada.");
      onDone(); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const select = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
  return <Dialog open onOpenChange={o => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>Comissão de {member.name ?? member.email}</DialogTitle></DialogHeader>
    <div className="space-y-4">
      <div className="space-y-2"><Label>Tipo</Label><select className={select} value={kind} onChange={e => setKind(e.target.value as "percent" | "fixed")}><option value="percent">Percentagem da venda</option><option value="fixed">Valor fixo por venda</option></select></div>
      <div className="space-y-2"><Label>{kind === "percent" ? "Percentagem (%)" : "Valor por venda"}</Label><Input inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder={kind === "percent" ? "10" : "150,00"} /></div>
      <div className="space-y-2"><Label>Moeda em que recebe</Label><select className={select} value={currency} onChange={e => setCurrency(e.target.value as "EUR" | "BRL")}><option value="EUR">Euro (€)</option><option value="BRL">Real (R$)</option></select></div>
      <p className="text-xs text-muted-foreground">{member.roles.includes("sdr") ? "SDR: recebe nas vendas dos leads em que marcou a call." : "Closer: recebe nas vendas que fechou."} As vendas deste mês são recalculadas; as dos meses anteriores ficam como estavam.</p>
    </div>
    <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button disabled={busy || !value.trim()} onClick={save}>{busy ? "A guardar…" : "Guardar"}</Button></DialogFooter></DialogContent></Dialog>;
}

/** Só o fundador. A palavra-passe vai direta para o Supabase; não fica guardada nem aparece em lado nenhum. */
function PasswordDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const [password, setPassword] = useState(""); const [busy, setBusy] = useState(false);
  const issue = password ? teamPasswordProblem(password) : null;
  async function save() {
    if (issue) return toast.error(issue);
    setBusy(true);
    try {
      await setTeamMemberPassword({ data: { userId: member.id, password } });
      setPassword("");
      toast.success(`Palavra-passe de ${member.name ?? member.email} alterada e testada. Já pode entrar com ${member.email ?? "o email da conta"}.`);
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={o => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>Definir palavra-passe</DialogTitle></DialogHeader>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(); }}>
      <p className="text-sm text-muted-foreground">Nova palavra-passe de <span className="font-medium text-foreground">{member.name ?? "Membro"}</span>{member.email ? <> ({member.email})</> : null}. A antiga deixa de funcionar.</p>
      <div className="space-y-2"><Label htmlFor="team-password">Nova palavra-passe</Label><PasswordInput id="team-password" autoFocus autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder={`Mínimo ${TEAM_PASSWORD_MIN} caracteres`} className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm" />{issue && <p className="text-xs text-destructive">{issue}</p>}</div>
      <p className="text-xs text-muted-foreground">Diz a palavra-passe à pessoa em privado. Não a guardamos nem a mostramos depois.</p>
      <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" disabled={busy || !password || Boolean(issue)}>{busy ? "A guardar…" : "Guardar palavra-passe"}</Button></DialogFooter>
    </form></DialogContent></Dialog>;
}
