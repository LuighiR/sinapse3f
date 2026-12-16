// Regras da lista de reposição: filtros, ordenação, famílias e seleção em lote.
// Funções puras, testadas em reposicao.test.ts sem navegador.
import {
  naPrevisao,
  resumo,
  type Ordem,
  type Posicao,
  type Produto,
} from "./modelo.ts"

// Uma proposta aceita de 1 a 100 itens distintos da mesma filial.
export const LIMITE_SELECAO = 100
export const SEM_GRUPO = "Sem grupo"

// Identificação mínima de uma posição, suficiente para a seleção entre páginas.
export type Item = { produto: string; filial: string }

export function chave(p: Item) {
  return p.produto + "/" + p.filial
}

export function inclui(p: Posicao, filtro: string) {
  switch (filtro) {
    case "falta":
      return resumo(p) === "falta"
    case "comprado":
      return p.estoque === "baixo" && p.compra === "comprado"
    case "atraso":
      return p.atrasos > 0
    case "pendencia":
      return (
        p.estoque === "indeterminado" ||
        p.compra === "indeterminado" ||
        p.dadosIncompletos
      )
    case "semData":
      return p.semData
    case "normal":
      return p.estoque === "normal"
    default:
      return !filtro || naPrevisao(p, filtro)
  }
}

function prioridade(p: Posicao) {
  return [
    "falta",
    "atraso",
    "comprado",
    "pendencia",
    "normal",
    "encomenda",
  ].indexOf(resumo(p))
}

export function comparar(filtro: string) {
  const dias = (p: Posicao) => p.analise.dias ?? Number.MAX_VALUE
  const urgencia = (a: Posicao, b: Posicao) => dias(a) - dias(b)
  if (["urgentes", "mes", "chegaTarde"].includes(filtro)) return urgencia
  if (filtro === "acelerados")
    return (a: Posicao, b: Posicao) =>
      (b.analise.variacao ?? 0) - (a.analise.variacao ?? 0)
  return (a: Posicao, b: Posicao) =>
    prioridade(a) - prioridade(b) || urgencia(a, b)
}

// Grupo vazio ou só com espaços conta como sem grupo.
export function grupoDe(produto: Produto | undefined) {
  return produto?.grupo?.trim() || null
}

const ordemAlfabetica = new Intl.Collator("pt-BR", { sensitivity: "base" })

export function gruposDisponiveis(produtos: Produto[]) {
  const nomes = new Set<string>()
  for (const p of produtos) {
    const grupo = grupoDe(p)
    if (grupo) nomes.add(grupo)
  }
  return [...nomes].sort(ordemAlfabetica.compare)
}

export type Grupo = {
  chave: string
  nome: string
  posicoes: Posicao[]
  falta: number
  urgentes: number
  atrasos: number
}

// Famílias em ordem alfabética e "Sem grupo" no fim. Dentro de cada família
// preserva a ordem recebida, que já vem pela urgência do filtro.
export function agrupar(
  posicoes: Posicao[],
  produtos: Map<string, Produto>
): Grupo[] {
  const mapa = new Map<string, Grupo>()
  for (const p of posicoes) {
    const nome = grupoDe(produtos.get(p.produto))
    const id = nome ?? ""
    let grupo = mapa.get(id)
    if (!grupo) {
      grupo = {
        chave: id,
        nome: nome ?? SEM_GRUPO,
        posicoes: [],
        falta: 0,
        urgentes: 0,
        atrasos: 0,
      }
      mapa.set(id, grupo)
    }
    grupo.posicoes.push(p)
    if (inclui(p, "falta")) grupo.falta++
    if (naPrevisao(p, "urgentes")) grupo.urgentes++
    if (p.atrasos > 0) grupo.atrasos++
  }
  return [...mapa.values()].sort(
    (a, b) =>
      Number(a.chave === "") - Number(b.chave === "") ||
      ordemAlfabetica.compare(a.nome, b.nome)
  )
}

// Chaves sobrevivem à atualização do painel. Os objetos vêm sempre da leitura
// mais recente. Posições que sumiram são descartadas e contadas.
export function resolver(chaves: string[], estoque: Posicao[]) {
  const atuais = new Map(estoque.map((p) => [chave(p), p]))
  const posicoes: Posicao[] = []
  let ausentes = 0
  for (const c of new Set(chaves)) {
    const p = atuais.get(c)
    if (p) posicoes.push(p)
    else ausentes++
  }
  return { posicoes, ausentes }
}

// Motivo para não permitir marcar a posição ou null quando é permitido.
export function bloqueio(
  selecionadas: Item[],
  p: Item,
  nomeFilial: (id: string) => string
): string | null {
  if (selecionadas.some((s) => chave(s) === chave(p))) return null
  const filial = selecionadas[0]?.filial
  if (filial && filial !== p.filial)
    return (
      "A seleção está em " +
      nomeFilial(filial) +
      ". Uma proposta usa uma filial só. Limpe a seleção para trocar."
    )
  if (selecionadas.length >= LIMITE_SELECAO)
    return "Limite de " + LIMITE_SELECAO + " itens por proposta."
  return null
}

