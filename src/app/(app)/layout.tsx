"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import Image from "next/image";
import { SessaoProvider, useSessao } from "@/components/Sessao";
import { CrmProvider, useCrm } from "@/components/Crm";
import { Moldura } from "@/components/Moldura";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessaoProvider>
      <Guarda>{children}</Guarda>
    </SessaoProvider>
  );
}

const Ecra = ({ children }: { children: React.ReactNode }) => <div className="grid min-h-screen place-items-center bg-ink px-6">{children}</div>;
const Pulsar = () => <Image src="/comercial/brand/isotipo.png" alt="A carregar" width={222} height={256} className="h-12 w-auto animate-pulse" priority />;

function Guarda({ children }: { children: React.ReactNode }) {
  const { aCarregar, sessao, perfil, sair } = useSessao();
  const router = useRouter();

  useEffect(() => {
    if (!aCarregar && !sessao) router.replace("/login");
  }, [aCarregar, sessao, router]);

  if (aCarregar || !sessao) return <Ecra><Pulsar /></Ecra>;
  if (!perfil) {
    return (
      <Ecra>
        <div className="w-full max-w-sm rounded-2xl bg-white p-8 text-center">
          <Image src="/comercial/brand/logo-escuro.png" alt="MM Club" width={426} height={160} className="mx-auto h-10 w-auto" />
          <h1 className="mt-6 text-xl font-bold">Sem acesso ao CRM</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">A conta {sessao.user.email} ainda não foi convidada pela gerência do MM Club.</p>
          <button type="button" onClick={sair} className="mt-6 h-11 w-full rounded-xl bg-ink text-[14px] font-semibold text-white hover:bg-ink-3">Sair</button>
        </div>
      </Ecra>
    );
  }
  return (
    <CrmProvider>
      <Pronto>{children}</Pronto>
    </CrmProvider>
  );
}

function Pronto({ children }: { children: React.ReactNode }) {
  const { aCarregar, erro } = useCrm();
  if (aCarregar) return <Ecra><Pulsar /></Ecra>;
  return (
    <Moldura>
      {erro && <p role="alert" className="mb-5 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-[14px]">Não foi possível carregar os dados ({erro}). Atualiza a página.</p>}
      {children}
    </Moldura>
  );
}
