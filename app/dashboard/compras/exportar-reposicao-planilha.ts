// Montagem da planilha de reposição. Este módulo e o gravador OOXML só são
// carregados no clique (ver exportar-reposicao.ts); não há biblioteca externa.
import {
  escreverXlsx,
  limparTexto,
  type CelulaXlsx,
  type Estilo,
  type LivroXlsx,
} from "./exportar-reposicao-xlsx"
import { porId, resumo, type Painel, type Posicao } from "./modelo"
import {
  fisicoDe,
  grupoDe,
  numero,
  precoPrincipal,
  riscos,
  rotulos,
  situacoesCompra,
  type Situacao,
} from "./comercial"

type Tipo =
  | "texto"
  | "codigo"
  | "quantidade"
  | "dias"
  | "data"
  | "dataHora"
  | "inteiro"
  | "moeda"

export type Linha = {
  filial: string
  grupo: string | null
  codigo: string
  produto: string
  unidade: string
  situacao: string
  risco: string
  fisico: number | null
  reservado: number | null
  disponivel: number | null
  minimo: number | null
  maximo: number | null
  vendas30: number | null
  mediaDia: number | null
  cobertura: number | null
  diasFalta: number | null
  dataFalta: string | null
  prazoMedio: number | null
  pedirAte: string | null
  compra: string
  aCaminho: number | null
  proxima: string | null
  vencida: string | null
  atrasos: number
  sugestao: number | null
  excesso: number | null
  preco: number | null
  condicaoPreco: string | null
  origemPreco: string | null
  atualizado: string | null
  pendencias: string
}

export const colunas: {
  chave: keyof Linha
  titulo: string
  tipo: Tipo
  largura: number
}[] = [
  { chave: "filial", titulo: "Filial", tipo: "texto", largura: 16 },
  { chave: "grupo", titulo: "Grupo", tipo: "texto", largura: 18 },
  { chave: "codigo", titulo: "Código", tipo: "codigo", largura: 12 },
  { chave: "produto", titulo: "Produto", tipo: "texto", largura: 36 },
  { chave: "unidade", titulo: "Unidade", tipo: "texto", largura: 9 },
  { chave: "situacao", titulo: "Situação", tipo: "texto", largura: 15 },
  { chave: "risco", titulo: "Risco de falta", tipo: "texto", largura: 17 },
  { chave: "fisico", titulo: "Físico", tipo: "quantidade", largura: 11 },
  { chave: "reservado", titulo: "Reservado", tipo: "quantidade", largura: 11 },
  {
    chave: "disponivel",
    titulo: "Disponível",
    tipo: "quantidade",
    largura: 12,
  },
  { chave: "minimo", titulo: "Mínimo", tipo: "quantidade", largura: 11 },
  { chave: "maximo", titulo: "Máximo", tipo: "quantidade", largura: 11 },
  {
    chave: "vendas30",
    titulo: "Vendas 30 dias",
    tipo: "quantidade",
    largura: 13,
  },
  {
    chave: "mediaDia",
    titulo: "Média diária",
    tipo: "quantidade",
    largura: 12,
  },
  {
    chave: "cobertura",
    titulo: "Cobertura do saldo (dias)",
    tipo: "dias",
    largura: 14,
  },
  {
    chave: "diasFalta",
    titulo: "Dias até a falta com compras",
    tipo: "dias",
    largura: 15,
  },
  {
    chave: "dataFalta",
    titulo: "Data prevista da falta",
    tipo: "data",
    largura: 13,
  },
  {
    chave: "prazoMedio",
    titulo: "Prazo médio (dias)",
    tipo: "dias",
    largura: 12,
  },
  { chave: "pedirAte", titulo: "Pedir até", tipo: "data", largura: 12 },
  { chave: "compra", titulo: "Compra", tipo: "texto", largura: 14 },
  { chave: "aCaminho", titulo: "A caminho", tipo: "quantidade", largura: 12 },
  { chave: "proxima", titulo: "Próxima entrega", tipo: "data", largura: 13 },
  {
    chave: "vencida",
    titulo: "Entrega vencida desde",
    tipo: "data",
    largura: 13,
  },
  {
    chave: "atrasos",
    titulo: "Entregas atrasadas",
    tipo: "inteiro",
    largura: 11,
  },
  { chave: "sugestao", titulo: "Sugestão", tipo: "quantidade", largura: 12 },
  { chave: "excesso", titulo: "Excesso", tipo: "quantidade", largura: 11 },
  {
    chave: "preco",
    titulo: "Preço principal (R$)",
    tipo: "moeda",
    largura: 14,
  },
  {
    chave: "condicaoPreco",
    titulo: "Condição do preço",
    tipo: "texto",
    largura: 15,
  },
  {
    chave: "origemPreco",
    titulo: "Origem do preço",
    tipo: "texto",
    largura: 12,
  },
  {
    chave: "atualizado",
    titulo: "Saldo atualizado em",
    tipo: "dataHora",
    largura: 17,
  },
  { chave: "pendencias", titulo: "Pendências", tipo: "texto", largura: 44 },
]

