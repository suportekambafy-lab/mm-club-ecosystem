/**
 * Cronómetro simples para o servidor: mede os passos de um pedido e escreve UMA linha no registo quando o pedido
 * demora (≥ 1,2 s). Só nomes de passos e milissegundos, nunca dados de clientes.
 */
export function stopwatch(name: string) {
  const t0 = performance.now();
  const steps: string[] = [];
  return {
    /** Mede uma promessa (pode correr em paralelo com outras). */
    time<T>(label: string, work: PromiseLike<T>): Promise<T> {
      const start = performance.now();
      return Promise.resolve(work).finally(() => { steps.push(`${label}=${Math.round(performance.now() - start)}`); });
    },
    done(extra = "") {
      const total = Math.round(performance.now() - t0);
      if (total >= 1200) console.log(`[perf] ${name} total=${total}ms ${steps.join(" ")} ${extra}`.trim());
    },
  };
}
