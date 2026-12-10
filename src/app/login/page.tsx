"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";

type Modo = "entrar" | "criar" | "recuperar";

export default function Login() {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>("entrar");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/");
    });
  }, [router]);

  function mudar(m: Modo) {
    setModo(m);
    setErro(null);
    setAviso(null);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAviso(null);
    setAEnviar(true);
    const origem = window.location.origin;

    if (modo === "entrar") {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      setAEnviar(false);
      if (error) {
        setErro(
          error.message.toLowerCase().includes("confirm")
            ? "Confirma primeiro o teu e-mail, pelo link que recebeste."
            : "E-mail ou senha incorretos.",
        );
        return;
      }
      router.replace("/");
      return;
    }

    if (modo === "criar") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: senha,
        options: { data: { nome }, emailRedirectTo: `${origem}/comercial` },
      });
      setAEnviar(false);
      if (error) {
        setErro("Não foi possível criar a conta. Confirma o e-mail e usa uma senha com 6 ou mais caracteres.");
        return;
      }
      if (data.session) {
        router.replace("/");
        return;
      }
      setAviso("Enviámos um link de confirmação para o teu e-mail. Confirma e volta aqui para entrar.");
      setModo("entrar");
      return;
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origem}/comercial/login` });
    setAEnviar(false);
    if (error) {
      setErro("Não foi possível enviar o e-mail. Tenta de novo daqui a pouco.");
      return;
    }
    setAviso("Se o e-mail tiver conta, vais receber um link para definir uma senha nova.");
  }

  async function google() {
    setErro(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/comercial` },
    });
    if (error) setErro("A entrada com o Google ainda não está ativa neste CRM.");
  }

  const titulo = modo === "entrar" ? "Entrar" : modo === "criar" ? "Criar conta" : "Recuperar senha";

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="heroi hidden flex-col justify-between p-12 text-white lg:flex">
        <Image src="/comercial/brand/logo-claro.png" alt="MM Club" width={426} height={160} className="h-12 w-auto self-start" priority />
        <p className="max-w-md text-[34px] font-extrabold leading-[1.1] tracking-tight">
          O comercial do MM Club, <span className="bg-gradient-to-r from-gold to-gold-light bg-clip-text text-transparent">num só sítio</span>.
        </p>
        <p className="text-[13px] text-white/40">CRM MM Club</p>
      </div>

      <main className="grid place-items-center px-6 py-12">
        <form onSubmit={enviar} className="w-full max-w-[380px]">
          <Image src="/comercial/brand/logo-escuro.png" alt="MM Club" width={426} height={160} className="mb-10 h-11 w-auto lg:hidden" priority />
          <h1 className="text-[30px] font-extrabold tracking-tight">{titulo}</h1>
          <p className="mt-2 text-[15px] text-muted">
            {modo === "recuperar"
              ? "Enviamos-te um link para definires uma senha nova."
              : "Aceda ao CRM do MM Club."}
          </p>

          <div className="mt-8 space-y-4">
            {modo === "criar" && (
              <Campo rotulo="Nome">
                <input required value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" className={campo} />
              </Campo>
            )}
            <Campo rotulo="E-mail">
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={campo} />
            </Campo>
            {modo !== "recuperar" && (
              <Campo
                rotulo="Senha"
                acao={
                  modo === "entrar" ? (
                    <button type="button" onClick={() => mudar("recuperar")} className="text-[13px] font-semibold text-gold-deep hover:underline">
                      Esqueci a senha
                    </button>
                  ) : undefined
                }
              >
                <input
                  required
                  type="password"
                  minLength={6}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  autoComplete={modo === "criar" ? "new-password" : "current-password"}
                  className={campo}
                />
              </Campo>
            )}
          </div>

          {erro && <p role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-[14px]">{erro}</p>}
          {aviso && <p role="status" className="mt-4 rounded-xl border border-gold-line bg-gold-wash px-4 py-3 text-[14px] text-gold-deep">{aviso}</p>}

          <button type="submit" disabled={aEnviar} className="mt-6 h-12 w-full rounded-xl bg-ink text-[15px] font-bold text-white hover:bg-ink-3 disabled:opacity-60">
            {modo === "recuperar" ? "Enviar link" : "Continuar"}
          </button>

          {modo === "entrar" && (
            <>
              <div className="my-5 flex items-center gap-3 text-[13px] text-muted">
                <span className="h-px flex-1 bg-line" />
                ou
                <span className="h-px flex-1 bg-line" />
              </div>
              <button type="button" onClick={google} className="h-12 w-full rounded-xl border border-line bg-white text-[15px] font-semibold hover:bg-black/[0.03]">
                Continuar com o Google
              </button>
            </>
          )}

          <p className="mt-6 text-center text-[14px] text-muted">
            {modo === "entrar" ? (
              <>
                Primeiro acesso?{" "}
                <button type="button" onClick={() => mudar("criar")} className="font-semibold text-text hover:underline">
                  Criar conta
                </button>
              </>
            ) : (
              <button type="button" onClick={() => mudar("entrar")} className="font-semibold text-text hover:underline">
                Voltar a entrar
              </button>
            )}
          </p>
          <p className="mt-8 text-center text-[13px] text-muted">Acesso reservado à equipa do MM Club.</p>
        </form>
      </main>
    </div>
  );
}

const campo =
  "h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px] placeholder:text-muted focus:border-gold";

function Campo({ rotulo, acao, children }: { rotulo: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between text-[14px] font-semibold">
        {rotulo}
        {acao}
      </span>
      {children}
    </label>
  );
}
