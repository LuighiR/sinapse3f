// Gravador mínimo de OOXML (SpreadsheetML) para a exportação da reposição.
// Só produz o que a planilha usa: textos inline, números, datas como serial com
// máscara, estilos, larguras, painel congelado e autofiltro. Nunca grava fórmula,
// hiperlink, vínculo externo, macro ou tabela de strings compartilhadas.
import { zipar } from "./exportar-reposicao-zip"

export type Estilo = {
  formato?: string
  negrito?: boolean
  corFonte?: string
  fundo?: string
  bordaInferior?: string
  vertical?: "top" | "center"
  horizontal?: "left"
  quebra?: boolean
}
/** Date é lida como horário de parede em UTC (sem fuso), como o Excel guarda. */
export type Valor = string | number | Date | null | undefined
export type CelulaXlsx = { valor: Valor; estilo?: Estilo }
export type AbaXlsx = {
  nome: string
  colunas: { largura: number; estilo?: Estilo }[]
  linhas: { altura?: number; celulas: CelulaXlsx[] }[]
  congelar?: { colunas: number; linhas: number }
  autofiltro?: boolean
  alturaPadrao?: number
}
export type LivroXlsx = { criador: string; criado: Date; abas: AbaXlsx[] }

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const NS_REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const NS_PKG_REL =
  "http://schemas.openxmlformats.org/package/2006/relationships"
const FONTE = '<sz val="11"/><name val="Calibri"/><family val="2"/>'

// Caracteres de controle proibidos no XML 1.0 (mantém tab, LF e CR) e não-caracteres.
const INVALIDOS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g
// Par substituto válido fica; metade solta de um par é removida.
const SUBSTITUTOS = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g
export const LIMITE_TEXTO = 32767

/** Texto que pode ir para uma célula: sem caracteres inválidos em XML e no limite do Excel. */
export function limparTexto(valor: string) {
  return valor
    .replace(INVALIDOS, "")
    .slice(0, LIMITE_TEXTO)
    .replace(SUBSTITUTOS, (s) => (s.length === 2 ? s : ""))
}

function escaparXml(texto: string) {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/\r/g, "&#13;")
}

/**
 * Conteúdo de célula: o Excel decodifica `_xHHHH_` dentro de textos, então o
 * sublinhado inicial vira `_x005F_` para o texto do ERP aparecer literal.
 */
function textoCelula(texto: string) {
  return escaparXml(
    limparTexto(texto).replace(/_([xX][0-9A-Fa-f]{4}_)/g, "_x005F_$1")
  )
}

