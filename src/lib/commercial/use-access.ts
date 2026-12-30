/** Acesso efetivo no Comercial: os cargos da sessão, com a pré-visualização "Ver como" de quem tem acesso total. */
import { useSyncExternalStore } from "react";
import { viewFlags, type AccessFlags, type ViewAs } from "./access-rules";

const KEY = "mm-comercial-ver-como";
const listeners = new Set<() => void>();
let current: ViewAs = "real";
let loaded = false;
function read(): ViewAs {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try { const v = window.sessionStorage.getItem(KEY); if (v === "sdr" || v === "closer" || v === "support") current = v; } catch { /* sem armazenamento: fica o acesso real */ }
  }
  return current;
}
export function setViewAs(v: ViewAs) {
  current = v; loaded = true;
  try { if (v === "real") window.sessionStorage.removeItem(KEY); else window.sessionStorage.setItem(KEY, v); } catch { /* só não fica guardado */ }
  listeners.forEach(l => l());
}
export function useViewAs(): ViewAs {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, read, () => "real" as ViewAs);
}

export type SessionAccess = { isAdmin?: boolean; isTeam?: boolean; isSdr?: boolean; isCloser?: boolean; isSupport?: boolean; isPartner?: boolean };
export const sessionFlags = (s: SessionAccess): AccessFlags => ({ full: Boolean(s.isAdmin), team: s.isTeam ?? true, sdr: Boolean(s.isSdr), closer: Boolean(s.isCloser), support: Boolean(s.isSupport), partner: Boolean(s.isPartner) });

/** Cargos com que a página deve ser desenhada (respeita o "Ver como"). */
export function useAccess(session: SessionAccess): AccessFlags & { previewing: boolean } {
  const as = useViewAs();
  const real = sessionFlags(session);
  const flags = viewFlags(real, as);
  return { ...flags, previewing: flags !== real };
}
