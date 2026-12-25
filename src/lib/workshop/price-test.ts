/**
 * Teste de preços do workshop (victor, 25/12/2026): um preço por sessão, a rodar todos os dias, para ver
 * qual dá mais euros por inscrito. Nestas datas toda a gente recebe o link de pagamento do dia, com ou sem
 * resposta ao orçamento: ganha aos links por orçamento (workshop_segment_links). As outras datas ficam como estavam.
 */
export const PRICE_TEST_CHECKOUTS = {
  149: "https://mmclub.pt/pagar/wk149mm7",
  197: "https://mmclub.pt/pagar/wk197mm7",
  297: "https://mmclub.pt/pagar/4q9e2a65",
  497: "https://mmclub.pt/pagar/8hdsbqe6",
} as const;

export type TestPrice = keyof typeof PRICE_TEST_CHECKOUTS;

/**
 * Sala de cada preço (links do victor, 25/12/2026), usada se não houver outra guardada em
 * /webinar/workshop ("Sala de cada preço"). A de 497 € é a sala normal.
 */
export const PRICE_TEST_ROOMS: Record<TestPrice, string> = {
  149: "https://www.globalstream.live/w/workshop-marca-milionaria-1fa28",
  197: "https://www.globalstream.live/w/novo-webinar-vimc1",
  297: "https://www.globalstream.live/w/novo-webinar-75q5d",
  497: "https://www.globalstream.live/w/novo-webinar-7d3as",
};

export const TEST_PRICES: TestPrice[] = [149, 197, 297, 497];

/** 31/12 e 1/1 não contam para o teste: ficam no preço normal (297 €), igual para todos. */
export const PRICE_TEST_DAYS: Record<string, TestPrice> = {
  "2026-12-25": 149,
  "2026-12-26": 197,
  "2026-12-27": 297,
  "2026-12-28": 497,
  "2026-12-29": 149,
  "2026-12-30": 197,
  "2026-12-31": 297,
  "2027-01-01": 297,
  "2027-01-02": 297,
  "2027-01-03": 497,
  "2027-01-04": 149,
  "2027-01-05": 197,
  "2027-01-06": 297,
  "2027-01-07": 497,
};

export function testPriceFor(sessionDate: string): TestPrice | null {
  return PRICE_TEST_DAYS[sessionDate] ?? null;
}

/** Link de pagamento dessa sessão durante o teste; null = regra normal. */
export function testCheckoutFor(sessionDate: string): string | null {
  const price = testPriceFor(sessionDate);
  return price ? PRICE_TEST_CHECKOUTS[price] : null;
}
