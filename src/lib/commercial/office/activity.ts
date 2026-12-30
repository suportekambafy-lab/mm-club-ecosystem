import { useEffect } from "react";

const KEY = "mm.escritorio.atividade";
/**
 * Marca que a pessoa está a mexer no Comercial, em qualquer separador, para o escritório
 * não a dar como ausente enquanto trabalha noutra página.
 */
export function useOfficeActivity() {
  useEffect(() => {
    let last = 0;
    const mark = () => {
      if (Date.now() - last < 15_000) return;
      last = Date.now();
      try {
        localStorage.setItem(KEY, String(last));
      } catch {
        /* sem armazenamento: só conta o próprio separador */
      }
    };
    mark();
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
    events.forEach((k) => window.addEventListener(k, mark, { passive: true }));
    return () => events.forEach((k) => window.removeEventListener(k, mark));
  }, []);
}
export function lastActivity(): number {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}
/** Uma venda nova. Se o escritório estiver aberto festeja-a ele, e o cartão normal não aparece por cima. */
export const SALE_EVENT = "mm-venda";
export type SaleDetail = { id: string; cents: number; text?: string };
export function announceSale(detail: SaleDetail): boolean {
  return !window.dispatchEvent(new CustomEvent(SALE_EVENT, { cancelable: true, detail }));
}
