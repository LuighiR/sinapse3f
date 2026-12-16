// Inteligência de fornecedores para a proposta: elegibilidade, histórico de
// OCs, último custo real, cobertura por item, prazo de oferta e ranking.
// Puro, sem React. Campos novos do painel são lidos de forma estrutural e
// opcional para funcionar antes e depois da atualização de modelo.ts.
// Ausência de dado nunca vira zero, custo ou prazo inventado.
import type { Ordem, Painel } from "./modelo.ts"

export type FornecedorVista = {
  id: string
  nome: string
  ativo?: boolean | null
}

export type OrdemVista = Pick<Ordem, "id" | "produto" | "fornecedor"> & {
  ordem?: string
  numero?: string
  filial?: string
  comprada?: string | null
  unidadeCompra?: string
  situacao?: string | null
  situacaoOrdem?: string | null
  // Novos campos opcionais do contrato (Painel.ordens).
  emissao?: string | null
  precoCompra?: string | null
  propostaId?: string | null
  previsaoGeral?: string | null
}

export type OfertaVista = {
  produto: string
  fornecedor: string
  prazoDias: number | null
}

export type FonteFornecedores = {
  fornecedores: FornecedorVista[]
  fornecedoresBloqueados?: { produto: string; fornecedor: string }[]
  ofertas?: OfertaVista[]
  ordens?: OrdemVista[]
}

// Situações de OC que contam como histórico real de fornecimento.
export const SITUACOES_HISTORICO = ["confirmada", "parcial", "recebida"] as const

export type MotivoBloqueio = "inexistente" | "inativo" | "vinculo_desativado"

// Fornecedor sem o campo ativo (ou com ativo nulo) permanece elegível.
export function fornecedorEstaAtivo(f: {
  id?: string
  nome?: string
  ativo?: boolean | null
}): boolean {
  return f.ativo !== false
}

export function fornecedoresAtivos<T extends FornecedorVista>(
  dados: { fornecedores: T[] }
): T[] {
  return (dados.fornecedores ?? []).filter((f) => fornecedorEstaAtivo(f))
}

export function motivoBloqueio(
  dados: FonteFornecedores,
  produto: string,
  fornecedorId: string
): MotivoBloqueio | null {
  const fornecedor = (dados.fornecedores ?? []).find(
    (f) => f.id === fornecedorId
  )
  if (!fornecedor) return "inexistente"
  if (!fornecedorEstaAtivo(fornecedor)) return "inativo"
  const desativado = (dados.fornecedoresBloqueados ?? []).some(
    (b) => b.produto === produto && b.fornecedor === fornecedorId
  )
  return desativado ? "vinculo_desativado" : null
}

export function ofertaDe(
  dados: Pick<FonteFornecedores, "ofertas">,
  produto: string,
  fornecedorId: string
): OfertaVista | null {
  return (
    (dados.ofertas ?? []).find(
      (o) => o.produto === produto && o.fornecedor === fornecedorId
    ) ?? null
  )
}

function situacaoHistorica(valor: string | null | undefined) {
  const texto = (valor ?? "").trim().toLowerCase()
  return (SITUACOES_HISTORICO as readonly string[]).includes(texto)
}

// Conta como histórico somente OC confirmada, parcial ou recebida. Quando o
// painel traz situação do item e da ordem, as duas precisam contar.
export function contaComoHistorico(o: {
  situacao?: string | null
  situacaoOrdem?: string | null
}): boolean {
  const campos = [o.situacaoOrdem, o.situacao].filter(
    (v): v is string => typeof v === "string" && v.trim() !== ""
  )
  return campos.length > 0 && campos.every(situacaoHistorica)
}

// Custo unitário real vindo do texto NUMERIC do painel. Zero, negativo,
// vazio ou inválido não é custo: vira null.
export function custoDeCompra(
  valor: string | number | null | undefined
): number | null {
  if (valor === null || valor === undefined || valor === "") return null
  const numero = typeof valor === "number" ? valor : Number(valor)
  return Number.isFinite(numero) && numero > 0 ? numero : null
}

