import { useCallback, useEffect, useState } from "react";

const CHECK_MS = 3 * 60_000;
const SNOOZE_MS = 30 * 60_000;

async function version(credentials: RequestCredentials): Promise<string | null> {
  try {
    const res = await fetch("/api/public/office-version", { credentials, cache: "no-store" });
    const { v } = (await res.json()) as { v?: unknown };
    return res.ok && typeof v === "string" && v ? v : null;
  } catch {
    return null;
  }
}

/**
 * Quem deixa o escritório aberto continua na versão com que o abriu: a Vercel prende cada página à sua
 * versão, por um cookie. Sem cookies responde sempre a que está publicada; se for outra, avisa-se.
 */
export function useNewVersion() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let first: string | null = null,
      quietUntil = 0,
      gone = false;
    const check = async () => {
      if (document.hidden || Date.now() < quietUntil) return;
      const [mine, live] = await Promise.all([version("same-origin"), version("omit")]);
      if (gone || !live) return;
      first ??= mine ?? live;
      if (live !== first) setReady(true);
    };
    const later = () => {
      quietUntil = Date.now() + SNOOZE_MS;
    };
    void check();
    const t = setInterval(() => void check(), CHECK_MS);
    const back = () => void check();
    document.addEventListener("visibilitychange", back);
    window.addEventListener(SNOOZE, later);
    return () => {
      gone = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener(SNOOZE, later);
    };
  }, []);
  const snooze = useCallback(() => {
    setReady(false);
    window.dispatchEvent(new Event(SNOOZE));
  }, []);
  return { ready, snooze };
}
const SNOOZE = "mm-escritorio-mais-tarde";
