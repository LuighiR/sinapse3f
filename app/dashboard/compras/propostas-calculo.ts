// Cálculos da simulação de compra. Puro, sem React, para rodar em memória.
// Desconhecido continua null: nenhum dado ausente vira zero.
import {
  precoPrincipal as principal,
  type Painel,
  type Posicao,
} from "./modelo.ts"
import {
  motivoBloqueio,
  ofertaDe,
  type FonteFornecedores,
} from "./propostas-fornecedores.ts"
import type { Entrada } from "./propostas"
import type { PropostaConversao } from "./conversao"

export const LIMITE_ITENS = 100
export const LIMITE_QUANTIDADE = 999_999_999
export const CASAS_DECIMAIS = 6

export type LeituraQuantidade =
  | { valor: number; erro: null }
  | { valor: null; erro: string }

const falha = (erro: string): LeituraQuantidade => ({ valor: null, erro })

// Aceita "12,5", "1.234,5" e "1.500" (milhar). Sem vírgula, um ponto seguido
// de 1, 2 ou mais de 3 dígitos vale como decimal ("0.5").
export function lerQuantidade(bruto: string): LeituraQuantidade {
  const texto = bruto.trim()
  if (!texto) return falha("Informe a quantidade.")
  let normal: string
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(texto))
    normal = texto.replace(/\./g, "").replace(",", ".")
  else if (/^\d+(,\d+)?$/.test(texto)) normal = texto.replace(",", ".")
  else if (/^\d+\.\d+$/.test(texto)) normal = texto
  else return falha("Use apenas números, com vírgula para decimais.")
  if ((normal.split(".")[1] ?? "").length > CASAS_DECIMAIS)
    return falha("Use no máximo 6 casas decimais.")
  const valor = Number(normal)
  if (!Number.isFinite(valor) || valor <= 0)
    return falha("A quantidade precisa ser maior que zero.")
  if (valor > LIMITE_QUANTIDADE)
    return falha("A quantidade passa do limite permitido.")
  return { valor, erro: null }
}

export function textoQuantidade(valor: number | null | undefined) {
  if (valor == null || !Number.isFinite(valor)) return ""
  return String(Number(valor.toFixed(CASAS_DECIMAIS))).replace(".", ",")
}

export type LeituraPreco = { valor: number | null; erro: string | null }

const falhaPreco = (erro: string): LeituraPreco => ({ valor: null, erro })

// Preço negociado de compra (custo unitário): opcional quando vazio, mas se
// informado precisa ser positivo, finito, até 999.999.999 e com até 6 casas.
// Nunca é o preço de venda.
export function lerPreco(bruto: string): LeituraPreco {
  const texto = (bruto ?? "").trim()
  if (!texto) return { valor: null, erro: null }
  let normal: string
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(texto))
    normal = texto.replace(/\./g, "").replace(",", ".")
  else if (/^\d+(,\d+)?$/.test(texto)) normal = texto.replace(",", ".")
  else if (/^\d+\.\d+$/.test(texto)) normal = texto
  else
    return falhaPreco(
      "Use apenas números, com vírgula para decimais no preço de compra."
    )
  if ((normal.split(".")[1] ?? "").length > CASAS_DECIMAIS)
    return falhaPreco("Use no máximo 6 casas decimais no preço de compra.")
  const valor = Number(normal)
  if (!Number.isFinite(valor) || valor <= 0)
    return falhaPreco("O preço de compra precisa ser maior que zero.")
  if (valor > LIMITE_QUANTIDADE)
    return falhaPreco("O preço de compra passa do limite permitido.")
  return { valor, erro: null }
}

export function textoPreco(valor: number | null | undefined) {
  return textoQuantidade(valor)
}

const DIA = 86_400_000
function utc(data: string) {
  const [ano, mes, dia] = data.split("-").map(Number)
  return Date.UTC(ano, mes - 1, dia)
}
export function somarDias(data: string, dias: number) {
  return new Date(utc(data) + dias * DIA).toISOString().slice(0, 10)
}
export function diasEntre(de: string, ate: string) {
  return Math.round((utc(ate) - utc(de)) / DIA)
}

function numero(valor: string | number | null | undefined) {
  if (valor == null || valor === "") return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}