const DATA_ISO = /^\d{4}-\d{2}-\d{2}/

// Emissão prevalece sobre a data de compra; aceita ISO com hora.
export function dataDaOrdem(o: {
  emissao?: string | null
  comprada?: string | null
}): string | null {
  for (const bruto of [o?.emissao, o?.comprada]) {
    const texto = typeof bruto === "string" ? bruto.trim() : ""
    if (DATA_ISO.test(texto)) return texto.slice(0, 10)
  }
  return null
}

export type UltimoCusto = {
  valor: number
  data: string | null
  unidade: string
  ordemId: string
  numero: string
  produto: string
  fornecedor: string
}

export function ordensHistoricasDoProduto(
  ordens: OrdemVista[] | undefined,
  produto: string,
  fornecedorId: string
): OrdemVista[] {
  return (ordens ?? []).filter(
    (o) =>
      o.produto === produto &&
      o.fornecedor === fornecedorId &&
      contaComoHistorico(o)
  )
}

export function temHistoricoNoProduto(
  ordens: OrdemVista[] | undefined,
  produto: string,
  fornecedorId: string
): boolean {
  return ordensHistoricasDoProduto(ordens, produto, fornecedorId).length > 0
}

// Último custo unitário real: OC confirmada/parcial/recebida mais recente do
// par produto+fornecedor que tenha preço de compra positivo. Respeita a
// unidade de compra registrada na OC (pode diferir da unidade de estoque).
export function ultimoCustoReal(
  ordens: OrdemVista[] | undefined,
  produto: string,
  fornecedorId: string
): UltimoCusto | null {
  let melhor: UltimoCusto | null = null
  for (const o of ordens ?? []) {
    if (o.produto !== produto || o.fornecedor !== fornecedorId) continue
    if (!contaComoHistorico(o)) continue
    const valor = custoDeCompra(o.precoCompra)
    if (valor === null) continue
    const data = dataDaOrdem(o)
    if (melhor && (data ?? "") <= (melhor.data ?? "")) continue
    melhor = {
      valor,
      data,
      unidade: (o.unidadeCompra ?? "").trim() || "sem unidade",
      ordemId: o.id,
      numero: o.numero ?? o.ordem ?? o.id,
      produto,
      fornecedor: fornecedorId,
    }
  }
  return melhor
}

export function ordensDaProposta(
  ordens: OrdemVista[] | undefined,
  propostaId: string
): OrdemVista[] {
  return (ordens ?? []).filter((o) => o.propostaId === propostaId)
}

// Prazo médio (dias) do produto na filial, de estoque_filial.prazo_medio_dias.
// É um dado do produto+filial, nunca do fornecedor.
export function prazoMedioProdutoFilial(
  estoque:
    | { produto: string; filial: string; analise?: { prazoMedio?: number | null } }[]
    | undefined,
  filial: string,
  produto: string
): number | null {
  const posicao = (estoque ?? []).find(
    (e) => e.filial === filial && e.produto === produto
  )
  const valor = posicao?.analise?.prazoMedio
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null
}

export type ResumoFornecedor = {
  id: string
  nome: string
  total: number
  cobertura: number
  porOferta: number
  porHistorico: number
  itensComOferta: string[]
  itensComHistorico: string[]
  itensDescobertos: string[]
  historico: boolean
  ultimoCusto: UltimoCusto | null
  prazoOferta: number | null
  ofertasComPrazo: number
  ofertasTotal: number
}

function prazoValido(valor: number | null | undefined): valor is number {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0
}

