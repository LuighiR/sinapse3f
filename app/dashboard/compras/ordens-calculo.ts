// Regras puras da aba Ordens: ordem simulada em lote, recebimento parcial,
// agrupamento por OC, detalhes e conversão de proposta aprovada.
// Nada aqui inventa custo, previsão ou total: ausente continua null.
import {
  normalizar,
  quantidade,
  type Ordem,
  type Painel,
  type Produto,
} from "./modelo.ts"
import type { PropostaConversao } from "./conversao.ts"

export const LIMITE_ITENS_ORDEM = 100
export const LIMITE_VALOR = 999_999_999
export const CASAS_DECIMAIS = 6
export const LIMITE_CONDICAO = 120

export type LeituraNumero = { valor: number | null; erro: string | null }

// Aceita "12,5", "1.234,5" e "1.500" (milhar), como a leitura de quantidades
// das propostas. Sem vírgula, um ponto seguido de 1, 2 ou mais de 3 dígitos
// vale como decimal ("0.5"). Vazio é ausente; inválido ou não positivo é erro.
export function lerDecimal(bruto: string): LeituraNumero {
  const texto = (bruto ?? "").trim()
  if (!texto) return { valor: null, erro: null }
  let normal: string
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(texto))
    normal = texto.replace(/\./g, "").replace(",", ".")
  else if (/^\d+(,\d+)?$/.test(texto)) normal = texto.replace(",", ".")
  else if (/^\d+\.\d+$/.test(texto)) normal = texto
  else return { valor: null, erro: "Use apenas números, com vírgula para decimais." }
  if ((normal.split(".")[1] ?? "").length > CASAS_DECIMAIS)
    return { valor: null, erro: "Use no máximo 6 casas decimais." }
  const valor = Number(normal)
  if (!Number.isFinite(valor) || valor <= 0)
    return { valor: null, erro: "O valor precisa ser maior que zero." }
  if (valor > LIMITE_VALOR)
    return { valor: null, erro: "O valor passa do limite permitido." }
  return { valor, erro: null }
}

export function textoDecimal(valor: number | null | undefined) {
  if (valor == null || !Number.isFinite(valor)) return ""
  return String(Number(valor.toFixed(CASAS_DECIMAIS))).replace(".", ",")
}

function arredondarCentavos(valor: number) {
  return Math.round((valor + Number.EPSILON) * 100) / 100
}

const moeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
})
export function formatarMoeda(valor: number) {
  return moeda.format(valor).replace(/\u00a0/g, " ")
}

export function subtotalLinha(quantidadeBruta: string, precoBruto: string) {
  const q = lerDecimal(quantidadeBruta)
  const p = lerDecimal(precoBruto)
  if (q.erro || p.erro || q.valor === null || p.valor === null) return null
  return arredondarCentavos(q.valor * p.valor)
}

export type ResumoValores = {
  // Soma apenas dos itens com preço válido; pode estar incompleta.
  somaConhecida: number
  comPreco: number
  totalItens: number
  completo: boolean
  // Só existe quando todos os itens têm preço e quantidade válidos.
  total: number | null
}

export function resumoValores(
  itens: readonly { quantidade: string; precoCompra: string }[]
): ResumoValores {
  let soma = 0
  let comPreco = 0
  for (const item of itens) {
    const subtotal = subtotalLinha(item.quantidade, item.precoCompra)
    if (subtotal !== null) {
      soma += subtotal
      comPreco++
    }
  }
  const totalItens = itens.length
  const completo = totalItens > 0 && comPreco === totalItens
  const somaConhecida = arredondarCentavos(soma)
  return {
    somaConhecida,
    comPreco,
    totalItens,
    completo,
    total: completo ? somaConhecida : null,
  }
}

