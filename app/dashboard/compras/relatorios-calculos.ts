import type { Analise } from "./analise"
import {
  porId,
  precoPrincipal,
  type Painel,
  type Posicao,
  type Produto,
} from "./modelo"

const DIA = 86400000
const tempo = (data: string) => Date.parse(data + "T00:00:00Z")

export function somarDias(data: string, dias: number) {
  return new Date(tempo(data) + dias * DIA).toISOString().slice(0, 10)
}
// Prazos acima de dez anos não viram data na tela.
export function dataEm(hoje: string, dias: number | null) {
  return dias === null || dias > 3650 ? null : somarDias(hoje, dias)
}
export function entreDias(inicio: string, fim: string) {
  return Math.round((tempo(fim) - tempo(inicio)) / DIA)
}
export function diaMes(data: string) {
  return data.slice(8, 10) + "/" + data.slice(5, 7)
}

const formatos = [0, 1, 2].map(
  (casas) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: casas })
)
export function numero(valor: number | null, unidade = "", casas = 2) {
  if (valor === null) return "—"
  return (formatos[casas].format(valor) + " " + unidade.toLowerCase()).trim()
}
export function porcento(valor: number) {
  return (valor > 0 ? "+" : "") + formatos[0].format(valor) + "%"
}
export function plural(total: number, um: string, varios: string) {
  return total + " " + (total === 1 ? um : varios)
}
// Arredonda para baixo, para nunca prometer mais cobertura do que existe.
export function prazoEmDias(dias: number | null) {
  if (dias === null) return "Sem estimativa"
  if (dias <= 0) return "Sem estoque"
  if (dias < 1) return "menos de 1 dia"
  const valor = dias < 3 ? Math.floor(dias * 10) / 10 : Math.floor(dias)
  return formatos[1].format(valor) + (valor < 2 ? " dia" : " dias")
}

export type Linha = {
  chave: string
  posicao: Posicao
  analise: Analise
  produto: Produto
  filial: string
}

export function estocados(dados: Painel, filial: string): Linha[] {
  const produtos = porId(dados.produtos)
  const filiais = porId(dados.filiais)
  return dados.estoque
    .filter(
      (p) =>
        (!filial || p.filial === filial) &&
        p.estocado !== false &&
        p.analise.risco !== "encomenda"
    )
    .map((p) => ({
      chave: p.produto + "/" + p.filial,
      posicao: p,
      analise: p.analise,
      produto: produtos.get(p.produto) ?? {
        id: p.produto,
        codigo: "—",
        descricao: "Produto não cadastrado",
        unidade: "",
        referencia: null,
        barras: null,
        grupo: null,
      },
      filial: filiais.get(p.filial)?.nome ?? "Filial não cadastrada",
    }))
    .sort(
      (a, b) =>
        diasDe(a) - diasDe(b) ||
        a.produto.descricao.localeCompare(b.produto.descricao, "pt-BR")
    )
}

function diasDe({ analise }: Linha) {
  return analise.risco === "zerado" ? 0 : (analise.dias ?? Number.MAX_VALUE)
}

const situacoes = {
  risco: ({ risco }: Analise) =>
    risco === "zerado" || risco === "urgente" || risco === "mes",
  urgente: ({ risco }: Analise) => risco === "zerado" || risco === "urgente",
  mes: ({ risco }: Analise) => risco === "mes",
  tarde: (a: Analise) => a.chegaTarde,
  evitada: (a: Analise) => a.evitada && !situacoes.risco(a),
  semEstimativa: ({ risco }: Analise) =>
    risco === "sem_historico" || risco === "sem_saldo",
  semGiro: ({ risco }: Analise) => risco === "sem_giro",
  todos: () => true,
}
export type Situacao = keyof typeof situacoes

export function filtrar(linhas: Linha[], situacao: Situacao) {
  return linhas.filter((linha) => situacoes[situacao](linha.analise))
}

// Primeira entrega confirmada que chega no dia da falta ou depois dela.
export function entregaAposFalta(posicao: Posicao, dados: Painel) {
  const falta = posicao.analise.dataRuptura
  if (!falta) return null
  let primeira: { data: string; numero: string } | null = null
  for (const ordem of dados.ordens) {
    if (
      ordem.produto !== posicao.produto ||
      ordem.filial !== posicao.filial ||
      ordem.estado !== "aberto"
    )
      continue
    for (const { data, situacao } of ordem.entregas) {
      if (situacao !== "pendente" || !data) continue
      if (data < falta || data < dados.hoje) continue
      if (!primeira || data < primeira.data)
        primeira = { data, numero: ordem.numero }
    }
  }
  return primeira && { ...primeira, atraso: entreDias(falta, primeira.data) }
}

export function limite({ minimo, maximo, analise }: Posicao) {
  if (minimo == null) return "semMinimo"
  if (maximo != null && Number(maximo) < Number(minimo)) return "invertidos"
  if (analise.semMaximo || maximo == null) return "semMaximo"
  if (Number(maximo) === Number(minimo)) return "iguais"
  return null
}

