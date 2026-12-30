import { useEffect, useState } from "react";

type Theme = "light" | "dark";
/** Preferência do aluno: "auto" segue a hora local (claro de dia, escuro à noite). */
export type ThemePreference = Theme | "auto";
const KEY = "mm.theme";

/** Dia = das 7h às 19h59 na hora do aparelho do aluno. */
export const DAY_START_HOUR = 7;
export const NIGHT_START_HOUR = 20;

export function themeForNow(date = new Date()): Theme {
  const h = date.getHours();
  return h >= DAY_START_HOUR && h < NIGHT_START_HOUR ? "light" : "dark";
}

function getStoredPreference(): ThemePreference {
  if (typeof window === "undefined") return "auto";
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored === "light" || stored === "dark" || stored === "auto") return stored;
  } catch {
    /* sem acesso ao armazenamento: fica automático */
  }
  return "auto";
}

function resolve(pref: ThemePreference): Theme {
  return pref === "auto" ? themeForNow() : pref;
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
  root.style.colorScheme = theme;
}

const NEXT: Record<ThemePreference, ThemePreference> = { auto: "light", light: "dark", dark: "auto" };

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>("auto");
  const [theme, setTheme] = useState<Theme>("dark");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const p = getStoredPreference();
    setPreference(p);
    const t = resolve(p);
    setTheme(t);
    applyTheme(t);
    setMounted(true);
  }, []);

  // No automático, volta a verificar a hora a cada minuto (e ao regressar à página).
  useEffect(() => {
    if (preference !== "auto") return;
    const check = () => {
      const t = themeForNow();
      setTheme((prev) => {
        if (prev !== t) applyTheme(t);
        return t;
      });
    };
    const id = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [preference]);

  const setPref = (next: ThemePreference) => {
    setPreference(next);
    const t = resolve(next);
    setTheme(t);
    applyTheme(t);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* ignora */
    }
  };

  /** Passa por Automático → Claro → Escuro → Automático. */
  const toggle = (): ThemePreference => {
    const next = NEXT[preference];
    setPref(next);
    return next;
  };

  return { theme, preference, setPreference: setPref, toggle, mounted };
}