const arredondar = (valor: number) => Math.round(valor * 1e6) / 1e6
const arredondarCentavos = (valor: number) => Math.round(valor * 100) / 100

// Regra única de preço principal (modelo.precoPrincipal): só principal
// positivo e finito, filial antes do geral, conflito no nível vira null.
export function precoPrincipal(
  dados: Pick<Painel, "precos">,
  produto: string,
  filial: string
) {
  return principal(dados.precos, produto, filial)?.valor ?? null
}

// Fornecedor efetivo da linha: fornecedor próprio quando escolhido; ausente
// ou nulo herda o fornecedor padrão do cabeçalho.
export function fornecedorEfetivo(
  item: { fornecedor?: string | null } | undefined,
  padrao: string | null | undefined
): string | null {
  return item?.fornecedor ?? padrao ?? null
}

// Marca por item como a API grava no snapshot: true relação conhecida, false
// escolha manual a confirmar, null sem fornecedor. Oferta conhecida é a
// relação ativa informada pelo painel; histórico de OC não substitui oferta.
export function fornecedorConfirmado(
  dados: Pick<Painel, "ofertas">,
  produto: string,
  fornecedor: string | null
): boolean | null {
  if (!fornecedor) return null
  return (dados.ofertas ?? []).some(
    (o) => o.produto === produto && o.fornecedor === fornecedor
  )
}

// Prazo sugerido da proposta: maior prazo de oferta entre os itens, usando o
// fornecedor efetivo de cada linha. Basta um item sem fornecedor, sem oferta
// ou com prazo não informado para não sugerir data (null).
export function prazoProposta(
  dados: Pick<Painel, "ofertas">,
  itens: { produto: string; fornecedor: string | null }[]
): number | null {
  if (!itens.length) return null
  let maior = 0
  for (const item of itens) {
    if (!item.fornecedor) return null
    const oferta = ofertaDe(dados, item.produto, item.fornecedor)
    const prazo = oferta?.prazoDias
    if (typeof prazo !== "number" || !Number.isFinite(prazo) || prazo < 0)
      return null
    maior = Math.max(maior, prazo)
  }
  return maior
}

export type Chegada = "a_tempo" | "risco" | "sem_previsao" | "indeterminado"

export type ItemSimulado = {
  produto: string
  codigo: string
  descricao: string
  unidade: string
  grupo: string | null
  encontrado: boolean
  quantidade: number | null
  saldo: number | null
  minimo: number | null
  maximo: number | null
  maximoValido: boolean
  aCaminho: number | null
  sugestao: number | null
  mediaDia: number | null
  dias: number | null
  semGiro: boolean
  novaCobertura: number | null
  diasChegada: number | null
  chegada: Chegada
  excesso: number | null
  // Preço principal de venda (nunca custo).
  preco: number | null
  valorExcesso: number | null
  // Prazo médio do produto na filial (estoque_filial.prazo_medio_dias).
  prazoMedio: number | null
  pendencias: string[]
  ordensAbertas: string[]
}

