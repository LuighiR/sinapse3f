// Cálculos puros da consulta de produtos. A tela só formata o que sai daqui.
import {
  normalizar,
  porId,
  resumo,
  type Painel,
  type Posicao,
  type Produto,
} from "./modelo"
import {
  fisicoDe,
  grupoDe,
  numero,
  ofertasDe,
  precosDe,
  prioridade,
  type Situacao,
} from "./comercial"

export type Resultado = {
  produto: Produto
  /** Posição na filial escolhida. Sem filial, null. */
  posicao: Posicao | null
  /** Situação na filial escolhida ou a pior entre as filiais. */
  situacao: Situacao | null
  filiais: number
}

function pior(posicoes: Posicao[]): Situacao | null {
  let melhorIndice = Number.MAX_VALUE
  for (const p of posicoes) {
    const indice = prioridade.indexOf(resumo(p) as Situacao)
    if (indice >= 0 && indice < melhorIndice) melhorIndice = indice
  }
  return melhorIndice === Number.MAX_VALUE ? null : prioridade[melhorIndice]
}

export function buscarProdutos(
  dados: Painel,
  filial: string,
  busca: string
): Resultado[] {
  const termo = normalizar(busca)
  const porProduto = new Map<string, Posicao[]>()
  for (const p of dados.estoque) {
    const grupo = porProduto.get(p.produto) ?? []
    grupo.push(p)
    porProduto.set(p.produto, grupo)
  }
  const resultados: (Resultado & { peso: number })[] = []
  for (const produto of dados.produtos) {
    const posicoes = porProduto.get(produto.id) ?? []
    const local = filial ? posicoes.find((p) => p.filial === filial) : undefined
    if (filial && !local) continue
    const codigo = normalizar(produto.codigo)
    const texto = normalizar(
      [
        produto.codigo,
        produto.descricao,
        produto.referencia,
        produto.barras,
        grupoDe(produto),
      ].join(" ")
    )
    if (termo && !texto.includes(termo)) continue
    resultados.push({
      produto,
      posicao: local ?? null,
      situacao: local ? (resumo(local) as Situacao) : pior(posicoes),
      filiais: posicoes.length,
      peso: !termo
        ? 2
        : codigo === termo
          ? 0
          : codigo.startsWith(termo)
            ? 1
            : 2,
    })
  }
  return resultados
    .sort(
      (a, b) =>
        a.peso - b.peso ||
        a.produto.descricao.localeCompare(b.produto.descricao, "pt-BR") ||
        a.produto.codigo.localeCompare(b.produto.codigo, "pt-BR")
    )
    .map(({ produto, posicao, situacao, filiais }) => ({
      produto,
      posicao,
      situacao,
      filiais,
    }))
}

/** Soma apenas quando todos os valores são conhecidos. Lista vazia é desconhecida. */
export function somar(valores: (number | null)[]) {
  if (!valores.length || valores.some((v) => v === null)) return null
  return valores.reduce<number>((total, v) => total + (v ?? 0), 0)
}

export type LinhaFilial = {
  posicao: Posicao
  filial: string
  nome: string
  selecionada: boolean
  situacao: Situacao
  fisico: number | null
  reservado: number | null
  disponivel: number | null
  minimo: number | null
  maximo: number | null
  aCaminho: number | null
  excesso: number | null
}

export function linhasPorFilial(
  dados: Painel,
  produto: string,
  filial: string
) {
  const ordem = new Map(dados.filiais.map((f, i) => [f.id, i]))
  const nomes = porId(dados.filiais)
  const linhas: LinhaFilial[] = dados.estoque
    .filter((p) => p.produto === produto)
    .sort(
      (a, b) =>
        (ordem.get(a.filial) ?? Number.MAX_VALUE) -
        (ordem.get(b.filial) ?? Number.MAX_VALUE)
    )
    .map((p) => ({
      posicao: p,
      filial: p.filial,
      nome: nomes.get(p.filial)?.nome ?? "Filial " + p.filial,
      selecionada: p.filial === filial,
      situacao: resumo(p) as Situacao,
      fisico: fisicoDe(p),
      reservado: numero(p.reservado),
      disponivel: numero(p.saldo),
      minimo: numero(p.minimo),
      maximo: p.analise.semMaximo ? null : numero(p.maximo),
      aCaminho: p.analise.aCaminho,
      excesso: p.analise.excesso,
    }))
  const total = {
    fisico: somar(linhas.map((l) => l.fisico)),
    reservado: somar(linhas.map((l) => l.reservado)),
    disponivel: somar(linhas.map((l) => l.disponivel)),
    aCaminho: somar(linhas.map((l) => l.aCaminho)),
    excesso: somar(linhas.map((l) => l.excesso)),
  }
  return { linhas, total }
}