// Cobertura X de N de um fornecedor ativo: item coberto quando tem oferta
// ativa ou histórico de OC confirmada/parcial/recebida, sem vínculo
// explicitamente desativado. Item sem oferta nem histórico entra em
// itensDescobertos, mas o fornecedor continua no ranking.
export function resumirFornecedor(
  dados: FonteFornecedores,
  fornecedorId: string,
  produtos: string[]
): ResumoFornecedor | null {
  const fornecedor = (dados.fornecedores ?? []).find(
    (f) => f.id === fornecedorId
  )
  if (!fornecedor || !fornecedorEstaAtivo(fornecedor)) return null
  const unicos = [...new Set(produtos.filter(Boolean))]
  const itensComOferta: string[] = []
  const itensComHistorico: string[] = []
  const itensDescobertos: string[] = []
  let porHistorico = 0
  let ofertasComPrazo = 0
  let maiorPrazo = 0
  let ultimoCusto: UltimoCusto | null = null

  for (const produto of unicos) {
    const bloqueado = motivoBloqueio(dados, produto, fornecedorId) !== null
    const oferta = bloqueado ? null : ofertaDe(dados, produto, fornecedorId)
    const historico = bloqueado
      ? false
      : temHistoricoNoProduto(dados.ordens, produto, fornecedorId)
    if (oferta) {
      itensComOferta.push(produto)
      if (prazoValido(oferta.prazoDias)) {
        ofertasComPrazo++
        maiorPrazo = Math.max(maiorPrazo, oferta.prazoDias)
      }
    }
    if (historico) itensComHistorico.push(produto)
    if (oferta || historico) {
      if (!oferta && historico) porHistorico++
    } else {
      itensDescobertos.push(produto)
    }
    const custo = bloqueado
      ? null
      : ultimoCustoReal(dados.ordens, produto, fornecedorId)
    if (custo && (custo.data ?? "") > (ultimoCusto?.data ?? "")) {
      ultimoCusto = custo
    }
  }

  const porOferta = itensComOferta.length
  const ofertasTotal = porOferta
  return {
    id: fornecedor.id,
    nome: fornecedor.nome,
    total: unicos.length,
    cobertura: porOferta + porHistorico,
    porOferta,
    porHistorico,
    itensComOferta,
    itensComHistorico,
    itensDescobertos,
    historico: itensComHistorico.length > 0,
    ultimoCusto,
    prazoOferta:
      ofertasTotal > 0 && ofertasComPrazo === ofertasTotal ? maiorPrazo : null,
    ofertasComPrazo,
    ofertasTotal,
  }
}

// Todos os fornecedores ativos, sem esconder quem não tem oferta. Ordem:
// maior cobertura, depois quem tem histórico de compras, depois nome.
export function rankingFornecedores(
  dados: FonteFornecedores,
  produtos: string[]
): ResumoFornecedor[] {
  return (dados.fornecedores ?? [])
    .filter(fornecedorEstaAtivo)
    .map((f) => resumirFornecedor(dados, f.id, produtos))
    .filter((r): r is ResumoFornecedor => r !== null)
    .sort(
      (a, b) =>
        b.cobertura - a.cobertura ||
        Number(b.historico) - Number(a.historico) ||
        a.nome.localeCompare(b.nome, "pt-BR")
    )
}

// Rótulo curto para o seletor de fornecedor padrão.
export function rotuloFornecedor(r: ResumoFornecedor) {
  if (r.total === 0) return r.nome + " · sem itens na proposta"
  return (
    r.nome +
    " · cobre " +
    r.cobertura +
    " de " +
    r.total +
    (r.historico ? " · histórico de compras" : "")
  )
}

// Sugestão de fornecedor padrão ao abrir a simulação pela Reposição: só vem
// indicado quando um único fornecedor ativo tem oferta para todos os itens e
// nenhum item está sem oferta conhecida.
export function fornecedorSugerido(
  dados: FonteFornecedores,
  produtos: string[]
): string | null {
  const unicos = [...new Set(produtos.filter(Boolean))]
  if (!unicos.length) return null
  const ativos = fornecedoresAtivos(dados).map((f) => f.id)
  const todosTemOferta = unicos.every((produto) =>
    ativos.some((id) => ofertaDe(dados, produto, id) !== null)
  )
  if (!todosTemOferta) return null
  const candidatos = ativos.filter((id) =>
    unicos.every(
      (produto) =>
        motivoBloqueio(dados, produto, id) === null &&
        ofertaDe(dados, produto, id) !== null
    )
  )
  return candidatos.length === 1 ? candidatos[0] : null
}

// Tipagem de conveniência para o painel completo.
export type PainelComFornecedores = Painel & FonteFornecedores