export function simularItem(
  dados: Painel,
  filial: string,
  produto: string,
  quantidade: number | null,
  previsao: string | null,
  codigoOriginal?: string
): ItemSimulado {
  const cadastro = dados.produtos.find((x) => x.id === produto)
  const codigoMudou =
    codigoOriginal !== undefined && cadastro?.codigo !== codigoOriginal
  const p = codigoMudou
    ? undefined
    : dados.estoque.find((e) => e.produto === produto && e.filial === filial)
  const pendencias: string[] = []
  const saldo = numero(p?.saldo)
  const minimo = numero(p?.minimo)
  const maximo = numero(p?.maximo)
  const aCaminho = p ? p.analise.aCaminho : null
  const mediaDia = p ? p.analise.mediaDia : null
  const dias = p ? p.analise.dias : null
  const prazoMedio = p ? p.analise.prazoMedio : null
  const maximoValido =
    maximo !== null && minimo !== null && maximo > 0 && maximo >= minimo

  if (codigoMudou)
    pendencias.push(
      "O cadastro original mudou. Remova o item e confira o novo código antes de incluí-lo."
    )
  else if (!p) pendencias.push("Sem posição nesta filial na leitura atual.")
  else {
    if (saldo === null) pendencias.push("Saldo desconhecido.")
    if (aCaminho === null) pendencias.push("Quantidade a caminho desconhecida.")
    if (p.compra === "indeterminado")
      pendencias.push("Situação de compra a conferir.")
    if (maximo === null) pendencias.push("Sem máximo cadastrado.")
    else if (minimo === null) pendencias.push("Mínimo desconhecido.")
    else if (!maximoValido)
      pendencias.push("Máximo inválido: zero ou menor que o mínimo.")
    if (mediaDia === null) pendencias.push("Consumo desconhecido.")
  }

  const semGiro = mediaDia === 0
  const projetado =
    saldo !== null && aCaminho !== null && quantidade !== null
      ? saldo + aCaminho + quantidade
      : null
  const novaCobertura =
    projetado !== null && mediaDia !== null && mediaDia > 0
      ? arredondar(projetado / mediaDia)
      : null
  const excesso =
    projetado !== null && maximoValido && maximo !== null
      ? arredondar(Math.max(0, projetado - maximo))
      : null
  const preco = p ? precoPrincipal(dados, produto, filial) : null
  const valorExcesso = valorDoExcesso(excesso, preco)

  const diasChegada = previsao ? diasEntre(dados.hoje, previsao) : null
  let chegada: Chegada
  if (diasChegada === null) chegada = "sem_previsao"
  // A entrega no dia da falta não é somada: o item continua em risco.
  else if (dias !== null)
    chegada = diasChegada >= Math.floor(dias + 1e-9) ? "risco" : "a_tempo"
  else if (saldo !== null && saldo <= 0) chegada = "risco"
  else if (semGiro && saldo !== null) chegada = "a_tempo"
  else chegada = "indeterminado"

  // Com o código trocado, as ordens do ID pertencem a outro produto.
  const ordensAbertas = codigoMudou
    ? []
    : [
        ...new Set(
          dados.ordens
            .filter(
              (o) =>
                o.produto === produto &&
                o.filial === filial &&
                o.estado !== "encerrado"
            )
            .map((o) => o.numero)
        ),
      ]

  return {
    produto,
    codigo: cadastro?.codigo ?? "—",
    descricao: cadastro?.descricao ?? "Produto não encontrado",
    unidade: cadastro?.unidade ?? "",
    grupo: codigoMudou ? null : (cadastro?.grupo ?? null),
    encontrado: Boolean(p),
    quantidade,
    saldo,
    minimo,
    maximo,
    maximoValido,
    aCaminho,
    sugestao: p ? p.analise.sugestao : null,
    mediaDia,
    dias,
    semGiro,
    novaCobertura,
    diasChegada,
    chegada,
    excesso,
    preco,
    valorExcesso,
    prazoMedio,
    pendencias,
    ordensAbertas,
  }
}

export type TotalUnidade = {
  unidade: string
  quantidade: number
  excesso: number
  excessoIncompleto: boolean
  itens: number
}

export type Resumo = {
  itens: number
  porUnidade: TotalUnidade[]
  valorExcesso: number
  valorCompleto: boolean
  itensSemValor: number
  emRisco: number
  indeterminados: number
  comExcesso: number
  comPendencia: number
  comOrdemAberta: number
  exigeJustificativa: boolean
}

type Somavel = {
  unidade: string
  quantidade: number | null
  excesso: number | null
  valorExcesso: number | null
}

// Quantidades só se somam dentro da mesma unidade de estoque.
function totais(itens: Somavel[]) {
  const unidades = new Map<string, TotalUnidade>()
  for (const item of itens) {
    const chave = item.unidade.trim().toLowerCase() || "sem unidade"
    const total = unidades.get(chave) ?? {
      unidade: chave,
      quantidade: 0,
      excesso: 0,
      excessoIncompleto: false,
      itens: 0,
    }
    total.itens++
    if (item.quantidade !== null)
      total.quantidade = arredondar(total.quantidade + item.quantidade)
    if (item.excesso === null) total.excessoIncompleto = true
    else total.excesso = arredondar(total.excesso + item.excesso)
    unidades.set(chave, total)
  }
  const semValor = itens.filter((i) => i.valorExcesso === null).length
  return {
    porUnidade: [...unidades.values()],
    valorExcesso:
      Math.round(
        itens.reduce((soma, i) => soma + (i.valorExcesso ?? 0), 0) * 100
      ) / 100,
    valorCompleto: semValor === 0,
    itensSemValor: semValor,
  }
}