export type CompraAberta = {
  id: string
  numero: string
  fornecedor: string | null
  destino: string
  filial: string
  comprada: string | null
  situacao: string
  /** Pendente na unidade de estoque; null quando a conversão não existe. */
  pendenteEstoque: number | null
  pendenteCompra: number | null
  unidadeCompra: string
  proxima: string | null
  atrasoDias: number
  semPrevisao: boolean
  parcelas: number
}

function diasEntre(de: string, ate: string) {
  return Math.round(
    (Date.parse(ate + "T00:00:00Z") - Date.parse(de + "T00:00:00Z")) / 86400000
  )
}

export function comprasAbertas(
  dados: Painel,
  produto: string,
  filial: string
): CompraAberta[] {
  const fornecedores = porId(dados.fornecedores)
  const filiais = porId(dados.filiais)
  return dados.ordens
    .filter(
      (o) =>
        o.produto === produto &&
        o.estado === "aberto" &&
        (!filial || o.filial === filial)
    )
    .map((o) => {
      const pendentes = o.entregas.filter((e) => e.situacao === "pendente")
      const datas = pendentes
        .map((e) => e.data)
        .filter((d): d is string => !!d)
        .sort()
      const proxima = datas[0] ?? null
      return {
        id: o.id,
        numero: o.numero,
        fornecedor: fornecedores.get(o.fornecedor ?? "")?.nome ?? null,
        destino: filiais.get(o.filial)?.nome ?? "Filial " + o.filial,
        filial: o.filial,
        comprada: o.comprada,
        situacao: o.situacao ?? o.situacaoOrdem,
        pendenteEstoque: numero(o.convertido),
        pendenteCompra: numero(o.pendente),
        unidadeCompra: o.unidadeCompra,
        proxima,
        atrasoDias:
          proxima && proxima < dados.hoje ? diasEntre(proxima, dados.hoje) : 0,
        semPrevisao: !pendentes.length || pendentes.some((e) => !e.data),
        parcelas: pendentes.length,
      }
    })
    .sort(
      (a, b) =>
        b.atrasoDias - a.atrasoDias ||
        (a.proxima ?? "9999").localeCompare(b.proxima ?? "9999")
    )
}

export function fornecedoresConhecidos(dados: Painel, produto: string) {
  const nomes = porId(dados.fornecedores)
  const vistos = new Set<string>()
  const lista: { nome: string; prazoDias: number | null }[] = []
  for (const oferta of ofertasDe(dados)) {
    if (oferta.produto !== produto || vistos.has(oferta.fornecedor)) continue
    const nome = nomes.get(oferta.fornecedor)?.nome
    if (!nome) continue
    vistos.add(oferta.fornecedor)
    lista.push({
      nome,
      prazoDias:
        typeof oferta.prazoDias === "number" &&
        Number.isFinite(oferta.prazoDias)
          ? oferta.prazoDias
          : null,
    })
  }
  return lista
}

export function tabelaPrecos(dados: Painel, produto: string) {
  const precos = precosDe(dados).filter((p) => p.produto === produto)
  const nomes = porId(dados.filiais)
  const ordem = new Map(dados.filiais.map((f, i) => [f.id, i]))
  const condicoes = [...new Set(precos.map((p) => p.condicao))].sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  )
  const especificas = [
    ...new Set(precos.flatMap((p) => (p.filial === null ? [] : [p.filial]))),
  ].sort(
    (a, b) =>
      (ordem.get(a) ?? Number.MAX_VALUE) - (ordem.get(b) ?? Number.MAX_VALUE)
  )
  const colunas: { filial: string | null; nome: string }[] = [
    ...(precos.some((p) => p.filial === null)
      ? [{ filial: null, nome: "Geral" }]
      : []),
    ...especificas.map((f) => ({
      filial: f,
      nome: nomes.get(f)?.nome ?? "Filial " + f,
    })),
  ]
  return {
    condicoes,
    colunas,
    valor(condicao: string, filial: string | null) {
      const achados = precos.filter(
        (p) => p.condicao === condicao && p.filial === filial
      )
      if (!achados.length) return null
      // Linhas repetidas com valores diferentes não viram um preço escolhido.
      if (new Set(achados.map((p) => p.valor)).size > 1)
        return { valor: null, principal: achados.some((p) => p.principal) }
      return {
        valor: achados[0].valor,
        principal: achados.some((p) => p.principal),
      }
    },
  }
}

export function historico(dados: Painel, produto: string) {
  return dados.ordens
    .filter((o) => o.produto === produto)
    .sort(
      (a, b) =>
        (b.comprada ?? "").localeCompare(a.comprada ?? "") ||
        b.numero.localeCompare(a.numero, "pt-BR", { numeric: true })
    )
}

export function mover(indice: number, total: number, tecla: string) {
  if (!total) return null
  switch (tecla) {
    case "ArrowDown":
      return Math.min(total - 1, indice + 1)
    case "ArrowUp":
      return Math.max(0, indice - 1)
    case "Home":
      return 0
    case "End":
      return total - 1
    default:
      return null
  }
}
