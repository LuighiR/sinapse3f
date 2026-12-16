// Controle de consultas concorrentes: cada nova chamada cancela a anterior e
// só a resposta mais recente é aplicada. Respostas atrasadas são descartadas.

export type Resultado<T> =
  | { estado: "ok"; valor: T }
  | { estado: "erro"; erro: unknown }
  | { estado: "obsoleta" }

export function criarConsulta() {
  let rodada = 0
  let controle: AbortController | null = null
  return {
    async executar<T>(
      buscar: (signal: AbortSignal) => Promise<T>
    ): Promise<Resultado<T>> {
      controle?.abort()
      const meu = new AbortController()
      controle = meu
      const numero = ++rodada
      try {
        const valor = await buscar(meu.signal)
        if (numero !== rodada || meu.signal.aborted) return { estado: "obsoleta" }
        return { estado: "ok", valor }
      } catch (erro) {
        if (numero !== rodada || meu.signal.aborted) return { estado: "obsoleta" }
        return { estado: "erro", erro }
      } finally {
        if (controle === meu) controle = null
      }
    },
    cancelar() {
      rodada++
      controle?.abort()
      controle = null
    },
  }
}

// Debounce simples com cancelamento, usado na busca.
export function adiar<A extends unknown[]>(
  executar: (...args: A) => void,
  ms: number
) {
  let espera: ReturnType<typeof setTimeout> | undefined
  const chamar = (...args: A) => {
    if (espera !== undefined) clearTimeout(espera)
    espera = setTimeout(() => {
      espera = undefined
      executar(...args)
    }, ms)
  }
  chamar.cancelar = () => {
    if (espera !== undefined) clearTimeout(espera)
    espera = undefined
  }
  return chamar
}