const formatos: Record<Tipo, string | undefined> = {
  texto: "@",
  codigo: "@",
  quantidade: "#,##0.######",
  dias: "#,##0.0",
  data: "dd/mm/yyyy",
  dataHora: "dd/mm/yyyy hh:mm",
  inteiro: "0",
  moeda: '"R$" #,##0.00',
}

/**
 * Texto vindo do ERP: sem caracteres inválidos no XML (inclusive metade solta de
 * par substituto) e dentro do limite de 32.767 caracteres do Excel.
 */
export function textoSeguro(valor: string | null | undefined) {
  if (valor === null || valor === undefined) return null
  return limparTexto(String(valor))
}

function pendencias(p: Posicao, preco: number | null) {
  const a = p.analise
  return [
    p.saldo === null && "Saldo desconhecido",
    p.minimo === null && "Sem mínimo",
    a.semMaximo && p.estocado !== false && "Sem máximo",
    a.consumo30 === null && "Vendas desconhecidas",
    a.incompleta && "Previsão parcial",
    p.semData && "Entrega sem data",
    p.dadosIncompletos && "Dados incompletos",
    a.aCaminho === null && "Quantidade a caminho desconhecida",
    preco === null && "Sem preço",
  ]
    .filter(Boolean)
    .join("; ")
}

export function linhasReposicao(dados: Painel, posicoes: Posicao[]): Linha[] {
  const produtos = porId(dados.produtos)
  const filiais = porId(dados.filiais)
  const vistas = new Set<string>()
  const linhas: Linha[] = []
  for (const p of posicoes) {
    const chave = p.produto + "/" + p.filial
    if (vistas.has(chave)) continue
    vistas.add(chave)
    const produto = produtos.get(p.produto)
    const a = p.analise
    const preco = precoPrincipal(dados, p.produto, p.filial)
    linhas.push({
      filial: filiais.get(p.filial)?.nome ?? p.filial,
      grupo: grupoDe(produto),
      codigo: produto?.codigo ?? p.produto,
      produto: produto?.descricao ?? "Produto não encontrado no cadastro",
      unidade: produto?.unidade ?? "",
      situacao: rotulos[resumo(p) as Situacao] ?? "",
      risco: riscos[a.risco] ?? "",
      fisico: fisicoDe(p),
      reservado: numero(p.reservado),
      disponivel: numero(p.saldo),
      minimo: numero(p.minimo),
      maximo: a.semMaximo ? null : numero(p.maximo),
      vendas30: a.consumo30,
      mediaDia: a.mediaDia,
      cobertura: a.cobertura,
      diasFalta: a.dias,
      dataFalta: a.dataRuptura,
      prazoMedio: a.prazoMedio,
      pedirAte: a.pedirAte,
      compra: situacoesCompra[p.compra] ?? "",
      aCaminho: a.aCaminho,
      proxima: p.proxima,
      vencida: p.vencida,
      atrasos: p.atrasos,
      sugestao: a.sugestao,
      excesso: a.excesso,
      preco: preco?.valor ?? null,
      condicaoPreco: preco?.condicao ?? null,
      origemPreco: preco
        ? preco.origem === "filial"
          ? "Filial"
          : "Geral"
        : null,
      atualizado: p.atualizado ?? null,
      pendencias: pendencias(p, preco?.valor ?? null),
    })
  }
  return linhas
}

/** "AAAA-MM-DD" vira data do Excel sem deslocamento de fuso. */
function data(valor: string | null) {
  const m = valor?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null
}

const partes = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})
/** Instante ISO vira o horário de parede de São Paulo (o Excel não guarda fuso). */
export function horarioSaoPaulo(valor: string | Date | null) {
  if (!valor) return null
  const instante = valor instanceof Date ? valor : new Date(valor)
  if (Number.isNaN(instante.getTime())) return null
  const p = Object.fromEntries(
    partes.formatToParts(instante).map((x) => [x.type, x.value])
  )
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute))
}