export function valorDoExcesso(excesso: number | null, preco: number | null) {
  if (excesso === null) return null
  if (excesso === 0) return 0
  return preco === null ? null : Math.round(excesso * preco * 100) / 100
}

// Totais do snapshot gravado. Dados antigos sem excesso ou preço ficam parciais.
export function totaisProposta(
  itens: {
    unidade: string
    quantidade: number
    excesso: number | null
    preco: number | null
  }[]
) {
  return totais(
    itens.map((i) => ({
      unidade: i.unidade,
      quantidade: Number.isFinite(i.quantidade) ? i.quantidade : null,
      excesso: i.excesso,
      valorExcesso: valorDoExcesso(i.excesso, i.preco),
    }))
  )
}

export function resumir(itens: ItemSimulado[]): Resumo {
  return {
    itens: itens.length,
    ...totais(itens),
    emRisco: itens.filter((i) => i.chegada === "risco").length,
    indeterminados: itens.filter((i) => i.chegada === "indeterminado").length,
    comExcesso: itens.filter((i) => (i.excesso ?? 0) > 0).length,
    comPendencia: itens.filter((i) => i.pendencias.length > 0).length,
    comOrdemAberta: itens.filter((i) => i.ordensAbertas.length > 0).length,
    // Quantidade em branco é uma pendência de preenchimento, não um excesso.
    exigeJustificativa: itens.some(
      (i) => i.quantidade !== null && i.excesso !== 0
    ),
  }
}

export type TotalCusto = {
  total: number
  completo: boolean
  comPreco: number
  semPreco: number
  itens: number
}

// Custo negociado (preço de compra): soma quantidade × preço de compra somente
// onde os dois existem. Sem preço em algum item o total fica parcial; sem
// nenhum preço, total 0 e comPreco 0 (a tela mostra "sem preço", não R$ 0,00).
export function totaisCusto(
  itens: { quantidade: number | null; precoCompra: number | null }[]
): TotalCusto {
  let total = 0
  let comPreco = 0
  let semPreco = 0
  for (const item of itens) {
    const quantidade =
      typeof item.quantidade === "number" &&
      Number.isFinite(item.quantidade) &&
      item.quantidade > 0
        ? item.quantidade
        : null
    const preco =
      typeof item.precoCompra === "number" &&
      Number.isFinite(item.precoCompra) &&
      item.precoCompra > 0
        ? item.precoCompra
        : null
    if (quantidade !== null && preco !== null) {
      comPreco++
      total += quantidade * preco
    } else {
      semPreco++
    }
  }
  return {
    total: arredondarCentavos(total),
    completo: itens.length > 0 && semPreco === 0,
    comPreco,
    semPreco,
    itens: itens.length,
  }
}

export type ItemTribuicao = {
  produto: string
  codigo: string
  descricao: string
  unidade: string
  quantidade: number | null
  fornecedor: string | null
  fornecedorNome: string | null
  precoCompra: number | null
  fornecedorConfirmado?: boolean | null
}

export type GrupoFornecedor = {
  fornecedor: string | null
  nome: string
  itens: ItemTribuicao[]
  porUnidade: { unidade: string; quantidade: number }[]
  custo: TotalCusto
  aConfirmar: number
}

export const SEM_FORNECEDOR = "Sem fornecedor"

