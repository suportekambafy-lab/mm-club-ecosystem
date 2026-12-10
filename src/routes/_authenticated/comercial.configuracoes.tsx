import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowUpRight, BriefcaseBusiness, Flag, Link2, Radio, ShoppingCart, Store, UserPlus, Users } from "lucide-react";
import { COMMERCIAL_SALES_RULE } from "@/components/commercial/commercial-sales-dialog";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/configuracoes")({
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Configurações — Comercial MM Club" }, { name: "description", content: "Produtos, equipa, metas e ferramentas do Comercial." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Settings,
  pendingComponent: PageSkeleton,
});

const SECTIONS = [
  { title: "Operação", items: [
    { to: "/comercial/mmpay", label: "Produtos e links de pagamento", text: "Cria, edita e desativa os links MMpay que a equipa envia.", icon: Link2 },
    { to: "/comercial/metas", label: "Metas do mês", text: "Meta de faturamento, calls por SDR e fechos por closer.", icon: Flag },
    { to: "/comercial/recuperacao", label: "Recuperar checkouts", text: "Quem começou a pagar e não acabou, para ligar.", icon: ShoppingCart },
  ] },
  { title: "Equipa e acessos", items: [
    { to: "/comercial/equipa", label: "Equipa, funções e comissões", text: "Quem é SDR ou closer, as comissões e o câmbio EUR/BRL.", icon: BriefcaseBusiness },
    { to: "/comercial/utilizadores", label: "Contas e acessos dos alunos", text: "Criar contas, dar ou tirar acesso ao clube.", icon: Users },
    { to: "/comercial/candidaturas", label: "Candidaturas à equipa", text: "Quem se candidatou para trabalhar no Comercial.", icon: UserPlus },
  ] },
  { title: "Outras ferramentas", items: [
    { to: "/comercial/servicos", label: "Pedidos de serviços", text: "Pedidos de serviços individuais feitos pelos membros.", icon: Store },
    { to: "/comercial/ao-vivo", label: "Live View", text: "Vendas e checkouts em tempo real, de toda a empresa.", icon: Radio },
  ] },
] as const;

function Settings() {
  return <div className="commercial-enter space-y-6">
    <section><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Configurações</h1><p className="mt-1 text-sm text-muted-foreground">Produtos, equipa, metas e as restantes ferramentas do Comercial.</p></section>
    {SECTIONS.map(s => <section key={s.title} aria-label={s.title}>
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{s.title}</h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {s.items.map(({ to, label, text, icon: Icon }) => <Link key={to} to={to} className="group flex items-start gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/50">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2 text-sm font-semibold">{label}<ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" /></span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{text}</span></span>
        </Link>)}
      </div>
    </section>)}
    <section aria-label="Regra das vendas" className="rounded-2xl border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">Como se contam as vendas</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">{COMMERCIAL_SALES_RULE}</p>
    </section>
  </div>;
}