function valor(tipo: Tipo, bruto: Linha[keyof Linha]) {
  if (bruto === null || bruto === undefined || bruto === "") return null
  switch (tipo) {
    case "texto":
    case "codigo":
      return textoSeguro(String(bruto))
    case "data":
      return data(String(bruto))
    case "dataHora":
      return horarioSaoPaulo(String(bruto))
    default:
      return typeof bruto === "number" && Number.isFinite(bruto) ? bruto : null
  }
}

export function nomeArquivo(dados: Painel) {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(dados.hoje) ? dados.hoje : "dados"
  return "reposicao-" + dia + ".xlsx"
}

const CABECALHO: Estilo = {
  formato: "@",
  negrito: true,
  corFonte: "FFFFFFFF",
  fundo: "FF27324A",
  bordaInferior: "FF0F172A",
  vertical: "center",
  quebra: true,
}

/** Livro com as abas "Reposição" e "Informações", no mesmo leiaute da versão anterior. */
export function montarPlanilha(
  dados: Painel,
  posicoes: Posicao[],
  agora = new Date()
): LivroXlsx {
  const linhas = linhasReposicao(dados, posicoes)
  const corpo = colunas.map(
    (c): Estilo => ({ formato: formatos[c.tipo], vertical: "top" })
  )

  const reposicao = {
    nome: "Reposição",
    colunas: colunas.map((c) => ({
      largura: c.largura,
      estilo: { formato: formatos[c.tipo] },
    })),
    linhas: [
      {
        altura: 32,
        celulas: colunas.map(
          (c): CelulaXlsx => ({ valor: c.titulo, estilo: CABECALHO })
        ),
      },
      ...linhas.map((linha) => ({
        // Valor direto: texto nunca vira fórmula nem link (só inlineStr).
        celulas: colunas.map(
          (c, j): CelulaXlsx => ({
            valor: valor(c.tipo, linha[c.chave]),
            estilo: corpo[j],
          })
        ),
      })),
    ],
    congelar: { colunas: 4, linhas: 1 },
    autofiltro: true,
    alturaPadrao: 18,
  }

  const referencia = data(dados.hoje)
  const linhasInfo: [string, string | Date | number | null, string?][] = [
    ["Relatório", "Reposição de estoque por filial"],
    [
      "Origem dos dados",
      dados.demo ? "Demonstração local" : "Somente leitura do ERP",
    ],
    ["Data de referência", referencia, "dd/mm/yyyy"],
    ["Gerado em (São Paulo)", horarioSaoPaulo(agora), "dd/mm/yyyy hh:mm"],
    ["Posições exportadas", linhas.length, "0"],
    [
      "Unidades",
      "Quantidades na unidade de estoque de cada produto. Não some linhas de unidades diferentes.",
    ],
    [
      "Células vazias",
      "Valor desconhecido ou não informado. Zero aparece como 0.",
    ],
    [
      "Preço principal",
      "Preço de venda em reais por unidade de estoque. O preço da filial prevalece sobre o geral. Não é custo.",
    ],
    [
      "Excesso",
      "Saldo mais pedidos menos o máximo, sem descontar vendas até a chegada. Vazio sem máximo válido.",
    ],
    ["Datas", "Fuso de São Paulo."],
  ]
  const informacoes = {
    nome: "Informações",
    colunas: [
      { largura: 30, estilo: { formato: "@" } },
      { largura: 90, estilo: { formato: "@" } },
    ],
    linhas: linhasInfo.map(([rotulo, conteudo, formato]) => ({
      celulas: [
        { valor: rotulo, estilo: { formato: "@", negrito: true } },
        {
          valor:
            typeof conteudo === "string" ? textoSeguro(conteudo) : conteudo,
          estilo: {
            formato: formato ?? "@",
            quebra: true,
            vertical: "top",
            horizontal: "left",
          },
        },
      ] satisfies CelulaXlsx[],
    })),
  }

  return {
    criador: "Sinapse Compras",
    criado: agora,
    abas: [reposicao, informacoes],
  }
}

/** Bytes do .xlsx com as posições recebidas, cada uma uma vez. */
export async function gerarXlsx(
  dados: Painel,
  posicoes: Posicao[],
  agora = new Date(),
  opcoes: { comprimir?: boolean } = {}
) {
  return escreverXlsx(montarPlanilha(dados, posicoes, agora), opcoes)
}
