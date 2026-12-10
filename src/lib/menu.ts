import { Link2, ShoppingCart, BookOpen, CalendarDays, ChartColumn, CreditCard, GraduationCap, Landmark, LayoutGrid, Receipt, Repeat, SlidersHorizontal, Trophy, Users, UsersRound, type LucideIcon } from "lucide-react";
import type { Papel } from "./db";

/** externo: ecrã que continua na plataforma MM Club (fora deste CRM). */
export type ItemMenu = { href: string; nome: string; icone: LucideIcon; papeis?: Papel[]; externo?: boolean };

export const MENU: { grupo: string; itens: ItemMenu[] }[] = [
  {
    grupo: "Operação",
    itens: [
      { href: "/", nome: "Início", icone: LayoutGrid },
      { href: "/dashboard", nome: "Visão geral", icone: ChartColumn },
      { href: "/leads", nome: "Leads", icone: Users },
      { href: "/agenda", nome: "Agenda", icone: CalendarDays },
      { href: "/vendas", nome: "Vendas", icone: Receipt },
      { href: "/pagamentos", nome: "Pagamentos", icone: CreditCard },
      { href: "/alunos", nome: "Alunos", icone: GraduationCap },
      { href: "/recorrentes", nome: "Recorrentes", icone: Repeat },
    ],
  },
  {
    grupo: "Receita",
    itens: [
      { href: "/comercial/mmpay", nome: "MMpay", icone: Link2, externo: true },
      { href: "/comercial/recuperacao", nome: "Recuperar checkouts", icone: ShoppingCart, externo: true },
    ],
  },
  {
    grupo: "Equipa",
    itens: [
      { href: "/equipa", nome: "Equipa", icone: UsersRound },
      { href: "/metas", nome: "Metas e recordes", icone: Trophy },
      { href: "/materiais", nome: "Materiais", icone: BookOpen },
    ],
  },
  {
    grupo: "Fundadores",
    itens: [
      { href: "/financeiro", nome: "Financeiro", icone: Landmark, papeis: ["fundador"] },
      { href: "/configuracoes", nome: "Configurações", icone: SlidersHorizontal, papeis: ["fundador", "gestor"] },
    ],
  },
];
