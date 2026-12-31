import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { ComingSoon } from "../components/mm/coming-soon";
import { NewYearGate } from "../components/seasonal/new-year-gate";
import { Toaster } from "../components/ui/sonner";
import { installZoomLock } from "../lib/zoom-lock";
import { META_ALL_PIXEL_IDS, META_PIXEL_SCRIPT, trackMetaPageView } from "../lib/meta/pixel";
import { pushAppForPath, type PushApp } from "../lib/push-apps";

// Chat de ajuda nas páginas públicas (carregado só depois da página abrir).
const PublicSupportWidget = lazy(() =>
  import("../components/mm/support-widget").then((m) => ({
    default: () => <m.SupportWidget variant="public" />,
  })),
);

/** Páginas públicas com o botão "Olá, como posso ajudar?" (a área dos alunos tem o seu). */
function showPublicSupport(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  return (
    p === "/" ||
    p === "/programas" ||
    p.startsWith("/programas/") ||
    p === "/termos" ||
    p === "/privacidade" ||
    p === "/reembolsos"
  );
}

// Lançamento público concluído — sem hosts em modo "em breve".
const COMING_SOON_HOSTS = new Set<string>([]);

function NotFoundComponent() {
  // Rede de segurança: se a Viva juntar o domínio ao caminho de retorno
  // (ex.: /https://mmclub.pt/pagar/retorno?s=...), reencaminha para o retorno real.
  if (typeof window !== "undefined" && /\/pagar\/retorno\/?$/i.test(window.location.pathname) && window.location.pathname.toLowerCase() !== "/pagar/retorno") {
    window.location.replace(`/pagar/retorno${window.location.search}`);
    return null;
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <p className="font-display text-primary text-sm tracking-[0.3em] uppercase">MM Club</p>
        <h1 className="mt-6 font-display text-7xl text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-medium text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Este caminho não faz parte do clube.
        </p>
        <div className="mt-8">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-gold-soft"
          >
            Voltar ao Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <p className="font-display text-primary text-sm tracking-[0.3em] uppercase">MM Club</p>
        <h1 className="mt-6 font-display text-2xl text-foreground">
          Algo correu mal
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Estamos a investigar. Tenta novamente ou volta ao início.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-gold-soft"
          >
            Tentar novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-border bg-transparent px-6 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-2"
          >
            Ir para o início
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * Staff pages install as their own apps: "MM Comercial" (/comercial) and "MM Atendimento"
 * (/atendimento), each with its own manifest, service worker scope and notifications.
 */
const APP_HEAD: Record<PushApp, { title: string; manifest: string; icon: string }> = {
  member: { title: "MM Club", manifest: "/manifest.webmanifest", icon: "/icon-192.png" },
  comercial: { title: "MM Comercial", manifest: "/comercial.webmanifest", icon: "/icon-192.png" },
  atendimento: { title: "MM Atendimento", manifest: "/atendimento.webmanifest", icon: "/icon-atendimento-192.png" },
};

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: (ctx) => {
    const leaf = (ctx.matches ?? [])[(ctx.matches ?? []).length - 1];
    const app = APP_HEAD[pushAppForPath(leaf?.pathname)];
    const appTitle = app.title;
    return {
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
      },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: appTitle },
      { name: "application-name", content: appTitle },
      { name: "google", content: "notranslate" },
      { title: "MM Club — Ecossistema privado da Marca Milionária" },
      {
        name: "description",
        content:
          "O clube privado da Marca Milionária. Academia, MM Inteligence, comunidade, lives e ferramentas para empreendedores portugueses. Premium por design.",
      },
      { name: "author", content: "Marca Milionária" },
      { name: "theme-color", content: "#0d0c0a" },
      { property: "og:title", content: "MM Club — Ecossistema privado da Marca Milionária" },
      {
        property: "og:description",
        content:
          "O clube privado da Marca Milionária. Academia, MM Inteligence, comunidade, lives e ferramentas para empreendedores portugueses. Premium por design.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "MM Club — Ecossistema privado da Marca Milionária" },
      { name: "twitter:description", content: "O clube privado da Marca Milionária. Academia, MM Inteligence, comunidade, lives e ferramentas para empreendedores portugueses. Premium por design." },
      { property: "og:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/bf418ae8-168a-4717-89ff-021ffc2e0334" },
      { name: "twitter:image", content: "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/bf418ae8-168a-4717-89ff-021ffc2e0334" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "apple-touch-icon", href: app.icon },
      { rel: "manifest", href: app.manifest },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Syne:wght@500;600;700;800&family=Inter:wght@400;450;500;600;700&display=swap",
      },
    ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

const THEME_INIT_SCRIPT = `
try {
  var s = localStorage.getItem('mm.theme');
  var h = new Date().getHours();
  var t = s === 'light' || s === 'dark' ? s : (h >= 7 && h < 20 ? 'light' : 'dark');
  document.documentElement.classList.add(t);
  document.documentElement.style.colorScheme = t;
} catch(e) {}
`;

const PWA_RUNTIME_SCRIPT = `
try {
  // Comercial / Atendimento: keep Android's install prompt for their "Instalar app" button.
  window.addEventListener('beforeinstallprompt', function (e) {
    if (location.pathname.indexOf('/comercial') !== 0 && location.pathname.indexOf('/atendimento') !== 0) return;
    e.preventDefault();
    window.__mmInstallPrompt = e;
    window.dispatchEvent(new Event('mm-install-ready'));
  });
} catch(e) {}
try {
  if ('serviceWorker' in navigator) {
    var h = location.hostname;
    var blocked = window.top !== window.self
      || location.search.indexOf('sw=off') > -1
      /* A página da gravação (/egress) nunca pode recarregar a meio: sem service worker. */
      || location.pathname.indexOf('/egress') === 0
      || h === 'localhost' || h === '127.0.0.1'
      || h.indexOf('id-preview--') === 0 || h.indexOf('preview--') === 0
      || h === 'lovableproject.com' || h.indexOf('.lovableproject.com') > -1
      || h === 'lovableproject-dev.com' || h.indexOf('.lovableproject-dev.com') > -1
      || h === 'beta.lovable.dev' || h.indexOf('.beta.lovable.dev') > -1;
    if (blocked) {
      navigator.serviceWorker.getRegistrations().then(function (rs) {
        rs.forEach(function (r) {
          if (new URL(r.scope).origin === location.origin) r.unregister();
        });
      }).catch(function () {});
    } else {
      var applyWaiting = function (registration) {
        if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      };
      // Each app has its own worker scope, so its push notifications stay separate.
      var p = location.pathname;
      var swScope = p.indexOf('/comercial') === 0 ? '/comercial' : p.indexOf('/atendimento') === 0 ? '/atendimento' : '/';
      var updateWorker = function () {
        navigator.serviceWorker.register('/sw.js', { scope: swScope, updateViaCache: 'none' }).then(function (registration) {
          registration.update && registration.update();
          applyWaiting(registration);
          registration.addEventListener('updatefound', function () {
            var next = registration.installing;
            if (!next) return;
            next.addEventListener('statechange', function () {
              if (next.state === 'installed') applyWaiting(registration);
            });
          });
        }).catch(function () {});
      };
      updateWorker();
      window.addEventListener('pageshow', function () { updateWorker(); });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') updateWorker();
      });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!window.__mmClubControllerChanged) {
          window.__mmClubControllerChanged = true;
          window.location.reload();
        }
      });
    }
  }
} catch(e) {}
`;



function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-PT" translate="no" className="notranslate" suppressHydrationWarning>
      <head suppressHydrationWarning>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: PWA_RUNTIME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: META_PIXEL_SCRIPT }} />
      </head>
      <body translate="no" className="notranslate" suppressHydrationWarning>
        <noscript>
          {META_ALL_PIXEL_IDS.map((id) => (
            <img
              key={id}
              height="1"
              width="1"
              style={{ display: "none" }}
              alt=""
              src={`https://www.facebook.com/tr?id=${id}&ev=PageView&noscript=1`}
            />
          ))}
        </noscript>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  // Compute coming-soon gate only after hydration to avoid SSR/CSR mismatch
  // (React error #418) — server always renders <Outlet />, client swaps in
  // after mount if the host requires it.
  const [showComingSoon, setShowComingSoon] = useState(false);
  useEffect(() => {
    setShowComingSoon(
      COMING_SOON_HOSTS.has(window.location.hostname) &&
        !window.location.search.includes("preview=1"),
    );
  }, []);

  useEffect(() => installZoomLock(), []);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  // Convite MM Partners (?ref=CODIGO) — guardado até o membro criar conta.
  useEffect(() => {
    void import("@/lib/partner-ref").then((m) => m.capturePartnerRef());
  }, []);


  // PageView do Meta em cada navegação (SPA não recarrega a página).
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    trackMetaPageView();
  }, [pathname]);


  return (
    <QueryClientProvider client={queryClient}>
      {showComingSoon ? <ComingSoon /> : <Outlet />}
      {hydrated && !showComingSoon && showPublicSupport(pathname) && (
        <Suspense fallback={null}>
          <PublicSupportWidget />
        </Suspense>
      )}
      {!showComingSoon && <NewYearGate pathname={pathname} />}
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  );
}
