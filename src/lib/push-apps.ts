/**
 * As três apps instaláveis do MM Club. Cada uma tem o seu service worker (âmbito próprio),
 * o seu registo de notificações e só recebe os seus avisos:
 * - member: a app dos membros (MM Club), âmbito "/"
 * - comercial: MM Comercial (vendas e leads), âmbito "/comercial"
 * - atendimento: MM Atendimento (conversas de suporte), âmbito "/atendimento"
 * Os âmbitos são prefixos: "/comercial" cobre /comercial/... e /comercial-login.
 */
export const PUSH_APPS = ["member", "comercial", "atendimento"] as const;
export type PushApp = (typeof PUSH_APPS)[number];

export const PUSH_APP_SCOPE: Record<PushApp, string> = {
  member: "/",
  comercial: "/comercial",
  atendimento: "/atendimento",
};

/** A app a que pertence uma página (pelo caminho). */
export function pushAppForPath(pathname: string | undefined | null): PushApp {
  const p = pathname ?? "";
  if (p.startsWith(PUSH_APP_SCOPE.comercial)) return "comercial";
  if (p.startsWith(PUSH_APP_SCOPE.atendimento)) return "atendimento";
  return "member";
}
