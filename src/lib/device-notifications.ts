import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getWebPushPublicKey,
  registerWebPushDevice,
  unregisterWebPushDevice,
} from "@/lib/push.functions";
import { PUSH_APP_SCOPE, type PushApp } from "@/lib/push-apps";

const DELIVERED_KEY = "mm.notifications.delivered.v1";
const ENABLED_KEY = "mm.notifications.push.enabled";
const ENABLED_AT_KEY = "mm.notifications.push.enabledAt";

export type PushPayload = {
  id: string;
  title: string;
  body: string;
  href: string;
};

function loadDelivered(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DELIVERED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveDelivered(ids: string[]) {
  if (typeof window === "undefined") return;
  // keep the list bounded
  window.localStorage.setItem(DELIVERED_KEY, JSON.stringify(ids.slice(-200)));
}

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

function scopeMatches(registration: ServiceWorkerRegistration, scope: string): boolean {
  try {
    return new URL(registration.scope).pathname === scope;
  } catch {
    return false;
  }
}

/**
 * The service worker of one app. Each installed app (MM Club, MM Comercial, MM Atendimento)
 * has its own registration and scope, so each gets its own push subscription and the
 * notifications never mix, even when the same person has two of the apps on one phone.
 */
async function readyServiceWorker(
  app: PushApp = "member",
  timeoutMs = 4000,
): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return undefined;
  const scope = PUSH_APP_SCOPE[app];
  try {
    // getRegistration(url) returns the most specific registration for that URL: check its
    // scope, or the member app could pick up a staff app's worker (or the other way round).
    const existing = (await navigator.serviceWorker.getRegistrations()).find((r) => scopeMatches(r, scope));
    const registration =
      existing ?? (await navigator.serviceWorker.register("/sw.js", { scope, updateViaCache: "none" }));
    registration.update?.();
    if (registration.active) return registration;

    return await new Promise<ServiceWorkerRegistration | undefined>((resolve) => {
      const worker = registration.installing ?? registration.waiting;
      const done = () => resolve(registration);
      window.setTimeout(done, timeoutMs);
      worker?.addEventListener("statechange", () => {
        if (worker.state === "activated") done();
      });
    });
  } catch {
    return undefined;
  }
}

/**
 * Local (on-device) notifications for the PWA / browser.
 * Mirrors whatever lands in the bell, deduped by notification id.
 */
