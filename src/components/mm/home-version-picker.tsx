import { useState } from "react";
import { cn } from "@/lib/utils";

export type HomeVersion = "a" | "b" | "c";
const KEY = "mm.inicio.versao";
const LABELS: Record<HomeVersion, string> = { a: "A · Banners", b: "B · Slides", c: "C · Foco" };

/** Só nos links de teste e em local; no mmclub.pt fica sempre a versão A. */
const isTestHost = () =>
  typeof window !== "undefined" && /(\.vercel\.app|^localhost)$/.test(window.location.hostname);
const isVersion = (v: string | null): v is HomeVersion => v === "a" || v === "b" || v === "c";

export function useHomeVersion() {
  const [version, setVersion] = useState<HomeVersion>(() => {
    if (!isTestHost()) return "a";
    const fromUrl = new URLSearchParams(window.location.search).get("versao");
    const saved = isVersion(fromUrl) ? fromUrl : window.localStorage.getItem(KEY);
    return isVersion(saved) ? saved : "b";
  });
  const choose = (v: HomeVersion) => {
    window.localStorage.setItem(KEY, v);
    setVersion(v);
  };
  return { version, choose, canChoose: isTestHost() };
}

export function HomeVersionPicker({
  version,
  onChoose,
}: {
  version: HomeVersion;
  onChoose: (v: HomeVersion) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Escolher versão do Início"
      className="flex w-fit gap-1 rounded-full bg-surface-2 p-1"
    >
      {(Object.keys(LABELS) as HomeVersion[]).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === version}
          onClick={() => onChoose(v)}
          className={cn(
            "rounded-full px-4 py-2 text-sm font-semibold transition",
            v === version
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-surface-3",
          )}
        >
          {LABELS[v]}
        </button>
      ))}
    </div>
  );
}
