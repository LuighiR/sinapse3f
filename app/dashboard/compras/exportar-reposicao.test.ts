// Executar na raiz do frontend: node --test app/dashboard/compras/exportar-reposicao.test.ts
// O XLSX é lido aqui sem biblioteca de planilha: ZIP pelo diretório central com
// CRC conferido, XML das partes por expressões estritas. Se houver um Python com
// openpyxl (variável OPENPYXL_PYTHON ou "python" no PATH), o mesmo arquivo também
// é aberto pelo openpyxl; sem ele, esse caso é pulado com aviso.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { register } from "node:module"
import { test } from "node:test"
import { crc32, inflateRawSync } from "node:zlib"

register("./teste-tsx.mjs", import.meta.url)

const { painel, posicao, MALICIOSO } = await import("./comercial.fixture.ts")
const planilha = await import("./exportar-reposicao-planilha.ts")
const { exportarReposicao } = await import("./exportar-reposicao.ts")

const AGORA = new Date("2026-12-13T15:04:00Z")
const TIPO_XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

// ---------- leitura independente do arquivo ----------

type Entrada = { nome: string; metodo: number; dados: Buffer }

function abrirZip(arquivo: Uint8Array) {
  const b = Buffer.from(arquivo)
  let fim = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--)
    if (b.readUInt32LE(i) === 0x06054b50) {
      fim = i
      break
    }
  assert.ok(fim >= 0, "fim do diretório central")
  const total = b.readUInt16LE(fim + 10)
  let p = b.readUInt32LE(fim + 16)
  const entradas = new Map<string, Entrada>()
  for (let n = 0; n < total; n++) {
    assert.equal(b.readUInt32LE(p), 0x02014b50, "entrada central")
    const flags = b.readUInt16LE(p + 8)
    const metodo = b.readUInt16LE(p + 10)
    const crc = b.readUInt32LE(p + 16)
    const comprimido = b.readUInt32LE(p + 20)
    const tamanho = b.readUInt32LE(p + 24)
    const lenNome = b.readUInt16LE(p + 28)
    const lenExtra = b.readUInt16LE(p + 30)
    const lenComentario = b.readUInt16LE(p + 32)
    const local = b.readUInt32LE(p + 42)
    const nome = b.toString("utf8", p + 46, p + 46 + lenNome)
    assert.equal(flags & 0x0009, 0, "sem criptografia nem descritor: " + nome)
    assert.ok(metodo === 0 || metodo === 8, "método " + metodo)
    assert.ok(!nome.startsWith("/") && !nome.includes(".."), "nome " + nome)
    assert.equal(b.readUInt32LE(local), 0x04034b50, "cabeçalho local")
    assert.equal(b.readUInt32LE(local + 14), crc, "CRC local = central")
    const inicio =
      local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28)
    const bruto = b.subarray(inicio, inicio + comprimido)
    const dados = metodo === 8 ? inflateRawSync(bruto) : Buffer.from(bruto)
    assert.equal(dados.length, tamanho, "tamanho " + nome)
    assert.equal(crc32(dados) >>> 0, crc, "CRC " + nome)
    assert.ok(!entradas.has(nome), "nome repetido " + nome)
    entradas.set(nome, { nome, metodo, dados })
    p += 46 + lenNome + lenExtra + lenComentario
  }
  return entradas
}

function desescapar(texto: string) {
  return texto
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCodePoint(parseInt(h, 16))
    )
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}
/** Como o Excel lê um texto: XML desescapado e depois `_xHHHH_` decodificado. */
function comoExcel(texto: string) {
  return desescapar(texto).replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) =>
    String.fromCharCode(parseInt(h, 16))
  )
}

function atributos(trecho: string) {
  const r: Record<string, string> = {}
  for (const m of trecho.matchAll(/([\w:]+)="([^"]*)"/g)) r[m[1]] = m[2]
  return r
}

type Celula = {
  ref: string
  t?: string
  s: number
  valor: string | number | null
  formula: boolean
}

