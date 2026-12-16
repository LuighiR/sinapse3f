import type { Analise } from "./analise"
import type { PropostaConversao } from "./conversao"

export type Entrega = {
  id: string
  data: string | null
  situacao: string | null
  quantidade: string | null
  // Data em que a parcela foi recebida. Ausente em leituras antigas.
  recebidaEm?: string | null
}

export type Ordem = {
  id: string
  ordem: string
  numero: string
  produto: string
  filial: string
  fornecedor: string | null
  comprada: string | null
  unidadeCompra: string
  pedida: string
  recebida: string | null
  pendente: string | null
  convertido: string | null
  situacao: string | null
  situacaoOrdem: string
  estado: "aberto" | "encerrado" | "indeterminado"
  entregas: Entrega[]
  // Campos opcionais da ordem simulada em lote (leituras antigas não os trazem).
  // Preço negociado por unidade de compra, como texto decimal vindo da API.
  precoCompra?: string | null
  condicaoPagamento?: string | null
  propostaId?: string | null
  // Emissão da ordem em ISO (AAAA-MM-DD). "comprada" é o campo legado.
  emissao?: string | null
  previsaoGeral?: string | null
}

export type Posicao = {
  produto: string
  filial: string
  saldo: string | null
  // Estoque físico (NUMERIC como texto). Nulo quando a origem não informa.
  fisico: string | null
  minimo: string | null
  maximo?: string | null
  reservado?: string | null
  atualizado?: string | null
  estocado: boolean | null
  estoque: "baixo" | "normal" | "indeterminado" | "encomenda"
  compra: "comprado" | "sem_compra" | "indeterminado"
  atrasos: number
  vencida: string | null
  proxima: string | null
  semData: boolean
  dadosIncompletos: boolean
  analise: Analise
}

export type Produto = {
  id: string
  codigo: string
  descricao: string
  unidade: string
  referencia: string | null
  barras: string | null
  // Família ou grupo comercial. Nulo quando a origem não informa.
  grupo: string | null
}

// Relação de fornecimento conhecida entre produto e fornecedor.
export type Oferta = {
  produto: string
  fornecedor: string
  prazoDias: number | null
}

// Preço de venda em reais por unidade de estoque. filial null = preço geral.
export type Preco = {
  produto: string
  filial: string | null
  condicao: string
  valor: number
  principal: boolean
}

export type Painel = {
  demo: boolean
  // editavel vale só para as mutações da demonstração.
  editavel: boolean
  // Propostas internas. Derivados na API, independentes de editavel.
  podePlanejar: boolean
  podeAprovar: boolean
  hoje: string
  versao: string
  filiais: { id: string; nome: string }[]
  // ativo false = fornecedor inativo; ausente ou nulo continua elegível.
  fornecedores: { id: string; nome: string; ativo?: boolean | null }[]
  produtos: Produto[]
  estoque: Posicao[]
  ordens: Ordem[]
  // Só relações ativas. Com fonteOfertas "historico" são fornecedores já
  // usados em compras, inferidos das ordens, nunca fornecedores homologados.
  ofertas: Oferta[]
  // Relações explicitamente desativadas, sem relação ativa equivalente.
  // Nunca podem ser escolhidas.
  fornecedoresBloqueados: { produto: string; fornecedor: string }[]
  fonteOfertas: "relacao" | "historico"
  precos: Preco[]
}

export type Dialogo =
  | { tipo: "restaurar" }
  | { tipo: "produto"; filial: string }
  | { tipo: "estoque"; posicao: Posicao }
  | { tipo: "ordem"; posicao?: Posicao; filial: string }
  | { tipo: "previsao" | "receber"; item: Ordem; entrega: Entrega }
  | { tipo: "converterProposta"; proposta: PropostaConversao }

const numeros = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 })
export function quantidade(valor?: string | number | null, unidade = "") {
  return valor == null
    ? "—"
    : (numeros.format(Number(valor)) + " " + unidade.toLowerCase()).trim()
}

export function dataBR(data: string | null) {
  return data ? data.split("-").reverse().join("/") : "Sem previsão"
}

export function resumo(p: Posicao) {
  if (p.atrasos) return "atraso"
  if (p.estoque === "baixo" && p.compra === "sem_compra") return "falta"
  if (p.compra === "comprado") return "comprado"
  if (p.estoque === "indeterminado" || p.compra === "indeterminado")
    return "pendencia"
  if (p.estoque === "encomenda") return "encomenda"
  return "normal"
}

