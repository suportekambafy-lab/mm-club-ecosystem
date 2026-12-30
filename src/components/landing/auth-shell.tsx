import { Link } from "@tanstack/react-router";
import { useNavyChrome } from "./mobile-tab-bar";
import { ArrowLeft, Check } from "lucide-react";
import type { ReactNode } from "react";
import { MMLogo } from "@/components/mm/logo";
import heroImg from "@/assets/home-mentor-aula.jpg";
import { Accent, LIGHT, NAVY } from "./programs-landing";

/**
 * Moldura das páginas de entrada dos alunos (login, nova palavra-passe),
 * com a identidade das páginas dos programas: azul-marinho, branco e dourado.
 * Só aspeto: cada página mantém a sua própria lógica de autenticação.
 */
export function AuthShell({
  eyebrow,
  title,
  accent,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  accent: string;
  subtitle: string;
  children: ReactNode;
}) {
  useNavyChrome();
  return (
    <div style={LIGHT} className="min-h-screen bg-background text-foreground">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap" />
      <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
        {/* Painel azul-marinho (computador) */}
        <aside style={NAVY} className="relative hidden overflow-hidden bg-background text-foreground lg:block">
          <img
            src={heroImg}
            alt=""
            aria-hidden
            decoding="async"
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover object-[70%_center]"
          />
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, oklch(0.24 0.05 245 / 0.55) 0%, oklch(0.24 0.05 245 / 0.15) 30%, oklch(0.24 0.05 245 / 0.75) 62%, oklch(0.2 0.05 245 / 0.97) 100%)",
            }}
          />
          <div className="relative z-10 flex h-full flex-col justify-between p-10 xl:p-14">
            <Link to="/" aria-label="MM Club">
              <MMLogo gold />
            </Link>
            <div className="max-w-md" style={{ "--primary": "oklch(0.68 0.08 72)" } as React.CSSProperties}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-[oklch(0.68_0.08_72)]">
                MM Club · Marca Milionária
              </p>
              <h2 className="mt-4 font-display text-4xl leading-[1.08] tracking-tight xl:text-5xl">
                Aprende com quem faz, <Accent>ao teu ritmo.</Accent>
              </h2>
              <ul className="mt-8 space-y-3 text-sm text-white/85">
                {["Aulas dos teus programas", "Comunidade e lives com os mentores", "MM Inteligence e MM Studio"].map((t) => (
                  <li key={t} className="flex items-center gap-3">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-[oklch(0.68_0.08_72)] text-[oklch(0.24_0.05_245)]">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        {/* Formulário (fundo branco) */}
        <section className="flex flex-col">
          {/* Barra azul no telemóvel */}
          <div style={NAVY} className="flex items-center justify-between bg-background px-5 py-4 text-foreground lg:hidden">
            <Link to="/" aria-label="MM Club">
              <MMLogo size={30} gold />
            </Link>
            <Link to="/" className="inline-flex items-center gap-1 text-xs text-white/80 hover:text-white">
              <ArrowLeft className="h-3 w-3" /> Início
            </Link>
          </div>

          <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8 lg:px-14">
            <div className="w-full max-w-[400px]">
              <div className="hidden justify-end lg:flex">
                <Link to="/" className="inline-flex items-center gap-1 text-xs text-muted-foreground transition hover:text-foreground">
                  <ArrowLeft className="h-3 w-3" /> Voltar ao site
                </Link>
              </div>

              <div className="lg:mt-10">
                <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-primary">{eyebrow}</p>
                <h1 className="mt-4 border-l-2 border-primary pl-4 font-display text-[2.1rem] leading-[1.08] tracking-tight lg:text-[2.6rem]">
                  {title} <Accent>{accent}</Accent>
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
              </div>

              {children}

              <footer className="mt-14 border-t border-border pt-6 text-center text-[11px] text-muted-foreground">
                <nav className="flex flex-wrap justify-center gap-x-4 gap-y-1.5">
                  <Link to="/" className="hover:text-foreground">Início</Link>
                  <Link to="/termos" className="hover:text-foreground">Termos do Contrato</Link>
                  <Link to="/privacidade" className="hover:text-foreground">Privacidade</Link>
                </nav>
                <p className="mt-3">© {new Date().getFullYear()} MM Club · Marca Milionária · Kambafy, LLC</p>
              </footer>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Campo de texto no estilo da página de entrada. */
export const authFieldClass =
  "w-full rounded-[6px] border border-[oklch(0.24_0.05_245/0.22)] bg-white py-3.5 pl-11 pr-4 text-[15px] text-foreground outline-none transition placeholder:text-muted-foreground/60 focus:border-primary focus:ring-1 focus:ring-primary";

export const authButtonClass =
  "group flex w-full items-center justify-center gap-2 rounded-[6px] bg-[oklch(0.24_0.05_245)] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[oklch(0.3_0.06_245)] disabled:opacity-50";
