import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, CheckCircle2, Download, Share, Smartphone, SquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useDeviceNotifications } from "@/lib/device-notifications";
import { unregisterWebPushDevice } from "@/lib/push.functions";
import type { PushApp } from "@/lib/push-apps";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Platform = "ios" | "android" | "desktop";

export type StaffAppSetupProps = {
  app: Exclude<PushApp, "member">;
  /** Nome da app no ecrã principal, ex.: "MM Comercial". */
  name: string;
  /** Frase curta: o que os avisos trazem. */
  description: string;
  /** Endereço para abrir no telemóvel, ex.: "mmclub.pt/comercial". */
  address: string;
  sendTest: () => Promise<{ delivered: number }>;
};

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  const iPadOs = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPadOs) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

function notifPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

function isStandalone() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 text-sm">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{n}</span>
      <span className="pt-0.5 text-foreground">{children}</span>
    </li>
  );
}

/**
 * iPhone: dentro de uma app da equipa instalada, um registo antigo do service worker "/"
 * (de antes de cada app ter o seu) pertence só a esta app e receberia avisos dos membros.
 * Tira-o. No Android o registo "/" é partilhado com o Chrome e a app dos membros: não mexer.
 */
async function dropLegacyMemberSubscription(revoke: (endpoint: string) => Promise<unknown>) {
  if (detectPlatform() !== "ios" || !isStandalone() || !("serviceWorker" in navigator)) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    const root = regs.find((r) => new URL(r.scope).pathname === "/");
    const sub = await root?.pushManager?.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => false);
    await revoke(endpoint).catch(() => undefined);
  } catch { /* nada a limpar */ }
}