// Resumo agrupado por fornecedor efetivo: é a base da divisão (uma linha
// inteira por fornecedor) e da conversão (uma OC simulada por fornecedor).
// Fornecedores em ordem alfabética; "Sem fornecedor" sempre por último.
export function agruparPorFornecedor(
  itens: ItemTribuicao[]
): GrupoFornecedor[] {
  const mapa = new Map<string | null, ItemTribuicao[]>()
  for (const item of itens) {
    const chave = item.fornecedor ?? null
    const lista = mapa.get(chave) ?? []
    lista.push(item)
    mapa.set(chave, lista)
  }
  const grupos = [...mapa.entries()].map(([fornecedor, lista]) => {
    const unidades = new Map<string, number>()
    for (const item of lista) {
      const chave = item.unidade.trim().toLowerCase() || "sem unidade"
      const quantidade =
        item.quantidade !== null &&
        Number.isFinite(item.quantidade) &&
        item.quantidade > 0
          ? item.quantidade
          : 0
      unidades.set(chave, arredondar((unidades.get(chave) ?? 0) + quantidade))
    }
    const nome =
      fornecedor === null
        ? SEM_FORNECEDOR
        : (lista.find((i) => i.fornecedorNome)?.fornecedorNome ?? fornecedor)
    return {
      fornecedor,
      nome,
      itens: lista,
      porUnidade: [...unidades.entries()].map(([unidade, quantidade]) => ({
        unidade,
        quantidade,
      })),
      custo: totaisCusto(lista),
      aConfirmar: lista.filter((i) => i.fornecedorConfirmado === false).length,
    }
  })
  return grupos.sort((a, b) => {
    if (a.fornecedor === null) return 1
    if (b.fornecedor === null) return -1
    return a.nome.localeCompare(b.nome, "pt-BR")
  })
}

export type ItemRascunho = {
  produto: string
  texto: string
  // Fornecedor escolhido explicitamente para esta linha (pode ser igual ao
  // padrão: a escolha é preservada). Ausente/null herda o padrão.
  fornecedor?: string | null
  // Preço negociado de compra em texto (vazio = sem preço).
  preco?: string
}

export type Rascunho = {
  filial: string
  fornecedor: string | null
  previsao: string | null
  parcial: boolean
  justificativa: string
  itens: ItemRascunho[]
}

// Alternar o fornecedor padrão: linhas herdadas (fornecedor ausente/null)
// passam a seguir o novo padrão; substituições explícitas são preservadas.
export function alterarFornecedorPadrao(
  rascunho: Rascunho,
  fornecedor: string | null
): Rascunho {
  return { ...rascunho, fornecedor }
}

// Escolher fornecedor de uma linha. Um id escolhido é sempre atribuição
// explícita da linha, mesmo quando coincide com o padrão (F1: a escolha não
// some nem acompanha a troca do padrão); null/ausente volta a herdar.
export function definirFornecedorItem(
  rascunho: Rascunho,
  produto: string,
  fornecedor: string | null
): Rascunho {
  const valor = fornecedor || null
  return {
    ...rascunho,
    itens: rascunho.itens.map((i) =>
      i.produto === produto ? { ...i, fornecedor: valor } : i
    ),
  }
}

// "Dividir entre fornecedores": fixa o fornecedor efetivo atual de cada linha
// como atribuição explícita e limpa o cabeçalho. Nenhuma linha é fracionada
// e nenhuma atribuição efetiva se perde.
export function dividirPorFornecedor(rascunho: Rascunho): Rascunho {
  if (rascunho.fornecedor === null) return rascunho
  return {
    ...rascunho,
    fornecedor: null,
    itens: rascunho.itens.map((i) => ({
      ...i,
      fornecedor: i.fornecedor ?? rascunho.fornecedor,
    })),
  }
}

// Remove todas as substituições por linha: todas as linhas passam a herdar o
// fornecedor padrão escolhido no cabeçalho.
export function aplicarPadraoEmTodas(rascunho: Rascunho): Rascunho {
  return {
    ...rascunho,
    itens: rascunho.itens.map((i) => ({ ...i, fornecedor: null })),
  }
}

export function definirPrecoItem(
  rascunho: Rascunho,
  produto: string,
  preco: string
): Rascunho {
  return {
    ...rascunho,
    itens: rascunho.itens.map((i) =>
      i.produto === produto ? { ...i, preco } : i
    ),
  }
}

export type BloqueioFornecedor = {
  escopo: "padrao" | "item"
  produto?: string
  fornecedor: string
  motivo: "inexistente" | "inativo" | "vinculo_desativado"
  mensagem: string
}