export function letraColuna(coluna: number) {
  let s = ""
  for (let n = coluna; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Data (horário de parede em UTC) para o serial do Excel no sistema 1900. */
export function serialExcel(data: Date) {
  const ms = data.getTime()
  return Number.isFinite(ms) ? ms / 86400000 + 25569 : null
}

const FORMATOS_NATIVOS: Record<string, number> = {
  General: 0,
  "0": 1,
  "0.00": 2,
  "#,##0": 3,
  "#,##0.00": 4,
  "@": 49,
}

function nomeAbaValido(nome: string) {
  return nome.length > 0 && nome.length <= 31 && !/[\\/?*[\]:]/.test(nome)
}

class Estilos {
  formatos = new Map<string, number>()
  fontes = ["<font>" + FONTE + "</font>"]
  fundos = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ]
  bordas = ["<border><left/><right/><top/><bottom/><diagonal/></border>"]
  xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']
  private indices = new Map<string, number>([["{}", 0]])

  private item(lista: string[], xml: string) {
    const i = lista.indexOf(xml)
    if (i >= 0) return i
    lista.push(xml)
    return lista.length - 1
  }

  indice(estilo: Estilo | undefined) {
    const chave = JSON.stringify(estilo ?? {})
    const pronto = this.indices.get(chave)
    if (pronto !== undefined) return pronto
    const e = estilo ?? {}
    let formato = 0
    if (e.formato !== undefined) {
      formato =
        FORMATOS_NATIVOS[e.formato] ??
        this.formatos.get(e.formato) ??
        164 + this.formatos.size
      if (formato >= 164) this.formatos.set(e.formato, formato)
    }
    const cor = e.corFonte ? '<color rgb="' + e.corFonte + '"/>' : ""
    const fonte =
      e.negrito || cor
        ? this.item(
            this.fontes,
            "<font>" + (e.negrito ? "<b/>" : "") + cor + FONTE + "</font>"
          )
        : 0
    const fundo = e.fundo
      ? this.item(
          this.fundos,
          '<fill><patternFill patternType="solid"><fgColor rgb="' +
            e.fundo +
            '"/><bgColor indexed="64"/></patternFill></fill>'
        )
      : 0
    const borda = e.bordaInferior
      ? this.item(
          this.bordas,
          '<border><left/><right/><top/><bottom style="thin"><color rgb="' +
            e.bordaInferior +
            '"/></bottom><diagonal/></border>'
        )
      : 0
    const alinhamento = [
      e.horizontal && 'horizontal="' + e.horizontal + '"',
      e.vertical && 'vertical="' + e.vertical + '"',
      e.quebra && 'wrapText="1"',
    ]
      .filter(Boolean)
      .join(" ")
    const xf =
      '<xf numFmtId="' +
      formato +
      '" fontId="' +
      fonte +
      '" fillId="' +
      fundo +
      '" borderId="' +
      borda +
      '" xfId="0"' +
      (formato ? ' applyNumberFormat="1"' : "") +
      (fonte ? ' applyFont="1"' : "") +
      (fundo ? ' applyFill="1"' : "") +
      (borda ? ' applyBorder="1"' : "") +
      (alinhamento
        ? ' applyAlignment="1"><alignment ' + alinhamento + "/></xf>"
        : "/>")
    const indice = this.item(this.xfs, xf)
    this.indices.set(chave, indice)
    return indice
  }

  xml() {
    const lista = (nome: string, itens: string[]) =>
      "<" +
      nome +
      ' count="' +
      itens.length +
      '">' +
      itens.join("") +
      "</" +
      nome +
      ">"
    const formatos = [...this.formatos].map(
      ([codigo, id]) =>
        '<numFmt numFmtId="' +
        id +
        '" formatCode="' +
        escaparXml(codigo) +
        '"/>'
    )
    return (
      XML +
      '<styleSheet xmlns="' +
      NS_MAIN +
      '">' +
      (formatos.length ? lista("numFmts", formatos) : "") +
      lista("fonts", this.fontes) +
      lista("fills", this.fundos) +
      lista("borders", this.bordas) +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      lista("cellXfs", this.xfs) +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '<dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>' +
      "</styleSheet>"
    )
  }
}

function celula(ref: string, c: CelulaXlsx, estilos: Estilos) {
  const s = estilos.indice(c.estilo)
  const attr = '<c r="' + ref + '"' + (s ? ' s="' + s + '"' : "")
  let valor = c.valor
  if (valor instanceof Date) valor = serialExcel(valor)
  if (typeof valor === "number" && Number.isFinite(valor))
    return attr + "><v>" + (Object.is(valor, -0) ? 0 : valor) + "</v></c>"
  if (typeof valor === "string" && valor !== "") {
    const texto = textoCelula(valor)
    if (texto)
      return (
        attr +
        ' t="inlineStr"><is><t xml:space="preserve">' +
        texto +
        "</t></is></c>"
      )
  }
  // Nulo, vazio ou número inválido: célula vazia, mantendo o formato da coluna.
  return attr + "/>"
}

/** Quantidade de colunas usadas, sem espalhar argumentos (listas grandes). */
function larguraAba(a: AbaXlsx) {
  return a.linhas.reduce(
    (maior, l) => Math.max(maior, l.celulas.length),
    Math.max(a.colunas.length, 1)
  )
}

function aba(a: AbaXlsx, estilos: Estilos, ativa: boolean) {
  const largura = larguraAba(a)
  const ultima = letraColuna(largura) + Math.max(a.linhas.length, 1)
  const dimensao = a.linhas.length ? "A1:" + ultima : "A1"
  const congelar =
    a.congelar && (a.congelar.colunas > 0 || a.congelar.linhas > 0)
  let vista =
    '<sheetView workbookViewId="0"' + (ativa ? ' tabSelected="1"' : "")
  if (congelar) {
    const { colunas, linhas } = a.congelar!
    const canto = letraColuna(colunas + 1) + (linhas + 1)
    const painel =
      colunas && linhas ? "bottomRight" : colunas ? "topRight" : "bottomLeft"
    vista +=
      "><pane" +
      (colunas ? ' xSplit="' + colunas + '"' : "") +
      (linhas ? ' ySplit="' + linhas + '"' : "") +
      ' topLeftCell="' +
      canto +
      '" activePane="' +
      painel +
      '" state="frozen"/>' +
      (colunas && linhas
        ? '<selection pane="topRight"/><selection pane="bottomLeft"/>'
        : "") +
      '<selection pane="' +
      painel +
      '" activeCell="' +
      canto +
      '" sqref="' +
      canto +
      '"/></sheetView>'
  } else vista += "/>"

  const colunas = a.colunas
    .map(
      (c, i) =>
        '<col min="' +
        (i + 1) +
        '" max="' +
        (i + 1) +
        '" width="' +
        c.largura +
        '"' +
        (c.estilo ? ' style="' + estilos.indice(c.estilo) + '"' : "") +
        ' customWidth="1"/>'
    )
    .join("")
  const linhas = a.linhas
    .map(
      (l, i) =>
        '<row r="' +
        (i + 1) +
        '"' +
        (l.altura ? ' ht="' + l.altura + '" customHeight="1"' : "") +
        ">" +
        l.celulas
          .map((c, j) => celula(letraColuna(j + 1) + (i + 1), c, estilos))
          .join("") +
        "</row>"
    )
    .join("")
  return (
    XML +
    '<worksheet xmlns="' +
    NS_MAIN +
    '" xmlns:r="' +
    NS_REL +
    '"><dimension ref="' +
    dimensao +
    '"/><sheetViews>' +
    vista +
    "</sheetViews>" +
    '<sheetFormatPr defaultRowHeight="' +
    (a.alturaPadrao ?? 15) +
    '"' +
    (a.alturaPadrao ? ' customHeight="1"' : "") +
    "/>" +
    (colunas ? "<cols>" + colunas + "</cols>" : "") +
    "<sheetData>" +
    linhas +
    "</sheetData>" +
    (a.autofiltro && a.linhas.length
      ? '<autoFilter ref="' + dimensao + '"/>'
      : "") +
    '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>' +
    "</worksheet>"
  )
}

function instante(data: Date) {
  const ms = data.getTime()
  return (Number.isFinite(ms) ? data : new Date(0))
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
}

/** Monta as partes OOXML do livro (sem compactar). Útil para inspeção em teste. */
export function partesXlsx(livro: LivroXlsx) {
  if (!livro.abas.length) throw new Error("Planilha sem abas.")
  const nomes = new Set<string>()
  for (const a of livro.abas) {
    if (!nomeAbaValido(a.nome) || nomes.has(a.nome.toLowerCase()))
      throw new Error("Nome de aba inválido: " + a.nome)
    nomes.add(a.nome.toLowerCase())
  }
  const estilos = new Estilos()
  const folhas = livro.abas.map((a, i) => aba(a, estilos, i === 0))
  const n = livro.abas.length
  const filtros = livro.abas
    .map((a, i) => {
      if (!a.autofiltro || !a.linhas.length) return ""
      const largura = larguraAba(a)
      return (
        '<definedName name="_xlnm._FilterDatabase" localSheetId="' +
        i +
        '" hidden="1">' +
        escaparXml("'" + a.nome.replace(/'/g, "''") + "'") +
        "!$A$1:$" +
        letraColuna(largura) +
        "$" +
        a.linhas.length +
        "</definedName>"
      )
    })
    .join("")
  const criado = instante(livro.criado)
  const criador = escaparXml(limparTexto(livro.criador))

  const partes: [string, string][] = [
    [
      "[Content_Types].xml",
      XML +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        livro.abas
          .map(
            (_, i) =>
              '<Override PartName="/xl/worksheets/sheet' +
              (i + 1) +
              '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
          )
          .join("") +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
        "</Types>",
    ],
    [
      "_rels/.rels",
      XML +
        '<Relationships xmlns="' +
        NS_PKG_REL +
        '">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
        "</Relationships>",
    ],
    [
      "docProps/core.xml",
      XML +
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        "<dc:creator>" +
        criador +
        "</dc:creator><cp:lastModifiedBy>" +
        criador +
        '</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">' +
        criado +
        '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' +
        criado +
        "</dcterms:modified></cp:coreProperties>",
    ],
    [
      "docProps/app.xml",
      XML +
        '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>' +
        criador +
        "</Application></Properties>",
    ],
    [
      "xl/workbook.xml",
      XML +
        '<workbook xmlns="' +
        NS_MAIN +
        '" xmlns:r="' +
        NS_REL +
        '"><workbookPr/><bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
        livro.abas
          .map(
            (a, i) =>
              '<sheet name="' +
              escaparXml(a.nome) +
              '" sheetId="' +
              (i + 1) +
              '" r:id="rId' +
              (i + 1) +
              '"/>'
          )
          .join("") +
        "</sheets>" +
        (filtros ? "<definedNames>" + filtros + "</definedNames>" : "") +
        "</workbook>",
    ],
    [
      "xl/_rels/workbook.xml.rels",
      XML +
        '<Relationships xmlns="' +
        NS_PKG_REL +
        '">' +
        livro.abas
          .map(
            (_, i) =>
              '<Relationship Id="rId' +
              (i + 1) +
              '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' +
              (i + 1) +
              '.xml"/>'
          )
          .join("") +
        '<Relationship Id="rId' +
        (n + 1) +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        "</Relationships>",
    ],
    // Estilos depois das folhas: os índices são criados ao gravar as células.
    ["xl/styles.xml", estilos.xml()],
    ...folhas.map((xml, i): [string, string] => [
      "xl/worksheets/sheet" + (i + 1) + ".xml",
      xml,
    ]),
  ]
  return partes
}

/** Gera o arquivo .xlsx (ZIP) a partir do livro. */
export async function escreverXlsx(
  livro: LivroXlsx,
  opcoes: { comprimir?: boolean } = {}
) {
  const codificador = new TextEncoder()
  return zipar(
    partesXlsx(livro).map(([nome, xml]) => ({
      nome,
      dados: codificador.encode(xml),
    })),
    { comprimir: opcoes.comprimir, quando: livro.criado }
  )
}