/** Botão "App" de uma área da equipa: instalar no telemóvel e ligar os avisos dessa app. */
export function StaffAppSetup({ app, name, description, address, sendTest }: StaffAppSetupProps) {
  // v2: cada app passou a ter o seu registo de avisos; mostrar o guia mais uma vez para voltar a ativar.
  const AUTO_OPEN_KEY = `mm.${app}.app-setup.shown.v2`;
  const device = useDeviceNotifications(app);
  const unregisterDevice = useServerFn(unregisterWebPushDevice);
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [installed, setInstalled] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void dropLegacyMemberSubscription((endpoint) => unregisterDevice({ data: { endpoint } }));
  }, [unregisterDevice]);

  useEffect(() => {
    const p = detectPlatform();
    setPlatform(p);
    setInstalled(isStandalone());
    const w = window as unknown as { __mmInstallPrompt?: InstallPrompt };
    const sync = () => setInstallPrompt(w.__mmInstallPrompt ?? null);
    sync();
    window.addEventListener("mm-install-ready", sync);
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    window.addEventListener("appinstalled", onInstalled);
    // No telemóvel, mostra o guia uma vez (ou na primeira abertura da app instalada).
    try {
      const key = `${AUTO_OPEN_KEY}:${isStandalone() ? "app" : "web"}`;
      if (p !== "desktop" && window.localStorage.getItem(key) !== "1") {
        window.localStorage.setItem(key, "1");
        if (!isStandalone() || notifPermission() === "default") window.setTimeout(() => setOpen(true), 1200);
      }
    } catch { /* sem localStorage: fica só o botão */ }
    return () => {
      window.removeEventListener("mm-install-ready", sync);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [AUTO_OPEN_KEY]);

  const pushOn = device.enabled && device.permission === "granted";
  const iosNeedsInstall = platform === "ios" && !installed;
  const needsAttention = platform !== "desktop" && (!installed || !pushOn);

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => ({ outcome: "dismissed" }));
    if (choice.outcome === "accepted") setInstalled(true);
    (window as unknown as { __mmInstallPrompt?: InstallPrompt }).__mmInstallPrompt = undefined;
    setInstallPrompt(null);
  }

  async function enable() {
    setBusy(true);
    try {
      const ok = await device.enable();
      if (ok) {
        const r = await sendTest();
        toast.success(r.delivered > 0 ? "Notificações ativas. Enviámos um teste." : "Notificações ativas.");
      } else if (notifPermission() === "denied") {
        toast.error("As notificações estão bloqueadas nas definições do telemóvel.");
      } else {
        toast.error("Não foi possível ativar. Tenta outra vez.");
      }
    } catch {
      toast.error("Não foi possível ativar as notificações agora.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const r = await sendTest();
      if (r.delivered > 0) toast.success("Teste enviado. Deve chegar em segundos.");
      else toast.error("Este aparelho ainda não está registado. Carrega em Ativar notificações.");
    } catch {
      toast.error("Não foi possível enviar o teste.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="relative"
        title="App e notificações"
        aria-label="App e notificações"
        onClick={() => setOpen(true)}
      >
        <Smartphone />
        {needsAttention && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogTitle>App {name}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>

          <section className="mt-2 space-y-3 rounded-2xl bg-surface-1 p-4 ring-1 ring-border">
            <p className="flex items-center gap-2 text-sm font-semibold"><Download className="h-4 w-4 text-primary" /> 1. Instalar no telemóvel</p>
            {installed ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Já estás na app instalada.</p>
            ) : platform === "ios" ? (
              <ol className="space-y-2">
                <Step n={1}>Abre esta página no <b>Safari</b>.</Step>
                <Step n={2}>Toca em <Share className="inline h-4 w-4 align-[-2px]" /> <b>Partilhar</b> (em baixo).</Step>
                <Step n={3}>Escolhe <SquarePlus className="inline h-4 w-4 align-[-2px]" /> <b>Adicionar ao ecrã principal</b> e depois <b>Adicionar</b>.</Step>
                <Step n={4}>Abre a app <b>{name}</b> pelo ícone e volta a este botão.</Step>
              </ol>
            ) : platform === "android" ? (
              installPrompt ? (
                <Button className="w-full rounded-full" onClick={install}><Download /> Instalar app</Button>
              ) : (
                <ol className="space-y-2">
                  <Step n={1}>Abre esta página no <b>Chrome</b>.</Step>
                  <Step n={2}>Toca no menu <b>⋮</b> (em cima, à direita).</Step>
                  <Step n={3}>Escolhe <b>Instalar app</b> (ou <b>Adicionar ao ecrã principal</b>).</Step>
                </ol>
              )
            ) : (
              <p className="text-sm text-muted-foreground">Abre <b>{address}</b> no telemóvel e carrega neste mesmo botão.</p>
            )}
          </section>

          <section className="space-y-3 rounded-2xl bg-surface-1 p-4 ring-1 ring-border">
            <p className="flex items-center gap-2 text-sm font-semibold"><BellRing className="h-4 w-4 text-primary" /> 2. Ligar as notificações</p>
            {iosNeedsInstall ? (
              <p className="text-sm text-muted-foreground">No iPhone, as notificações só funcionam dentro da app instalada (passo 1).</p>
            ) : !device.supported ? (
              <p className="text-sm text-muted-foreground">Este navegador não suporta notificações. No iPhone precisas do iOS 16.4 ou mais recente.</p>
            ) : device.permission === "denied" ? (
              <p className="text-sm text-muted-foreground">
                As notificações estão bloqueadas. {platform === "ios"
                  ? `Vai a Definições › Notificações › ${name} e ativa Permitir notificações.`
                  : "Toca no cadeado ao lado do endereço (ou nas definições da app) › Notificações › Permitir."}
              </p>
            ) : pushOn ? (
              <div className="space-y-3">
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Ativas neste aparelho.</p>
                <div className="flex gap-2">
                  <Button variant="secondary" className="flex-1 rounded-full" disabled={busy} onClick={test}>Enviar teste</Button>
                  <Button variant="ghost" className="rounded-full text-muted-foreground" disabled={busy} onClick={() => void device.disable()}>Desligar</Button>
                </div>
              </div>
            ) : (
              <Button className="w-full rounded-full" disabled={busy} onClick={enable}><BellRing /> {busy ? "A ativar…" : "Ativar notificações"}</Button>
            )}
          </section>
        </DialogContent>
      </Dialog>
    </>
  );
}