// Só fornecedor inexistente/inativo ou vínculo explicitamente desativado
// bloqueia. Falta de oferta não entra aqui: é aviso a confirmar.
export function bloqueiosFornecedores(
  dados: FonteFornecedores,
  rascunho: Rascunho,
  itens: { produto: string; descricao: string }[]
): BloqueioFornecedor[] {
  const lista: BloqueioFornecedor[] = []
  const nomeDe = (id: string) =>
    (dados.fornecedores ?? []).find((f) => f.id === id)?.nome ?? id
  const padrao = rascunho.fornecedor
  if (padrao) {
    const motivo = motivoBloqueio(dados, "", padrao)
    if (motivo === "inexistente") {
      lista.push({
        escopo: "padrao",
        fornecedor: padrao,
        motivo,
        mensagem:
          "Fornecedor padrão não encontrado no cadastro. Escolha outro ou deixe sem fornecedor padrão.",
      })
    } else if (motivo === "inativo") {
      lista.push({
        escopo: "padrao",
        fornecedor: padrao,
        motivo,
        mensagem:
          "O fornecedor padrão " +
          nomeDe(padrao) +
          " está inativo. Escolha outro fornecedor ou deixe sem fornecedor padrão.",
      })
    }
  }
  rascunho.itens.forEach((item, indice) => {
    const efetivo = fornecedorEfetivo(item, padrao)
    if (!efetivo) return
    const motivo = motivoBloqueio(dados, item.produto, efetivo)
    if (!motivo) return
    const descricao = (itens[indice]?.descricao ?? item.produto).replace(
      /\.+$/,
      ""
    )
    const mensagem =
      motivo === "inexistente"
        ? `Fornecedor não encontrado para ${descricao}. Escolha outro fornecedor.`
        : motivo === "inativo"
          ? `O fornecedor ${nomeDe(efetivo)} está inativo para ${descricao}. Escolha outro fornecedor.`
          : `O vínculo com ${nomeDe(efetivo)} está desativado para ${descricao}. Troque o fornecedor desta linha.`
    lista.push({
      escopo: "item",
      produto: item.produto,
      fornecedor: efetivo,
      motivo,
      mensagem,
    })
  })
  return lista
}

export function validar(
  dados: Painel,
  rascunho: Rascunho,
  itens: ItemSimulado[],
  resumo: Resumo
) {
  const salvar: string[] = []
  if (!rascunho.filial) salvar.push("Filial não definida.")
  if (!rascunho.itens.length) salvar.push("Inclua ao menos um item.")
  if (rascunho.itens.length > LIMITE_ITENS)
    salvar.push("Uma proposta aceita no máximo 100 itens.")
  const produtos = rascunho.itens.map((i) => i.produto)
  if (new Set(produtos).size !== produtos.length)
    salvar.push("Há produtos repetidos na proposta.")
  rascunho.itens.forEach((item, indice) => {
    const nome = itens[indice]?.descricao ?? item.produto
    const { erro } = lerQuantidade(item.texto)
    if (erro) salvar.push(nome + ": " + erro)
    const preco = lerPreco(item.preco ?? "")
    if (preco.erro) salvar.push(nome + ": " + preco.erro)
  })
  for (const item of itens) {
    if (!item.encontrado) {
      salvar.push(
        `Remova ${item.descricao}. O cadastro mudou ou o produto não está mais disponível nesta filial.`
      )
    }
  }
  const vistos = new Set<string>()
  for (const bloqueio of bloqueiosFornecedores(dados, rascunho, itens)) {
    if (!vistos.has(bloqueio.mensagem)) {
      vistos.add(bloqueio.mensagem)
      salvar.push(bloqueio.mensagem)
    }
  }

  const enviar = [...salvar]
  const semFornecedor = rascunho.itens.filter(
    (item, indice) =>
      fornecedorEfetivo(item, rascunho.fornecedor) === null &&
      // item que não existe na leitura já tem erro próprio em salvar
      Boolean(itens[indice]?.encontrado ?? true)
  )
  if (rascunho.itens.length && semFornecedor.length) {
    enviar.push(
      semFornecedor.length === 1
        ? "Indique um fornecedor para o item sem fornecedor (use o padrão ou escolha por linha)."
        : `Indique um fornecedor para ${semFornecedor.length} itens sem fornecedor (use o padrão ou escolha por linha).`
    )
  }
  const semPreco = rascunho.itens.filter(
    (item, indice) =>
      Boolean(itens[indice]?.encontrado ?? true) &&
      (item.preco ?? "").trim() === ""
  )
  if (rascunho.itens.length && semPreco.length) {
    enviar.push(
      semPreco.length === 1
        ? "Informe o preço de compra de 1 item."
        : `Informe o preço de compra de ${semPreco.length} itens.`
    )
  }
  if (!rascunho.previsao) enviar.push("Informe a previsão de entrega.")
  else if (rascunho.previsao < dados.hoje)
    enviar.push("A previsão não pode ser anterior a hoje.")
  if (resumo.exigeJustificativa && !rascunho.justificativa.trim())
    enviar.push(
      "Escreva a justificativa: há excesso ou limite, saldo ou a caminho indefinido."
    )
  return { salvar, enviar }
}