export function useDeviceNotifications(app: PushApp = "member") {
  // Each app keeps its own on/off switch on the device.
  const enabledKey = app === "member" ? ENABLED_KEY : `${ENABLED_KEY}.${app}`;
  const enabledAtKey = app === "member" ? ENABLED_AT_KEY : `${ENABLED_AT_KEY}.${app}`;
  const fetchPublicKey = useServerFn(getWebPushPublicKey);
  const registerDevice = useServerFn(registerWebPushDevice);
  const unregisterDevice = useServerFn(unregisterWebPushDevice);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    "unsupported",
  );
  const [enabled, setEnabled] = useState(false);
  const [enabledAt, setEnabledAt] = useState(0);

  useEffect(() => {
    if (!isPushSupported()) return;
    setPermission(Notification.permission);
    const storedEnabled = window.localStorage.getItem(enabledKey) === "1";
    setEnabled(storedEnabled);
    const storedEnabledAt = Number(window.localStorage.getItem(enabledAtKey) ?? "0");
    if (storedEnabled && Number.isFinite(storedEnabledAt) && storedEnabledAt > 0) {
      setEnabledAt(storedEnabledAt);
    } else if (storedEnabled) {
      const now = Date.now();
      setEnabledAt(now);
      window.localStorage.setItem(enabledAtKey, String(now));
    }
  }, []);

  const syncSubscription = useCallback(async () => {
    if (!isPushSupported() || Notification.permission !== "granted") return false;
    const registration = await readyServiceWorker(app);
    if (!registration?.pushManager) return false;

    const { publicKey } = await fetchPublicKey({ data: undefined });
    let subscription = await registration.pushManager.getSubscription();
    // A subscription made with another server key (e.g. before the move off Lovable) can never
    // receive our pushes: drop it and subscribe again with the current key.
    if (subscription && !sameServerKey(subscription, publicKey)) {
      await subscription.unsubscribe().catch(() => false);
      subscription = null;
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const json = subscription.toJSON();
    const endpoint = json.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!endpoint || !p256dh || !auth) return false;

    await registerDevice({
      data: {
        endpoint,
        keys: { p256dh, auth },
        userAgent: navigator.userAgent,
        app,
      },
    });
    return true;
  }, [app, fetchPublicKey, registerDevice]);

  useEffect(() => {
    if (!enabled || permission !== "granted") return;
    void syncSubscription();
  }, [enabled, permission, syncSubscription]);

  const enable = useCallback(async () => {
    if (!isPushSupported()) return false;
    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
    setPermission(perm);
    const ok = perm === "granted" && (await syncSubscription());
    setEnabled(ok);
    window.localStorage.setItem(enabledKey, ok ? "1" : "0");
    if (ok) {
      const now = Date.now();
      setEnabledAt(now);
      window.localStorage.setItem(enabledAtKey, String(now));
      void readyServiceWorker(app);
    }
    return ok;
  }, [app, enabledKey, enabledAtKey, syncSubscription]);

  const disable = useCallback(async () => {
    setEnabled(false);
    setEnabledAt(0);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(enabledKey, "0");
      window.localStorage.removeItem(enabledAtKey);
    }
    const registration = await readyServiceWorker(app, 1500);
    const subscription = await registration?.pushManager.getSubscription();
    const endpoint = subscription?.endpoint;
    await subscription?.unsubscribe().catch(() => false);
    if (endpoint) await unregisterDevice({ data: { endpoint } }).catch(() => undefined);
  }, [app, enabledKey, enabledAtKey, unregisterDevice]);

  const deliver = useCallback(
    async (items: PushPayload[]) => {
      if (!enabled || !isPushSupported() || Notification.permission !== "granted") return;
      const delivered = loadDelivered();
      const seen = new Set(delivered);
      const fresh = items.filter((i) => !seen.has(i.id)).slice(0, 3);
      if (fresh.length === 0) return;

      // Service worker notifications are the only ones that work in installed
      // PWAs (Android/iOS); `new Notification()` throws there.
      const reg = await readyServiceWorker(app);

      for (const item of fresh) {
        const options: NotificationOptions = {
          body: item.body,
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          tag: item.id,
          data: { href: item.href },
        };
        let deliveredOk = false;
        try {
          if (reg?.showNotification) {
            await reg.showNotification(item.title, options);
            deliveredOk = true;
          } else {
            const n = new Notification(item.title, options);
            n.onclick = () => {
              window.focus();
              window.location.href = item.href;
              n.close();
            };
            deliveredOk = true;
          }
        } catch {
          // ignore delivery failures
        }
        if (deliveredOk) seen.add(item.id);
      }
      saveDelivered(Array.from(seen));
    },
    [app, enabled],
  );

  /** Mark items as already delivered without showing them (baseline on enable). */
  const seedDelivered = useCallback((ids: string[]) => {
    const seen = new Set(loadDelivered());
    for (const id of ids) seen.add(id);
    saveDelivered(Array.from(seen));
  }, []);

  return {
    supported: isPushSupported(),
    permission,
    enabled,
    enabledAt,
    enable,
    disable,
    deliver,
    seedDelivered,
  };
}

function sameServerKey(subscription: PushSubscription, publicKey: string): boolean {
  const current = subscription.options?.applicationServerKey;
  if (!current) return true;
  const a = new Uint8Array(current);
  const b = new Uint8Array(urlBase64ToUint8Array(publicKey));
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function urlBase64ToUint8Array(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}
