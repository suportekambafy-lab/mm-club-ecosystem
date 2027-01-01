/** Reads an OpenAI error: out of balance, key refused, or null for any other error. */
export function classifyOpenAiOutage(status: number, body: string): "no_balance" | "bad_key" | null {
  const text = body.slice(0, 4000).toLowerCase();
  if (/insufficient_quota|billing_hard_limit|exceeded your current quota|billing_not_active/.test(text)) return "no_balance";
  if (status === 401 || /invalid_api_key|incorrect api key/.test(text)) return "bad_key";
  return null;
}