export function montarEntrada(
  rascunho: Rascunho,
  acao: Entrada["acao"],
  base?: { id: string; revisao: number }
): Entrada {
  return {
    ...(base ? { id: base.id, revisao: base.revisao } : {}),
    filial: rascunho.filial,
    fornecedor: rascunho.fornecedor,
    previsao: rascunho.previsao,
    parcial: rascunho.parcial,
    justificativa: rascunho.justificativa.trim(),
    // O cliente envia o id quando a linha foi escolhida explicitamente e
    // null quando herda o padrão; a flag fornecedorExplicito é derivada só no
    // servidor e nunca vai no corpo.
    itens: rascunho.itens.map((i) => ({
      produto: i.produto,
      quantidade: lerQuantidade(i.texto).valor ?? 0,
      fornecedor: i.fornecedor ?? null,
      precoCompra: lerPreco(i.preco ?? "").valor ?? null,
    })),
    acao,
  }
}

export function quantidadeInicial(posicao: Posicao | undefined) {
  const sugestao = posicao?.analise.sugestao
  return sugestao != null && sugestao > 0 ? textoQuantidade(sugestao) : ""
}

export type PropostaParaConversao = {
  id: string
  revisao: number
  status: "rascunho" | "pendente" | "aprovada" | "recusada"
  filial: string
  fornecedor: string | null
  previsao: string | null
  itens: {
    produto: string
    quantidade: number
    fornecedor?: string | null
    precoCompra?: number | null
  }[]
}

function itemParaConversao(
  p: Pick<PropostaParaConversao, "fornecedor">,
  item: PropostaParaConversao["itens"][number]
): PropostaConversao["itens"][number] {
  return {
    produto: item.produto,
    quantidade: item.quantidade,
    fornecedor: item.fornecedor ?? p.fornecedor ?? null,
    precoCompra:
      typeof item.precoCompra === "number" &&
      Number.isFinite(item.precoCompra) &&
      item.precoCompra > 0
        ? item.precoCompra
        : null,
  }
}

// Contrato com ordensUI (conversao.ts): somente leitura dos dados aprovados.
// Nunca envia quantidade editada, filial ou fornecedor escolhidos no navegador:
// tudo sai do snapshot da proposta.
export function propostaConversao(
  p: PropostaParaConversao
): PropostaConversao {
  return {
    id: p.id,
    revisao: p.revisao,
    filial: p.filial,
    fornecedor: p.fornecedor ?? null,
    previsao: p.previsao ?? null,
    itens: p.itens.map((item) => itemParaConversao(p, item)),
  }
}

// Só converte proposta aprovada, ainda sem OC vinculada, com itens e com
// fornecedor efetivo em todas as linhas.
export function podeConverter(
  p: Pick<PropostaParaConversao, "status" | "fornecedor" | "itens">,
  vinculadas: number
): boolean {
  if (p.status !== "aprovada" || vinculadas > 0) return false
  if (!p.itens.length) return false
  return p.itens.every((i) => Boolean(i.fornecedor ?? p.fornecedor))
}

// Executa o callback de conversão uma única vez. Devolve true se chamou.
export function executarConversao(
  p: PropostaParaConversao,
  vinculadas: number,
  onConverter: ((proposta: PropostaConversao) => void) | undefined,
  jaSolicitada: boolean
): boolean {
  if (!onConverter || jaSolicitada) return false
  if (!podeConverter(p, vinculadas)) return false
  onConverter(propostaConversao(p))
  return true
}
