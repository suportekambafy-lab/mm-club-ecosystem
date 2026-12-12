/**
 * Pesquisa nas listas de Vendas (pedido do victor, 12/12/2026): por nome, email ou telefone.
 * O telefone compara só os algarismos, por isso "+351 912 345 678", "912345678" e "912 345" encontram a mesma venda.
 */
export type SearchableSale = { buyer?: string | null; email?: string | null; phone?: string | null };

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();

export function matchesSaleSearch(sale: SearchableSale, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  if (fold(`${sale.buyer ?? ""} ${sale.email ?? ""}`).includes(q)) return true;
  const digits = q.replace(/\D/g, "");
  // Só procura no telefone quando o texto é um número (com espaços, +, - ou parênteses) com pelo menos 3 algarismos.
  if (digits.length < 3 || /[^\d\s+().-]/.test(q)) return false;
  return (sale.phone ?? "").replace(/\D/g, "").includes(digits);
}