export function textoResumoValores(resumo: ResumoValores) {
  if (!resumo.totalItens) return "Total indisponível — nenhum item informado."
  if (resumo.completo && resumo.total !== null)
    return "Total da ordem: " + formatarMoeda(resumo.total)
  if (resumo.comPreco === 0)
    return "Total indisponível — nenhum item tem preço informado."
  return (
    "Total parcial: " +
    formatarMoeda(resumo.somaConhecida) +
    " — " +
    resumo.comPreco +
    " de " +
    resumo.totalItens +
    " itens com preço. Itens sem preço não entram no total."
  )
}

function numeroTexto(valor: string | number | null | undefined) {
  if (valor == null || String(valor).trim() === "") return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

export function subtotalOrdem(item: {
  pedida: string | null | undefined
  precoCompra?: string | null
}) {
  const preco = numeroTexto(item.precoCompra)
  const qtd = numeroTexto(item.pedida)
  if (preco === null || preco <= 0 || qtd === null || qtd <= 0) return null
  return arredondarCentavos(preco * qtd)
}

export function resumoValoresOrdem(
  itens: readonly { pedida: string | null | undefined; precoCompra?: string | null }[]
): ResumoValores {
  let soma = 0
  let comPreco = 0
  for (const item of itens) {
    const subtotal = subtotalOrdem(item)
    if (subtotal !== null) {
      soma += subtotal
      comPreco++
    }
  }
  const totalItens = itens.length
  const completo = totalItens > 0 && comPreco === totalItens
  const somaConhecida = arredondarCentavos(soma)
  return {
    somaConhecida,
    comPreco,
    totalItens,
    completo,
    total: completo ? somaConhecida : null,
  }
}

export function textoResumoValoresOrdem(resumo: ResumoValores) {
  if (!resumo.totalItens) return "Sem itens."
  if (resumo.completo && resumo.total !== null)
    return "Total da ordem: " + formatarMoeda(resumo.total)
  if (resumo.comPreco === 0)
    return "Total indisponível — nenhum item tem preço informado."
  return (
    "Total parcial: " +
    formatarMoeda(resumo.somaConhecida) +
    " — " +
    resumo.comPreco +
    " de " +
    resumo.totalItens +
    " itens com preço. Itens sem preço não entram no total."
  )
}

export function dataISOValida(texto: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false
  const [ano, mes, dia] = texto.split("-").map(Number)
  const data = new Date(Date.UTC(ano, mes - 1, dia))
  return (
    data.getUTCFullYear() === ano &&
    data.getUTCMonth() === mes - 1 &&
    data.getUTCDate() === dia
  )
}

// ---------------------------------------------------------------------------
// Edição de linhas da ordem em lote

export type LinhaOrdem = {
  chave: string
  produto: string
  quantidade: string
  precoCompra: string
  data: string
}

export function linhaVazia(chave: string, produto = ""): LinhaOrdem {
  return { chave, produto, quantidade: "", precoCompra: "", data: "" }
}

// Troca de filial no editor de ordem: se houver produto escolhido ou qualquer
// valor já preenchido em alguma linha, a troca só acontece após confirmação
// explícita; cancelar mantém filial, itens, preços e datas intactos.
export function linhaTemDados(linha: LinhaOrdem): boolean {
  return Boolean(
    linha.produto ||
      (linha.quantidade ?? "").trim() ||
      (linha.precoCompra ?? "").trim() ||
      (linha.data ?? "").trim()
  )
}

export function precisaConfirmarTrocaFilial(
  linhas: readonly LinhaOrdem[]
): boolean {
  return linhas.some(linhaTemDados)
}

export type EstadoTrocaFilial = {
  filial: string
  linhas: LinhaOrdem[]
  // Filial escolhida aguardando confirmação; null quando não há pendência.
  pendente: string | null
}

export type AcaoTrocaFilial =
  | {
      tipo: "solicitar"
      filial: string
      disponiveis: readonly { id: string }[]
      chave: string
    }
  | { tipo: "confirmar"; disponiveis: readonly { id: string }[]; chave: string }
  | { tipo: "cancelar" }

export function reduzirTrocaFilial(
  estado: EstadoTrocaFilial,
  acao: AcaoTrocaFilial
): EstadoTrocaFilial {
  if (acao.tipo === "solicitar") {
    if (acao.filial === estado.filial) return estado
    if (precisaConfirmarTrocaFilial(estado.linhas))
      return { ...estado, pendente: acao.filial }
    return {
      filial: acao.filial,
      pendente: null,
      linhas: [linhaVazia(acao.chave, "")],
    }
  }
  if (acao.tipo === "confirmar") {
    if (estado.pendente === null) return estado
    return {
      filial: estado.pendente,
      pendente: null,
      linhas: [linhaVazia(acao.chave, "")],
    }
  }
  if (estado.pendente === null) return estado
  return { ...estado, pendente: null }
}

export function produtosDaFilial(
  dados: Pick<Painel, "estoque" | "produtos">,
  filial: string
): Produto[] {
  const ids = new Set(
    (dados.estoque ?? [])
      .filter((p) => p.filial === filial)
      .map((p) => p.produto)
  )
  return (dados.produtos ?? []).filter((p) => ids.has(p.id))
}

export function adicionarLinha(
  linhas: readonly LinhaOrdem[],
  chave: string,
  _disponiveis?: readonly { id: string }[]
): LinhaOrdem[] {
  return [...linhas, linhaVazia(chave, "")]
}

export function removerLinha(linhas: readonly LinhaOrdem[], chave: string) {
  if (linhas.length <= 1) return [...linhas]
  return linhas.filter((l) => l.chave !== chave)
}

export function atualizarLinha(
  linhas: readonly LinhaOrdem[],
  chave: string,
  campo: keyof Omit<LinhaOrdem, "chave">,
  valor: string
) {
  return linhas.map((l) => (l.chave === chave ? { ...l, [campo]: valor } : l))
}

export function fornecedorInativo(fornecedor: { ativo?: boolean | null }) {
  return fornecedor.ativo === false
}

export function vinculoBloqueado(
  dados: Pick<Painel, "fornecedoresBloqueados">,
  produto: string,
  fornecedor: string
) {
  return (dados.fornecedoresBloqueados ?? []).some(
    (b) => b.produto === produto && b.fornecedor === fornecedor
  )
}

export type EntradaOrdemLote = {
  filial: string
  fornecedor: string
  emissao: string
  data: string | null
  condicaoPagamento: string
  linhas: readonly LinhaOrdem[]
}

export type ItemOrdemLote = {
  produto: string
  quantidade: number
  precoCompra: number
  data: string | null
}

export type ComandoOrdemLote = {
  tipo: "ordemLote"
  filial: string
  fornecedor: string
  emissao: string
  data: string | null
  condicaoPagamento: string | null
  itens: ItemOrdemLote[]
}

export type ErroOrdem = {
  campo: "filial" | "fornecedor" | "emissao" | "data" | "condicao" | "itens"
  chave?: string
  mensagem: string
}

type DadosOrdem = Pick<
  Painel,
  | "filiais"
  | "fornecedores"
  | "fornecedoresBloqueados"
  | "estoque"
  | "produtos"
>

export function validarOrdemLote(
  dados: DadosOrdem,
  entrada: EntradaOrdemLote,
  hoje: string
): { comando: ComandoOrdemLote | null; erros: ErroOrdem[] } {
  const erros: ErroOrdem[] = []
  const filial = entrada.filial ?? ""
  if (!filial || !dados.filiais.some((f) => f.id === filial))
    erros.push({ campo: "filial", mensagem: "Selecione a filial." })

  const fornecedorId = entrada.fornecedor ?? ""
  const fornecedor = dados.fornecedores.find((f) => f.id === fornecedorId)
  if (!fornecedorId)
    erros.push({ campo: "fornecedor", mensagem: "Selecione o fornecedor." })
  else if (!fornecedor)
    erros.push({
      campo: "fornecedor",
      mensagem: "Fornecedor não encontrado na leitura atual.",
    })
  else if (fornecedorInativo(fornecedor))
    erros.push({
      campo: "fornecedor",
      mensagem: "Fornecedor inativo. Escolha um fornecedor ativo.",
    })

  const emissao = entrada.emissao ?? ""
  if (!emissao)
    erros.push({ campo: "emissao", mensagem: "Informe a emissão." })
  else if (!dataISOValida(emissao))
    erros.push({ campo: "emissao", mensagem: "Emissão inválida." })
  else if (hoje && emissao > hoje)
    erros.push({
      campo: "emissao",
      mensagem: "A emissão não pode ser uma data futura.",
    })
  const emissaoOk = dataISOValida(emissao) && (!hoje || emissao <= hoje)

  const dataGeral = entrada.data ? entrada.data : null
  if (dataGeral !== null) {
    if (!dataISOValida(dataGeral))
      erros.push({ campo: "data", mensagem: "Previsão geral inválida." })
    else if (emissaoOk && dataGeral < emissao)
      erros.push({
        campo: "data",
        mensagem: "A previsão geral não pode ser anterior à emissão.",
      })
  }

  const condicao = (entrada.condicaoPagamento ?? "").trim()
  if (condicao.length > LIMITE_CONDICAO)
    erros.push({
      campo: "condicao",
      mensagem: "Condição de pagamento com mais de 120 caracteres.",
    })

  const linhas = entrada.linhas ?? []
  if (linhas.length < 1)
    erros.push({ campo: "itens", mensagem: "Adicione ao menos um produto." })
  if (linhas.length > LIMITE_ITENS_ORDEM)
    erros.push({
      campo: "itens",
      mensagem: "Limite de 100 itens por ordem.",
    })

  const disponiveis = new Set(
    produtosDaFilial(dados, filial).map((p) => p.id)
  )
  const vistos = new Set<string>()
  const itens: ItemOrdemLote[] = []
  linhas.forEach((linha, indice) => {
    const rotulo = "Item " + (indice + 1)
    const push = (mensagem: string) =>
      erros.push({ campo: "itens", chave: linha.chave, mensagem: rotulo + " — " + mensagem })
    const produto = dados.produtos.find((p) => p.id === linha.produto)
    if (!linha.produto) push("Selecione o produto.")
    else if (!produto) push("Produto não encontrado na leitura atual.")
    else if (!disponiveis.has(linha.produto))
      push("Produto sem posição de estoque nesta filial.")
    if (linha.produto) {
      if (vistos.has(linha.produto))
        push("Produto repetido. Cada produto pode aparecer uma vez.")
      vistos.add(linha.produto)
    }
    if (
      fornecedorId &&
      linha.produto &&
      vinculoBloqueado(dados, linha.produto, fornecedorId)
    )
      push("Vínculo deste produto com o fornecedor está bloqueado.")

    const q = lerDecimal(linha.quantidade)
    if (q.erro) push("Quantidade: " + q.erro)
    else if ((linha.quantidade ?? "").trim() === "")
      push("Informe a quantidade.")

    const p = lerDecimal(linha.precoCompra)
    if (p.erro) push("Preço unitário: " + p.erro)
    else if ((linha.precoCompra ?? "").trim() === "")
      push("Informe o preço unitário.")

    const data = linha.data ? linha.data : null
    if (data !== null) {
      if (!dataISOValida(data)) push("Previsão inválida.")
      else if (emissaoOk && data < emissao)
        push("A previsão não pode ser anterior à emissão.")
    }

    if (!q.erro && q.valor !== null && !p.erro && p.valor !== null)
      itens.push({
        produto: linha.produto,
        quantidade: q.valor,
        precoCompra: p.valor,
        data,
      })
  })

  if (erros.length) return { comando: null, erros }
  return {
    comando: {
      tipo: "ordemLote",
      filial,
      fornecedor: fornecedorId,
      emissao,
      data: dataGeral,
      condicaoPagamento: condicao || null,
      itens,
    },
    erros: [],
  }
}

// ---------------------------------------------------------------------------
// Recebimento total ou parcial de uma parcela

export function lerRecebimento(
  bruto: string,
  parcela: string | null | undefined
): { quantidade: number | null; erro: string | null } {
  const texto = (bruto ?? "").trim()
  // Vazio mantém o comando antigo: baixa a parcela inteira.
  if (!texto) return { quantidade: null, erro: null }
  const lido = lerDecimal(texto)
  if (lido.erro || lido.valor === null)
    return { quantidade: null, erro: lido.erro }
  const total = numeroTexto(parcela)
  if (total === null || total <= 0)
    return {
      quantidade: null,
      erro: "Quantidade da parcela indisponível para recebimento parcial.",
    }
  if (lido.valor > total + 1e-9)
    return {
      quantidade: null,
      erro:
        "A quantidade não pode ser maior que a parcela (" +
        textoDecimal(total) +
        ").",
    }
  return { quantidade: lido.valor, erro: null }
}

export function comandoRecebimento(
  entrega: string,
  quantidade: number | null
): { tipo: "receber"; entrega: string; quantidade?: number } {
  return quantidade === null
    ? { tipo: "receber", entrega }
    : { tipo: "receber", entrega, quantidade }
}

// ---------------------------------------------------------------------------
// Agrupamento por OC, filtros e vínculo com proposta

export type GrupoOrdem = {
  id: string
  numero: string
  itens: Ordem[]
  base: Ordem
}

export function agruparOrdens(ordens: readonly Ordem[]): GrupoOrdem[] {
  const mapa = new Map<string, GrupoOrdem>()
  for (const item of ordens ?? []) {
    const chave = item.ordem
    const grupo = mapa.get(chave)
    if (grupo) grupo.itens.push(item)
    else
      mapa.set(chave, {
        id: chave,
        numero: item.numero,
        itens: [item],
        base: item,
      })
  }
  return [...mapa.values()]
}

export function ocsDaProposta(
  ordens: readonly Ordem[],
  propostaId: string | null | undefined
): GrupoOrdem[] {
  if (!propostaId) return []
  return agruparOrdens(ordens).filter((g) =>
    g.itens.some((item) => item.propostaId === propostaId)
  )
}

// Prop opcional onConverter entregue a Propostas somente em demonstração
// editável; em leitura ou produção o objeto vai vazio (a prop nem é passada).
export function propsConversaoProposta(
  dados: Pick<Painel, "demo" | "editavel">,
  abrir: (proposta: PropostaConversao) => void
): { onConverter?: (proposta: PropostaConversao) => void } {
  return dados.demo && dados.editavel ? { onConverter: abrir } : {}
}

export type FiltroOrdens = {
  filial: string
  situacao: string
  // IDs de produtos encontrados pela busca textual; null quando não há busca.
  encontrados: ReadonlySet<string> | null
  termo: string
  nomeFornecedor: (id: string | null) => string
}

// A busca devolve a OC inteira quando qualquer item, o número ou o fornecedor
// casa com o termo, para não mostrar totais parciais de uma OC filtrada.
export function filtrarOrdens(
  ordens: readonly Ordem[],
  filtro: FiltroOrdens
): Ordem[] {
  const termo = normalizar(filtro.termo ?? "")
  const resultado: Ordem[] = []
  for (const grupo of agruparOrdens(ordens)) {
    const base = grupo.base
    if (filtro.filial && base.filial !== filtro.filial) continue
    if (filtro.situacao && base.estado !== filtro.situacao) continue
    const produtoMatch =
      filtro.encontrados === null ||
      grupo.itens.some((i) => filtro.encontrados!.has(i.produto))
    const texto = normalizar(
      "OC " + grupo.numero + " " + filtro.nomeFornecedor(base.fornecedor)
    )
    const termoMatch = !termo || texto.includes(termo)
    if (produtoMatch || termoMatch) resultado.push(...grupo.itens)
  }
  return resultado
}

// Pendente resumido por unidade de compra. Com uma linha só, mantém o texto
// original ("100 kg"). Unidades diferentes nunca são somadas entre si.
export function resumoPendente(grupo: Pick<GrupoOrdem, "itens">) {
  const itens = grupo.itens ?? []
  if (itens.length === 1)
    return quantidade(itens[0].pendente, itens[0].unidadeCompra)
  const porUnidade = new Map<string, { total: number; unidade: string }>()
  for (const item of itens) {
    const n = numeroTexto(item.pendente)
    if (n === null || n <= 0) continue
    const unidade = item.unidadeCompra || ""
    const chave = unidade.trim().toLowerCase() || "sem unidade"
    const atual = porUnidade.get(chave)
    if (atual) atual.total += n
    else porUnidade.set(chave, { total: n, unidade })
  }
  if (!porUnidade.size) return "—"
  return [...porUnidade.values()]
    .map((u) => quantidade(u.total, u.unidade))
    .join(" · ")
}

// ---------------------------------------------------------------------------
// Conversão de proposta aprovada em ordens simuladas (uma OC por fornecedor)

export type ItemConversao = {
  produto: string
  descricao: string
  codigo: string
  unidade: string
  quantidade: number
  precoCompra: number | null
  fornecedor: string | null
  fornecedorNome: string
}

export type GrupoConversao = {
  chave: string
  fornecedor: string | null
  fornecedorNome: string
  itens: ItemConversao[]
}

type DadosConversao = Pick<
  Painel,
  "produtos" | "fornecedores" | "fornecedoresBloqueados" | "estoque" | "filiais"
>

// Preço negociado aprovado na proposta: só positivo e finito conta como
// aprovado; quando presente, é travado na conversão e prevalece sobre o campo.
export function precoAprovadoConversao(item: {
  precoCompra?: number | null
}): number | null {
  const preco = item.precoCompra
  return typeof preco === "number" && Number.isFinite(preco) && preco > 0
    ? preco
    : null
}

export function gruposConversao(
  proposta: PropostaConversao,
  dados: DadosConversao
): { grupos: GrupoConversao[]; problemas: string[] } {
  const problemas: string[] = []
  const produtos = new Map((dados.produtos ?? []).map((p) => [p.id, p]))
  const fornecedores = new Map(
    (dados.fornecedores ?? []).map((f) => [f.id, f])
  )
  const grupos = new Map<string, GrupoConversao>()
  const porProduto = new Map<string, string>()
  const filialNome =
    (dados.filiais ?? []).find((f) => f.id === proposta.filial)?.nome ??
    proposta.filial
  const posicoes = new Map(
    (dados.estoque ?? []).map((p) => [p.produto + "/" + p.filial, p])
  )

  for (const item of proposta.itens ?? []) {
    const fid = item.fornecedor ?? proposta.fornecedor ?? null
    const produto = produtos.get(item.produto)
    const rotulo = produto ? produto.descricao : "Produto #" + item.produto
    if (!produto)
      problemas.push(
        "Produto #" + item.produto + " não está na leitura atual do catálogo."
      )
    else {
      // Mesma trava da conversão na API: item não estocado (ou sem posição)
      // na filial da proposta impede o lote inteiro e é identificado pelo
      // código do produto, como na mensagem de domínio da API.
      const posicao = posicoes.get(item.produto + "/" + proposta.filial)
      if (!posicao)
        problemas.push(
          "Item sem posição na filial " +
            filialNome +
            " impede a conversão. Código do produto: " +
            produto.codigo +
            "."
        )
      else if (posicao.estocado === false)
        problemas.push(
          "Item não estocado na filial " +
            filialNome +
            " impede a conversão. Código do produto: " +
            produto.codigo +
            "."
        )
    }
    let fornecedorNome = "Sem fornecedor"
    if (!fid) {
      problemas.push(
        "Item " + rotulo + " sem fornecedor efetivo na proposta aprovada."
      )
    } else {
      const fornecedor = fornecedores.get(fid)
      if (!fornecedor)
        problemas.push(
          "Fornecedor #" + fid + " do item " + rotulo + " não foi encontrado na leitura atual."
        )
      else {
        fornecedorNome = fornecedor.nome
        if (fornecedorInativo(fornecedor))
          problemas.push(
            "Fornecedor " +
              fornecedor.nome +
              " está inativo e não pode receber nova ordem."
          )
      }
      if (produto && vinculoBloqueado(dados, item.produto, fid))
        problemas.push(
          "Vínculo de " + rotulo + " com " + fornecedorNome + " está bloqueado."
        )
    }
    const chave = fid ?? "__sem__"
    const anterior = porProduto.get(item.produto)
    if (anterior !== undefined) {
      if (anterior !== chave)
        problemas.push(
          "Produto " + rotulo + " aparece em fornecedores diferentes na proposta."
        )
      else problemas.push("Produto " + rotulo + " repetido na proposta.")
    }
    porProduto.set(item.produto, chave)

    let grupo = grupos.get(chave)
    if (!grupo) {
      grupo = { chave, fornecedor: fid, fornecedorNome, itens: [] }
      grupos.set(chave, grupo)
    }
    grupo.itens.push({
      produto: item.produto,
      descricao: produto?.descricao ?? "Produto não encontrado nesta leitura",
      codigo: produto?.codigo ?? "—",
      unidade: produto?.unidade ?? "",
      quantidade: item.quantidade,
      precoCompra: precoAprovadoConversao(item),
      fornecedor: fid,
      fornecedorNome,
    })
  }
  return { grupos: [...grupos.values()], problemas }
}

export type LinhaConversao = { precoCompra: string; data: string }
export type EstadoConversao = {
  emissao: string
  data: string
  condicaoPagamento: string
  linhas: Record<string, LinhaConversao>
}

export function estadoInicialConversao(
  proposta: PropostaConversao,
  hoje: string
): EstadoConversao {
  const linhas: Record<string, LinhaConversao> = {}
  for (const item of proposta.itens ?? []) {
    linhas[item.produto] = {
      precoCompra: textoDecimal(precoAprovadoConversao(item)),
      data: "",
    }
  }
  // Sugere a previsão aprovada só quando é uma data válida e não anterior à
  // emissão (hoje). Campo vazio continua significando previsão desconhecida.
  const previsao = proposta.previsao
  const sugestao =
    typeof previsao === "string" &&
    dataISOValida(previsao) &&
    (!hoje || previsao >= hoje)
      ? previsao
      : ""
  return {
    emissao: hoje,
    data: sugestao,
    condicaoPagamento: "",
    linhas,
  }
}

export type EntradaConversao = {
  proposta: PropostaConversao
  emissao: string
  data: string | null
  condicaoPagamento: string
  linhas: Record<string, { precoCompra: string; data: string }>
}

export type ItemConversaoEnvio = {
  produto: string
  precoCompra: number
  data: string | null
}

export type ComandoConversao = {
  tipo: "converterProposta"
  propostaId: string
  revisao: number
  emissao: string
  data: string | null
  condicaoPagamento: string | null
  itens: ItemConversaoEnvio[]
}

export type ErroConversao = {
  campo: "proposta" | "emissao" | "data" | "condicao" | "itens"
  produto?: string
  mensagem: string
}

export function validarConversao(
  dados: DadosConversao,
  entrada: EntradaConversao,
  hoje: string
): { comando: ComandoConversao | null; erros: ErroConversao[] } {
  const erros: ErroConversao[] = []
  const proposta = entrada.proposta
  const itensProposta = proposta?.itens ?? []
  if (!proposta?.id)
    erros.push({ campo: "proposta", mensagem: "Proposta inválida." })
  if (!itensProposta.length)
    erros.push({
      campo: "itens",
      mensagem: "A proposta não tem itens para converter.",
    })

  const { grupos, problemas } = gruposConversao(proposta, dados)
  for (const problema of problemas)
    erros.push({ campo: "proposta", mensagem: problema })

  const emissao = entrada.emissao ?? ""
  if (!emissao)
    erros.push({ campo: "emissao", mensagem: "Informe a emissão." })
  else if (!dataISOValida(emissao))
    erros.push({ campo: "emissao", mensagem: "Emissão inválida." })
  else if (hoje && emissao > hoje)
    erros.push({
      campo: "emissao",
      mensagem: "A emissão não pode ser uma data futura.",
    })
  const emissaoOk = dataISOValida(emissao) && (!hoje || emissao <= hoje)

  const dataGeral = entrada.data ? entrada.data : null
  if (dataGeral !== null) {
    if (!dataISOValida(dataGeral))
      erros.push({ campo: "data", mensagem: "Previsão geral inválida." })
    else if (emissaoOk && dataGeral < emissao)
      erros.push({
        campo: "data",
        mensagem: "A previsão geral não pode ser anterior à emissão.",
      })
  }

  const condicao = (entrada.condicaoPagamento ?? "").trim()
  if (condicao.length > LIMITE_CONDICAO)
    erros.push({
      campo: "condicao",
      mensagem: "Condição de pagamento com mais de 120 caracteres.",
    })

  const nomes = new Map<string, string>()
  for (const grupo of grupos)
    for (const item of grupo.itens)
      nomes.set(item.produto, item.descricao)

  const itens: ItemConversaoEnvio[] = itensProposta.map((item) => {
    const rotulo = nomes.get(item.produto) ?? "Produto #" + item.produto
    const linha = entrada.linhas?.[item.produto]
    // Preço negociado aprovado é travado: qualquer valor digitado no lugar é
    // ignorado e o preço da proposta prevalece. Sem preço aprovado, vale o
    // valor informado no editor (vazio = sem preço).
    const aprovado = precoAprovadoConversao(item)
    let precoValor: number | null = aprovado
    if (aprovado === null) {
      const preco = lerDecimal(linha?.precoCompra ?? "")
      if (preco.erro)
        erros.push({
          campo: "itens",
          produto: item.produto,
          mensagem: rotulo + " — Preço unitário: " + preco.erro,
        })
      else if ((linha?.precoCompra ?? "").trim() === "")
        erros.push({
          campo: "itens",
          produto: item.produto,
          mensagem: rotulo + " — Informe o preço unitário.",
        })
      precoValor = preco.valor
    }
    const data = linha?.data ? linha.data : null
    if (data !== null) {
      if (!dataISOValida(data))
        erros.push({
          campo: "itens",
          produto: item.produto,
          mensagem: rotulo + " — Previsão inválida.",
        })
      else if (emissaoOk && data < emissao)
        erros.push({
          campo: "itens",
          produto: item.produto,
          mensagem:
            rotulo + " — A previsão não pode ser anterior à emissão.",
        })
    }
    return { produto: item.produto, precoCompra: precoValor ?? 0, data }
  })

  if (erros.length) return { comando: null, erros }
  return {
    comando: {
      tipo: "converterProposta",
      propostaId: proposta.id,
      revisao: proposta.revisao,
      emissao,
      data: dataGeral,
      condicaoPagamento: condicao || null,
      itens,
    },
    erros: [],
  }
}