const decimais = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })
export function media(valor: number | null, unidade: string) {
  return valor === null
    ? "Sem dado"
    : decimais.format(valor) + " " + unidade.toLowerCase() + "/dia"
}

export function plural(total: number, singular: string, varios: string) {
  return numeros.format(total) + " " + (total === 1 ? singular : varios)
}

// Arredonda para baixo, pois um dia incompleto não garante o atendimento.
export function duracao(dias: number) {
  if (dias <= 0) return "Zerado"
  if (dias < 1) return "Menos de 1 dia"
  if (dias > 365) return "Mais de 1 ano"
  return plural(Math.floor(dias + 1e-9), "dia", "dias")
}

const semDuracao: Partial<Record<Analise["risco"], string>> = {
  zerado: "Zerado",
  sem_giro: "Sem giro",
  sem_historico: "Sem histórico",
  sem_saldo: "Sem saldo",
  encomenda: "Sob encomenda",
}
export function cobertura({ risco }: Analise, dias: number | null) {
  return dias === null ? (semDuracao[risco] ?? "Sem dado") : duracao(dias)
}

export function percentual(valor: number) {
  return (valor > 0 ? "+" : "") + Math.round(valor) + "%"
}

export const previsoes = [
  {
    chave: "urgentes",
    titulo: "Zerados ou até 1 dia",
    inclui: (p: Posicao) => ["zerado", "urgente"].includes(p.analise.risco),
  },
  {
    chave: "mes",
    titulo: "Mais de 1 e menos de 30 dias",
    inclui: (p: Posicao) => p.analise.risco === "mes",
  },
  {
    chave: "chegaTarde",
    titulo: "Risco até a entrega",
    inclui: (p: Posicao) => p.analise.chegaTarde,
  },
  {
    chave: "semPrevisao",
    titulo: "Sem estimativa",
    inclui: (p: Posicao) =>
      ["sem_historico", "sem_saldo"].includes(p.analise.risco),
  },
  {
    chave: "novas",
    titulo: "Novas abaixo do mínimo",
    inclui: (p: Posicao) => p.analise.novaFalta === true,
  },
  {
    chave: "acelerados",
    titulo: "Vendas aceleradas",
    inclui: (p: Posicao) => p.analise.acelerado,
  },
  {
    chave: "giroLento",
    titulo: "Giro lento",
    inclui: (p: Posicao) => p.analise.giroLento,
  },
  {
    chave: "insuficiente",
    titulo: "Pedido insuficiente",
    inclui: (p: Posicao) =>
      p.compra === "comprado" && (p.analise.sugestao ?? 0) > 0,
  },
  {
    chave: "excesso",
    titulo: "Acima do máximo",
    inclui: (p: Posicao) => (p.analise.excesso ?? 0) > 0,
  },
  {
    chave: "semMaximo",
    titulo: "Sem máximo",
    inclui: (p: Posicao) => p.estocado === true && p.analise.semMaximo,
  },
]

export function naPrevisao(p: Posicao, chave: string) {
  return previsoes.some((item) => item.chave === chave && item.inclui(p))
}

export function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
}

// Regra única de preço principal (a mesma da API no snapshot da proposta).
// Só conta principal positivo e finito. O da filial prevalece; sem principal
// válido na filial vale o geral (filial null). Principais divergentes no mesmo
// nível tornam o preço indisponível, sem cair para o geral. Sem filial, só o
// geral. Ausente devolve null: nunca vira zero nem total enganoso.
export function precoPrincipal(
  precos: readonly Preco[] | undefined,
  produto: string,
  filial: string | null | undefined
): Preco | null {
  const validos = (Array.isArray(precos) ? precos : []).filter(
    (p) =>
      p?.produto === produto &&
      p.principal === true &&
      typeof p.valor === "number" &&
      Number.isFinite(p.valor) &&
      p.valor > 0
  )
  const nivel = (alvo: string | null) => {
    const candidatos = validos.filter((p) => p.filial === alvo)
    if (!candidatos.length) return undefined
    return new Set(candidatos.map((p) => p.valor)).size === 1
      ? candidatos[0]
      : null
  }
  if (filial) {
    const daFilial = nivel(filial)
    if (daFilial !== undefined) return daFilial
  }
  return nivel(null) ?? null
}

export function porId<T extends { id: string }>(dados: T[]) {
  return new Map(dados.map((dado) => [dado.id, dado]))
}