export function selecionarVarias(
  selecionadas: Item[],
  candidatas: Item[],
  nomeFilial: (id: string) => string
): { chaves: string[] } | { erro: string } {
  const atuais = selecionadas.map(chave)
  const novas = candidatas.filter((p) => !atuais.includes(chave(p)))
  const filiais = new Set(novas.map((p) => p.filial))
  if (filiais.size > 1)
    return {
      erro: "Os itens visíveis estão em mais de uma filial. Escolha uma filial para selecionar em lote.",
    }
  const destino = selecionadas[0]?.filial
  if (destino && novas.length && novas[0].filial !== destino)
    return {
      erro:
        "A seleção está em " +
        nomeFilial(destino) +
        ". Uma proposta usa uma filial só. Limpe a seleção para trocar.",
    }
  const chaves = [...new Set([...atuais, ...novas.map(chave)])]
  if (chaves.length > LIMITE_SELECAO)
    return {
      erro:
        "Limite de " +
        LIMITE_SELECAO +
        " itens por proposta. Faltam " +
        (chaves.length - LIMITE_SELECAO) +
        " vagas. Filtre a lista antes de selecionar.",
    }
  return { chaves }
}

export function desmarcarVarias(chaves: string[], posicoes: Item[]) {
  const remover = new Set(posicoes.map(chave))
  return chaves.filter((c) => !remover.has(c))
}

// OC em aberto com a próxima parcela pendente para a mesma filial de destino.
// Parcelas sem data ficam depois das datadas.
export function ordemAberta(p: Posicao, ordens: Ordem[]) {
  const abertas = ordens
    .filter(
      (o) =>
        o.produto === p.produto &&
        o.filial === p.filial &&
        o.estado === "aberto"
    )
    .map((o) => {
      const datas = o.entregas
        .filter((e) => e.situacao === "pendente" && e.data)
        .map((e) => e.data as string)
        .sort()
      return { o, data: datas[0] ?? null }
    })
    .sort(
      (a, b) =>
        Number(a.data === null) - Number(b.data === null) ||
        (a.data ?? "").localeCompare(b.data ?? "")
    )
  const primeira = abertas[0]
  if (!primeira) return null
  return {
    numero: primeira.o.numero,
    ordem: primeira.o.ordem,
    data: primeira.data,
    outras: abertas.length - 1,
  }
}

export type OrdemEmAberto = {
  ordem: string
  numero: string
  fornecedor: string | null
  pendentes: { quantidade: number; unidade: string }[]
  data: string | null
  aConferir: boolean
}

export type ItemComOrdem<T extends Item = Item> = {
  item: T
  ordens: OrdemEmAberto[]
}

export type LoteComOrdem<T extends Item = Item> = {
  comOrdem: ItemComOrdem<T>[]
  semOrdem: T[]
}

// OCs em aberto, confirmadas, parciais ou com situação a conferir para o mesmo
// produto na mesma filial, agrupadas por ordem para não repetir linhas da
// mesma OC. OCs encerradas (recebidas, canceladas, recusadas, rascunho) ficam fora.
export function ordensEmAberto(
  posicao: Item,
  ordens: readonly Ordem[]
): OrdemEmAberto[] {
  const grupos = new Map<string, Ordem[]>()
  for (const o of ordens) {
    if (
      o.produto !== posicao.produto ||
      o.filial !== posicao.filial ||
      o.estado === "encerrado"
    )
      continue
    const lista = grupos.get(o.ordem)
    if (lista) lista.push(o)
    else grupos.set(o.ordem, [o])
  }
  const resultado: OrdemEmAberto[] = []
  for (const [ordem, linhas] of grupos) {
    const base = linhas[0]
    const aConferir = linhas.some((o) => o.estado === "indeterminado")
    const porUnidade = new Map<string, number>()
    for (const o of linhas) {
      const bruto =
        o.pendente == null || o.pendente === "" ? Number.NaN : Number(o.pendente)
      if (!Number.isFinite(bruto) || bruto <= 0) continue
      const unidade = (o.unidadeCompra ?? "").trim().toLowerCase()
      porUnidade.set(
        unidade,
        Math.round(((porUnidade.get(unidade) ?? 0) + bruto) * 1e6) / 1e6
      )
    }
    const pendentes = [...porUnidade.entries()].map(
      ([unidade, quantidade]) => ({
        quantidade,
        unidade,
      })
    )
    const datas = linhas
      .flatMap((o) => o.entregas)
      .filter((e) => e.situacao === "pendente" && e.data)
      .map((e) => e.data as string)
      .sort()
    resultado.push({
      ordem,
      numero: base.numero,
      fornecedor:
        base.fornecedor ?? linhas.find((o) => o.fornecedor)?.fornecedor ?? null,
      pendentes,
      data: datas[0] ?? null,
      aConferir,
    })
  }
  return resultado.sort(
    (a, b) =>
      Number(a.data === null) - Number(b.data === null) ||
      (a.data ?? "").localeCompare(b.data ?? "") ||
      Number(a.aConferir) - Number(b.aConferir) ||
      a.numero.localeCompare(b.numero, "pt-BR", { numeric: true })
  )
}

export function separarComOrdem<T extends Item>(
  itens: readonly T[],
  ordens: readonly Ordem[]
): LoteComOrdem<T> {
  const comOrdem: ItemComOrdem<T>[] = []
  const semOrdem: T[] = []
  for (const item of itens) {
    const abertas = ordensEmAberto(item, ordens)
    if (abertas.length) comOrdem.push({ item, ordens: abertas })
    else semOrdem.push(item)
  }
  return { comOrdem, semOrdem }
}
