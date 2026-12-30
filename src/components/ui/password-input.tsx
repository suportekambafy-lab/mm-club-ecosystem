import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Classe extra para o invólucro (o input usa `className`). */
  wrapperClassName?: string;
};

/**
 * Campo de palavra-passe com botão de olho para mostrar/esconder o que se escreve.
 * Usado em todas as entradas (MM Club, Comercial, Atendimento, ativar, recuperar).
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ className, wrapperClassName, disabled, ...props }, ref) {
    const [visible, setVisible] = useState(false);
    const Icon = visible ? EyeOff : Eye;
    return (
      <span className={cn("relative block", wrapperClassName)}>
        <input
          ref={ref}
          {...props}
          disabled={disabled}
          type={visible ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={cn(className, "pr-12")}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          onMouseDown={(e) => e.preventDefault()}
          disabled={disabled}
          aria-label={visible ? "Esconder palavra-passe" : "Mostrar palavra-passe"}
          aria-pressed={visible}
          title={visible ? "Esconder palavra-passe" : "Mostrar palavra-passe"}
          className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50"
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </span>
    );
  },
);