function linhaColuna(ref: string) {
  const m = ref.match(/^([A-Z]+)(\d+)$/)!
  let coluna = 0
  for (const letra of m[1]) coluna = coluna * 26 + letra.charCodeAt(0) - 64
  return { linha: +m[2], coluna }
}
function letra(coluna: number) {
  let s = ""
  for (let n = coluna; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

function lerAba(xml: string) {
  const linhas = new Map<number, Record<string, string>>()
  const celulas = new Map<string, Celula>()
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const attr = atributos(r[1])
    linhas.set(+attr.r, attr)
    for (const c of (r[2] ?? "").matchAll(
      /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
    )) {
      const a = atributos(c[1])
      const corpo = c[2] ?? ""
      assert.equal(linhaColuna(a.r).linha, +attr.r, "célula na linha " + a.r)
      let valor: string | number | null = null
      if (a.t === "inlineStr") {
        const t = corpo.match(
          /^<is><t(?: xml:space="preserve")?>([\s\S]*)<\/t><\/is>$/
        )
        assert.ok(t, "texto inline " + a.r)
        valor = comoExcel(t[1])
      } else if (corpo) {
        const v = corpo.match(/^<v>([^<]*)<\/v>$/)
        assert.ok(v, "valor numérico " + a.r + ": " + corpo)
        valor = Number(v[1])
        assert.ok(Number.isFinite(valor), "número finito " + a.r)
      }
      celulas.set(a.r, {
        ref: a.r,
        t: a.t,
        s: a.s === undefined ? 0 : +a.s,
        valor,
        formula: /<f[\s>/]/.test(corpo),
      })
    }
  }
  return { xml, linhas, celulas }
}

function lerEstilos(xml: string) {
  const formatos = new Map<number, string>([
    [0, "General"],
    [1, "0"],
    [49, "@"],
  ])
  for (const m of xml.matchAll(
    /<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/g
  ))
    formatos.set(+m[1], desescapar(m[2]))
  const fontes = [...xml.matchAll(/<font>([\s\S]*?)<\/font>/g)].map((m) => m[1])
  const xfs = [
    ...xml
      .match(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/)![1]
      .matchAll(/<xf\b([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/g),
  ].map(
    (m): Record<string, string> => ({ ...atributos(m[1]), corpo: m[2] ?? "" })
  )
  return { formatos, fontes, xfs }
}

async function ler(
  dados = painel(),
  posicoes = dados.estoque,
  opcoes?: { comprimir?: boolean }
) {
  const arquivo = await planilha.gerarXlsx(dados, posicoes, AGORA, opcoes)
  const partes = abrirZip(arquivo)
  const texto = (nome: string) => {
    const parte = partes.get(nome)
    assert.ok(parte, "parte " + nome)
    return parte.dados.toString("utf8")
  }
  const estilos = lerEstilos(texto("xl/styles.xml"))
  const aba = lerAba(texto("xl/worksheets/sheet1.xml"))
  const info = lerAba(texto("xl/worksheets/sheet2.xml"))
  const celula = (folha: typeof aba, linha: number, coluna: number) =>
    folha.celulas.get(letra(coluna) + linha)
  const formato = (c: Celula | undefined) =>
    estilos.formatos.get(+(estilos.xfs[c?.s ?? 0].numFmtId ?? 0))
  return { arquivo, partes, texto, estilos, aba, info, celula, formato }
}

function coluna(titulo: string) {
  const indice = planilha.colunas.findIndex((c) => c.titulo === titulo)
  assert.ok(indice >= 0, titulo)
  return indice + 1
}

const serialParaData = (serial: number) =>
  new Date(Math.round((serial - 25569) * 86400000)).toISOString()

// ---------- casos ----------

test("cada posição filtrada vira uma linha, na ordem recebida, sem duplicar", () => {
  const dados = painel()
  const [a, b] = dados.estoque
  const linhas = planilha.linhasReposicao(dados, [b, a, b, { ...a }])
  assert.deepEqual(
    linhas.map((l) => l.filial + "/" + l.codigo),
    ["Bagé/000123", "Matriz/000123"]
  )
})

test("linhas mantêm nulos, preço principal e pendências", () => {
  const dados = painel()
  const linhas = planilha.linhasReposicao(dados, dados.estoque)
  const [matriz, bage, pelotas, chapa, malicioso] = linhas
  assert.equal(matriz.grupo, "Ferros e aços")
  assert.equal(matriz.preco, 10.5)
  assert.equal(matriz.origemPreco, "Geral")
  assert.equal(bage.preco, 9.9)
  assert.equal(bage.origemPreco, "Filial")
  assert.equal(bage.disponivel, 0)
  assert.equal(pelotas.disponivel, null)
  assert.equal(pelotas.maximo, null)
  assert.match(pelotas.pendencias, /Saldo desconhecido/)
  assert.match(pelotas.pendencias, /Sem máximo/)
  assert.match(pelotas.pendencias, /Entrega sem data/)
  assert.equal(chapa.preco, null)
  assert.match(chapa.pendencias, /Sem preço/)
  // Principal zero não é preço disponível (regra única da integração).
  assert.equal(malicioso.preco, null)
  assert.match(malicioso.pendencias, /Sem preço/)
  assert.equal(malicioso.produto, MALICIOSO)
})

test("contrato de 31 colunas preservado", () => {
  assert.equal(planilha.colunas.length, 31)
  assert.deepEqual(
    planilha.colunas.map((c) => c.chave),
    [
      "filial",
      "grupo",
      "codigo",
      "produto",
      "unidade",
      "situacao",
      "risco",
      "fisico",
      "reservado",
      "disponivel",
      "minimo",
      "maximo",
      "vendas30",
      "mediaDia",
      "cobertura",
      "diasFalta",
      "dataFalta",
      "prazoMedio",
      "pedirAte",
      "compra",
      "aCaminho",
      "proxima",
      "vencida",
      "atrasos",
      "sugestao",
      "excesso",
      "preco",
      "condicaoPreco",
      "origemPreco",
      "atualizado",
      "pendencias",
    ]
  )
})

test("gera XLSX real com cabeçalho, filtro, painéis congelados e tipos nativos", async () => {
  const { arquivo, partes, texto, aba, info, celula, formato, estilos } =
    await ler()
  assert.equal(
    Buffer.from(arquivo.subarray(0, 2)).toString(),
    "PK",
    "zip, não CSV"
  )
  assert.deepEqual([...partes.keys()].sort(), [
    "[Content_Types].xml",
    "_rels/.rels",
    "docProps/app.xml",
    "docProps/core.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/styles.xml",
    "xl/workbook.xml",
    "xl/worksheets/sheet1.xml",
    "xl/worksheets/sheet2.xml",
  ])
  for (const parte of partes.values()) {
    const xml = parte.dados.toString("utf8")
    assert.match(
      xml,
      /^<\?xml version="1\.0" encoding="UTF-8" standalone="yes"\?>\r?\n</
    )
    // Sem caracteres proibidos em XML 1.0 em nenhuma parte.
    assert.doesNotMatch(xml, /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/)
  }
  const tipos = texto("[Content_Types].xml")
  assert.match(
    tipos,
    /PartName="\/xl\/workbook\.xml" ContentType="application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet\.main\+xml"/
  )
  const livro = desescapar(texto("xl/workbook.xml"))
  assert.match(livro, /<sheet name="Reposição" sheetId="1" r:id="rId1"\/>/)
  assert.match(livro, /<sheet name="Informações" sheetId="2" r:id="rId2"\/>/)
  assert.match(
    livro,
    /<definedName name="_xlnm\._FilterDatabase" localSheetId="0" hidden="1">'Reposição'!\$A\$1:\$AE\$7<\/definedName>/
  )

  assert.equal(aba.linhas.size, 7)
  assert.equal(aba.linhas.get(1)!.ht, "32")
  assert.equal(aba.linhas.get(1)!.customHeight, "1")
  assert.equal(celula(aba, 1, 1)?.valor, "Filial")
  assert.equal(celula(aba, 1, coluna("Código"))?.valor, "Código")
  planilha.colunas.forEach((c, i) => {
    const cab = celula(aba, 1, i + 1)!
    assert.equal(cab.valor, c.titulo)
    const xf = estilos.xfs[cab.s]
    assert.match(estilos.fontes[+xf.fontId], /<b\/>/, "cabeçalho em negrito")
    assert.match(estilos.fontes[+xf.fontId], /<color rgb="FFFFFFFF"\/>/)
    assert.notEqual(xf.fillId, "0")
    assert.match(xf.corpo, /wrapText="1"/)
  })
  assert.match(aba.xml, /<autoFilter ref="A1:AE7"\/>/)
  assert.match(aba.xml, /<dimension ref="A1:AE7"\/>/)
  assert.match(
    aba.xml,
    /<pane xSplit="4" ySplit="1" topLeftCell="E2" activePane="bottomRight" state="frozen"\/>/
  )
  const larguras = [
    ...aba.xml.matchAll(/<col min="(\d+)" max="\d+" width="([\d.]+)"/g),
  ]
  assert.equal(larguras.length, 31)
  larguras.forEach((m, i) =>
    assert.equal(+m[2], planilha.colunas[i].largura, "largura " + i)
  )

  const codigo = celula(aba, 2, coluna("Código"))!
  assert.equal(codigo.t, "inlineStr")
  assert.equal(codigo.valor, "000123")
  assert.equal(formato(codigo), "@")

  const disponivel = celula(aba, 2, coluna("Disponível"))!
  assert.equal(disponivel.t, undefined, "número nativo")
  assert.equal(disponivel.valor, 53.24)
  assert.equal(formato(disponivel), "#,##0.######")
  assert.equal(celula(aba, 3, coluna("Disponível"))?.valor, 0, "zero é zero")
  const vazio = celula(aba, 4, coluna("Disponível"))
  assert.equal(vazio?.valor ?? null, null, "desconhecido fica vazio")
  assert.equal(vazio?.t, undefined)

  const falta = celula(aba, 2, coluna("Data prevista da falta"))!
  assert.equal(typeof falta.valor, "number", "data como serial")
  assert.equal(serialParaData(falta.valor as number).slice(0, 10), "2026-12-26")
  assert.equal(formato(falta), "dd/mm/yyyy")

  const preco = celula(aba, 2, coluna("Preço principal (R$)"))!
  assert.equal(preco.valor, 10.5)
  assert.equal(formato(preco), '"R$" #,##0.00')
  assert.equal(
    celula(aba, 5, coluna("Preço principal (R$)"))?.valor ?? null,
    null
  )
  assert.equal(formato(celula(aba, 2, coluna("Entregas atrasadas"))), "0")
  assert.equal(
    formato(celula(aba, 2, coluna("Cobertura do saldo (dias)"))),
    "#,##0.0"
  )

  const textos = [...info.celulas.values()].map((c) => String(c.valor))
  assert.ok(textos.some((t) => t.includes("Demonstração")))
  assert.ok(textos.some((t) => t.includes("unidade de estoque")))
  assert.equal(celula(info, 5, 2)?.valor, 6, "posições exportadas")
  const gerado = celula(info, 4, 2)!
  assert.equal(formato(gerado), "dd/mm/yyyy hh:mm")
  assert.equal(
    serialParaData(gerado.valor as number),
    "2026-12-13T12:04:00.000Z",
    "parede de São Paulo"
  )
  assert.equal(
    serialParaData(celula(info, 3, 2)!.valor as number).slice(0, 10),
    "2026-12-13"
  )
  assert.match(
    texto("docProps/core.xml"),
    /<dc:creator>Sinapse Compras<\/dc:creator>/
  )
  assert.match(
    texto("docProps/core.xml"),
    /<dcterms:created xsi:type="dcterms:W3CDTF">2026-12-13T15:04:00Z<\/dcterms:created>/
  )
})

test("texto não confiável continua texto literal, sem fórmula nem link", async () => {
  const { aba, partes, celula, texto } = await ler()
  const linha = 6
  const produto = celula(aba, linha, coluna("Produto"))!
  assert.equal(produto.t, "inlineStr")
  assert.equal(produto.valor, MALICIOSO)
  assert.equal(celula(aba, linha, coluna("Código"))?.valor, "+99")
  assert.equal(celula(aba, linha, coluna("Código"))?.t, "inlineStr")
  assert.equal(celula(aba, linha, coluna("Grupo"))?.valor, "@grupo")
  for (const c of aba.celulas.values()) {
    assert.equal(c.formula, false, "sem fórmula em " + c.ref)
    assert.ok(c.t === undefined || c.t === "inlineStr", "tipo " + c.t)
  }
  for (const parte of partes.values()) {
    const xml = parte.dados.toString("utf8")
    assert.doesNotMatch(
      xml,
      /<f[\s>/]|<hyperlink|externalLink|TargetMode="External"|<sharedStrings|vbaProject/
    )
  }
  assert.doesNotMatch(texto("[Content_Types].xml"), /macroEnabled|externalLink/)
  // URLs só como namespaces e tipos de relação do OOXML, nunca como destino.
  const permitidos =
    /^http:\/\/(schemas\.openxmlformats\.org\/|purl\.org\/dc\/|www\.w3\.org\/2001\/XMLSchema-instance$)/
  for (const parte of partes.values())
    for (const m of parte.dados.toString("utf8").matchAll(/="(https?:[^"]*)"/g))
      assert.match(m[1], permitidos, parte.nome)
  for (const m of texto("_rels/.rels").matchAll(/Target="([^"]*)"/g))
    assert.match(m[1], /^(xl|docProps)\/[\w./]+\.xml$/)
  for (const m of texto("xl/_rels/workbook.xml.rels").matchAll(
    /Target="([^"]*)"/g
  ))
    assert.match(m[1], /^(worksheets\/sheet\d+|styles)\.xml$/)
})

test("escapa XML, preserva `_xHHHH_` literal e remove caracteres inválidos", async () => {
  const dados = painel()
  const [base] = dados.estoque
  const nomes = [
    "Aço <ASTM> & \"liga\" 'A'",
    "_x0041_ e _X0042_ ficam literais",
    "linha1\nlinha2\r\nfim\ttab",
    "ctrl\u0000\u0007\u001Fok￾￿",
    "par 😀 ok, solto \uD800 e \uDC00 fora",
  ]
  dados.produtos = dados.produtos.map((p) =>
    p.id === base.produto ? { ...p, descricao: nomes.join(" | ") } : p
  )
  const { aba, celula } = await ler(dados, [base])
  assert.equal(
    celula(aba, 2, coluna("Produto"))?.valor,
    [
      "Aço <ASTM> & \"liga\" 'A'",
      "_x0041_ e _X0042_ ficam literais",
      "linha1\nlinha2\r\nfim\ttab",
      "ctrlok",
      "par 😀 ok, solto  e  fora",
    ].join(" | ")
  )
})

test("remove caracteres de controle inválidos no XML e limita o tamanho", () => {
  assert.equal(planilha.textoSeguro("a\u0000b\u0007c\td"), "abc\td")
  assert.equal(planilha.textoSeguro("x".repeat(40000))?.length, 32767)
  assert.equal(planilha.textoSeguro(null), null)
  assert.equal(planilha.textoSeguro("a\uD800b\uDFFFc😀"), "abc😀")
  // Corte no limite não deixa metade de um par substituto.
  const corte = planilha.textoSeguro("x".repeat(32766) + "😀")!
  assert.equal(corte, "x".repeat(32766))
})

test("gravação sem compressão também é um XLSX válido e idêntico no conteúdo", async () => {
  const comprimido = await ler(painel(), undefined, { comprimir: true })
  const guardado = await ler(painel(), undefined, { comprimir: false })
  assert.ok([...guardado.partes.values()].every((p) => p.metodo === 0))
  assert.ok([...comprimido.partes.values()].some((p) => p.metodo === 8))
  assert.ok(comprimido.arquivo.length < guardado.arquivo.length)
  for (const [nome, parte] of comprimido.partes)
    assert.ok(parte.dados.equals(guardado.partes.get(nome)!.dados), nome)
})

test("sem CompressionStream o arquivo é gravado sem compressão", async () => {
  const global = globalThis as { CompressionStream?: unknown }
  const original = global.CompressionStream
  delete global.CompressionStream
  try {
    const { partes } = await ler()
    assert.ok([...partes.values()].every((p) => p.metodo === 0))
  } finally {
    global.CompressionStream = original
  }
})

test("exportação não depende de exceljs nem carrega a planilha antes do clique", () => {
  const pasta = new URL(".", import.meta.url)
  const fonte = (nome: string) => readFileSync(new URL(nome, pasta), "utf8")
  for (const nome of [
    "exportar-reposicao.ts",
    "exportar-reposicao-planilha.ts",
    "exportar-reposicao-xlsx.ts",
    "exportar-reposicao-zip.ts",
  ]) {
    assert.doesNotMatch(
      fonte(nome),
      /exceljs|fflate|\bfetch\(|XMLHttpRequest|sendBeacon/i,
      nome
    )
    // Nenhuma importação fora da própria pasta.
    for (const m of fonte(nome).matchAll(
      /from\s+"([^"]+)"|import\("([^"]+)"\)/g
    ))
      assert.match(m[1] ?? m[2], /^\.\//, nome + " importa " + (m[1] ?? m[2]))
  }
  // Só importações de tipo são estáticas; o módulo da planilha vem no clique.
  assert.doesNotMatch(
    fonte("exportar-reposicao.ts"),
    /^import\s+(?!type\b)[^\n]*from\s+"\.\/exportar-reposicao-planilha"/m
  )
  assert.match(
    fonte("exportar-reposicao.ts"),
    /await import\("\.\/exportar-reposicao-planilha"\)/
  )
  const pacote = JSON.parse(
    readFileSync(new URL("../../../package.json", pasta), "utf8")
  )
  assert.equal(pacote.dependencies.exceljs, undefined)
})

test("openpyxl abre o arquivo com os mesmos tipos e valores", async (t) => {
  const python = process.env.OPENPYXL_PYTHON || "python"
  const sonda = spawnSync(python, ["-c", "import openpyxl"], {
    encoding: "utf8",
  })
  if (sonda.status !== 0) {
    t.skip("openpyxl indisponível neste ambiente")
    return
  }
  const dados = painel()
  const arquivo = await planilha.gerarXlsx(dados, dados.estoque, AGORA)
  const script = `
import io, json, sys, warnings
import openpyxl
warnings.simplefilter("error")
wb = openpyxl.load_workbook(io.BytesIO(sys.stdin.buffer.read()))
ws = wb["Reposição"]
info = wb["Informações"]
def cel(c):
    v = c.value
    if hasattr(v, "isoformat"): v = v.isoformat()
    return {"v": v, "t": c.data_type, "fmt": c.number_format}
saida = {
  "abas": wb.sheetnames,
  "dim": ws.dimensions,
  "filtro": ws.auto_filter.ref,
  "freeze": ws.freeze_panes,
  "linhas": ws.max_row, "colunas": ws.max_column,
  "cab": [c.value for c in ws[1]],
  "negrito": all(c.font.b for c in ws[1]),
  "altura": ws.row_dimensions[1].height,
  "largura": ws.column_dimensions["D"].width,
  "celulas": {k: cel(ws[k]) for k in ["C2", "J2", "J3", "J4", "Q2", "AA2", "AA5", "D6", "C6", "B6", "AD2", "X2"]},
  "info": [[cel(c) for c in r] for r in info.iter_rows()],
  "formulas": sum(1 for r in ws.iter_rows() for c in r if c.data_type == "f"),
  "links": sum(1 for r in ws.iter_rows() for c in r if c.hyperlink),
  "criador": wb.properties.creator,
}
sys.stdout.buffer.write(json.dumps(saida, ensure_ascii=False).encode("utf-8"))
`
  const r = spawnSync(python, ["-c", script], {
    input: Buffer.from(arquivo),
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    maxBuffer: 1 << 24,
  })
  assert.equal(r.status, 0, r.stderr?.toString())
  const o = JSON.parse(r.stdout.toString("utf8"))
  assert.deepEqual(o.abas, ["Reposição", "Informações"])
  assert.equal(o.dim, "A1:AE7")
  assert.equal(o.filtro, "A1:AE7")
  assert.equal(o.freeze, "E2")
  assert.equal(o.linhas, 7)
  assert.equal(o.colunas, 31)
  assert.deepEqual(
    o.cab,
    planilha.colunas.map((c) => c.titulo)
  )
  assert.equal(o.negrito, true)
  assert.equal(o.altura, 32)
  assert.equal(o.largura, 36)
  const c = o.celulas
  assert.deepEqual(c.C2, { v: "000123", t: "s", fmt: "@" })
  assert.deepEqual(c.J2, { v: 53.24, t: "n", fmt: "#,##0.######" })
  assert.equal(c.J3.v, 0)
  assert.equal(c.J4.v, null)
  assert.deepEqual(c.Q2, {
    v: "2026-12-26T00:00:00",
    t: "d",
    fmt: "dd/mm/yyyy",
  })
  assert.deepEqual(c.AA2, { v: 10.5, t: "n", fmt: '"R$" #,##0.00' })
  assert.equal(c.AA5.v, null)
  assert.deepEqual(c.D6, { v: MALICIOSO, t: "s", fmt: "@" })
  assert.equal(c.C6.v, "+99")
  assert.equal(c.B6.v, "@grupo")
  assert.equal(c.AD2.fmt, "dd/mm/yyyy hh:mm")
  assert.equal(c.AD2.t, "d")
  assert.equal(c.X2.fmt, "0")
  assert.equal(o.formulas, 0)
  assert.equal(o.links, 0)
  assert.equal(o.criador, "Sinapse Compras")
  assert.equal(o.info[3][1].v, "2026-12-13T12:04:00")
  assert.equal(o.info[4][1].v, 6)
})

test("exportarReposicao gera no clique e baixa um .xlsx", async () => {
  const dados = painel()
  const baixados: { nome: string; tipo: string; arquivo: Uint8Array }[] = []
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL
  let blob: Blob | null = null
  URL.createObjectURL = (b: Blob) => {
    blob = b
    return "blob:teste"
  }
  URL.revokeObjectURL = () => {}
  const ancora = {
    href: "",
    download: "",
    rel: "",
    style: {} as Record<string, string>,
    click() {
      baixados.push({
        nome: this.download,
        tipo: blob!.type,
        arquivo: new Uint8Array(),
      })
    },
    remove() {},
  }
  const global = globalThis as unknown as { document?: unknown }
  global.document = {
    createElement: () => ancora,
    body: { append: () => {} },
  }
  try {
    await exportarReposicao(dados, dados.estoque)
    baixados[0].arquivo = new Uint8Array(await blob!.arrayBuffer())
  } finally {
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
    delete global.document
  }
  assert.equal(baixados.length, 1)
  assert.equal(baixados[0].nome, "reposicao-2026-12-13.xlsx")
  assert.equal(baixados[0].tipo, TIPO_XLSX)
  assert.equal(ancora.href, "blob:teste")
  const partes = abrirZip(baixados[0].arquivo)
  const aba = lerAba(
    partes.get("xl/worksheets/sheet1.xml")!.dados.toString("utf8")
  )
  assert.equal(aba.linhas.size, dados.estoque.length + 1, "seleção exata")
  await assert.rejects(exportarReposicao(dados, []), /Nenhuma posição/)
})

test("posição de produto ausente do cadastro não quebra a exportação", async () => {
  const dados = painel()
  const orfa = posicao({ produto: "px", filial: "f9", saldo: "2" })
  const [linha] = planilha.linhasReposicao(dados, [orfa])
  assert.equal(linha.codigo, "px")
  assert.equal(linha.filial, "f9")
  assert.equal(linha.unidade, "")
  const { aba, celula } = await ler(dados, [orfa])
  assert.equal(aba.linhas.size, 2)
  assert.equal(celula(aba, 2, coluna("Unidade"))?.valor ?? null, null)
})