export type Semana = {
  inicio: string
  fim: string
  media: number | null
  variacao: number | null
  pico: boolean
}

// Nove blocos de sete dias que terminam ontem. Semana com dia sem registro
// fica sem média, e o pico se mede contra as outras semanas completas.
export function semanas(historico: Analise["historico"], hoje: string) {
  const vendas = new Map(historico.map((h) => [h.data, h.venda]))
  const blocos = Array.from({ length: 9 }, (_, i) => {
    const inicio = somarDias(hoje, (i - 9) * 7)
    let total: number | null = 0
    for (let d = 0; d < 7; d++) {
      const venda = vendas.get(somarDias(inicio, d)) ?? null
      total = total === null || venda === null ? null : total + venda
    }
    return {
      inicio,
      fim: somarDias(inicio, 6),
      media: total === null ? null : total / 7,
    }
  })
  return blocos.map((bloco, i): Semana => {
    const outras = blocos.flatMap((b, j) =>
      j !== i && b.media !== null ? [b.media] : []
    )
    const base = outras.reduce((soma, m) => soma + m, 0) / outras.length
    const variacao =
      bloco.media !== null && outras.length >= 3 && base > 0
        ? (bloco.media / base - 1) * 100
        : null
    return { ...bloco, variacao, pico: variacao !== null && variacao > 20 }
  })
}

export type Ponto = {
  data: string
  saldo: number | null
  venda: number | null
  normal: number | null
  rapido: number | null
  entrada: number
}

// Um ponto por dia corrido, para que falhas de registro apareçam como falhas.
export function linhaDoTempo({ saldo, analise }: Posicao, hoje: string) {
  const { historico, projecao } = analise
  const passado = new Map(
    historico.filter((h) => h.data < hoje).map((h) => [h.data, h])
  )
  const futuro = new Map(
    projecao.filter((p) => p.data > hoje).map((p) => [p.data, p])
  )
  const inicio = [...passado.keys()].sort()[0] ?? hoje
  const fim = [...futuro.keys()].sort().at(-1) ?? hoje
  const atual = saldo === null ? null : Number(saldo)
  return Array.from({ length: entreDias(inicio, fim) + 1 }, (_, i): Ponto => {
    const data = somarDias(inicio, i)
    const antes = passado.get(data)
    const depois = futuro.get(data)
    const agora = data === hoje ? atual : null
    return {
      data,
      saldo: agora ?? antes?.saldo ?? null,
      venda: antes?.venda ?? null,
      normal: agora ?? depois?.saldo ?? null,
      rapido: agora ?? depois?.rapido ?? null,
      entrada: depois?.entrada ?? 0,
    }
  })
}

// Separa a série em trechos contínuos de [posição, valor].
export function trechos(valores: (number | null)[]) {
  const partes: [number, number][][] = []
  valores.forEach((valor, i) => {
    if (valor === null) return
    if (!i || valores[i - 1] === null) partes.push([])
    partes.at(-1)!.push([i, valor])
  })
  return partes
}

export function escala(minimo: number, maximo: number, partes = 4) {
  const alcance = maximo - minimo || 1
  const potencia = 10 ** Math.floor(Math.log10(alcance / partes))
  const passo =
    [1, 2, 2.5, 5, 10].find((m) => m * potencia * partes >= alcance)! * potencia
  const inicio = Math.floor(minimo / passo)
  const fim = Math.max(inicio + 1, Math.ceil(maximo / passo - 1e-9))
  return Array.from({ length: fim - inicio + 1 }, (_, i) =>
    Number(((inicio + i) * passo).toPrecision(12))
  )
}

// Valor a preço de venda (não é custo): quantidade na unidade de estoque vezes
// o preço principal da filial ou o geral. Sem preço ou sem quantidade, null:
// a ausência nunca vira zero.
export function valorVenda(
  dados: Pick<Painel, "precos">,
  linha: Linha,
  quantidade: number | null
) {
  if (quantidade === null || !Number.isFinite(quantidade)) return null
  const preco = precoPrincipal(
    dados.precos,
    linha.posicao.produto,
    linha.posicao.filial
  )
  return preco ? quantidade * preco.valor : null
}

export type Exposicao = { valor: number; comPreco: number; semPreco: number }

// Subtotal só dos itens com preço. semPreco > 0 indica subtotal parcial.
export function exposicao(
  dados: Pick<Painel, "precos">,
  itens: { linha: Linha; quantidade: number | null }[]
): Exposicao {
  const total: Exposicao = { valor: 0, comPreco: 0, semPreco: 0 }
  for (const { linha, quantidade } of itens) {
    const valor = valorVenda(dados, linha, quantidade)
    if (valor === null) total.semPreco++
    else {
      total.valor += valor
      total.comPreco++
    }
  }
  total.valor = Math.round(total.valor * 100) / 100
  return total
}
