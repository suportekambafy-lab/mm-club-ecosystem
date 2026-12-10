"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, type Perfil } from "@/lib/db";

type Estado = { aCarregar: boolean; sessao: Session | null; perfil: Perfil | null; sair: () => Promise<void>; recarregarPerfil: () => Promise<void> };
const Ctx = createContext<Estado>({ aCarregar: true, sessao: null, perfil: null, sair: async () => {}, recarregarPerfil: async () => {} });
export const useSessao = () => useContext(Ctx);

export function SessaoProvider({ children }: { children: React.ReactNode }) {
  const [aCarregar, setACarregar] = useState(true);
  const [sessao, setSessao] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);

  const carregar = useCallback(async (s: Session | null) => {
    setSessao(s);
    if (!s) {
      setPerfil(null);
      setACarregar(false);
      return;
    }
    const { data } = await supabase.from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    setPerfil(data && data.ativo ? (data as Perfil) : null);
    setACarregar(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => carregar(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      if (evento === "TOKEN_REFRESHED") return;
      setTimeout(() => carregar(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [carregar]);

  const sair = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);
  const recarregarPerfil = useCallback(() => carregar(sessao), [carregar, sessao]);

  return <Ctx.Provider value={{ aCarregar, sessao, perfil, sair, recarregarPerfil }}>{children}</Ctx.Provider>;
}
