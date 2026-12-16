// ZIP mínimo para o XLSX da reposição, sem dependências. Grava as entradas com
// deflate pelo CompressionStream nativo do navegador quando ele existe; se não
// existir ou falhar, grava sem compressão (método 0), que todo leitor aceita.
// Sem ZIP64: o limite de 4 GiB por arquivo está muito acima de uma planilha.

export type EntradaZip = { nome: string; dados: Uint8Array }

let tabela: Uint32Array | null = null
function tabelaCrc() {
  if (tabela) return tabela
  tabela = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tabela[n] = c >>> 0
  }
  return tabela
}

/** CRC-32 (IEEE 802.3), o mesmo usado pelo formato ZIP. */
export function crc32(dados: Uint8Array) {
  const t = tabelaCrc()
  let c = 0xffffffff
  for (let i = 0; i < dados.length; i++)
    c = t[(c ^ dados[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function deflate(dados: Uint8Array): Promise<Uint8Array | null> {
  const Construtor = (
    globalThis as { CompressionStream?: typeof CompressionStream }
  ).CompressionStream
  if (typeof Construtor !== "function") return null
  try {
    const fluxo = new Blob([dados as BlobPart])
      .stream()
      .pipeThrough(new Construtor("deflate-raw"))
    return new Uint8Array(await new Response(fluxo).arrayBuffer())
  } catch {
    return null
  }
}

/** Data e hora no formato MS-DOS a partir dos campos UTC (o ZIP não guarda fuso). */
function dataDos(quando: Date) {
  const ano = Math.min(Math.max(quando.getUTCFullYear(), 1980), 2107)
  return {
    hora:
      (quando.getUTCHours() << 11) |
      (quando.getUTCMinutes() << 5) |
      Math.floor(quando.getUTCSeconds() / 2),
    dia:
      ((ano - 1980) << 9) |
      ((quando.getUTCMonth() + 1) << 5) |
      quando.getUTCDate(),
  }
}

export async function zipar(
  entradas: EntradaZip[],
  opcoes: { comprimir?: boolean; quando?: Date } = {}
): Promise<Uint8Array> {
  const comprimir = opcoes.comprimir ?? true
  const { hora, dia } = dataDos(opcoes.quando ?? new Date(Date.UTC(1980, 0, 1)))
  const codificador = new TextEncoder()
  const locais: Uint8Array[] = []
  const centrais: Uint8Array[] = []
  const nomes = new Set<string>()
  let deslocamento = 0

  for (const entrada of entradas) {
    if (
      !entrada.nome ||
      entrada.nome.startsWith("/") ||
      entrada.nome.includes("\\") ||
      entrada.nome.split("/").includes("..") ||
      nomes.has(entrada.nome)
    )
      throw new Error("Nome inválido no ZIP: " + entrada.nome)
    nomes.add(entrada.nome)
    const nome = codificador.encode(entrada.nome)
    const crc = crc32(entrada.dados)
    const comprimido = comprimir ? await deflate(entrada.dados) : null
    // Deflate só vale quando diminui; senão grava o original.
    const usarDeflate =
      comprimido !== null && comprimido.length < entrada.dados.length
    const corpo = usarDeflate ? comprimido : entrada.dados
    const metodo = usarDeflate ? 8 : 0
    // Bit 11: nome em UTF-8.
    const flags = 0x0800

    const local = new Uint8Array(30 + nome.length)
    const l = new DataView(local.buffer)
    l.setUint32(0, 0x04034b50, true)
    l.setUint16(4, 20, true)
    l.setUint16(6, flags, true)
    l.setUint16(8, metodo, true)
    l.setUint16(10, hora, true)
    l.setUint16(12, dia, true)
    l.setUint32(14, crc, true)
    l.setUint32(18, corpo.length, true)
    l.setUint32(22, entrada.dados.length, true)
    l.setUint16(26, nome.length, true)
    l.setUint16(28, 0, true)
    local.set(nome, 30)

    const central = new Uint8Array(46 + nome.length)
    const c = new DataView(central.buffer)
    c.setUint32(0, 0x02014b50, true)
    c.setUint16(4, 20, true)
    c.setUint16(6, 20, true)
    c.setUint16(8, flags, true)
    c.setUint16(10, metodo, true)
    c.setUint16(12, hora, true)
    c.setUint16(14, dia, true)
    c.setUint32(16, crc, true)
    c.setUint32(20, corpo.length, true)
    c.setUint32(24, entrada.dados.length, true)
    c.setUint16(28, nome.length, true)
    c.setUint32(42, deslocamento, true)
    central.set(nome, 46)

    locais.push(local, corpo)
    centrais.push(central)
    deslocamento += local.length + corpo.length
  }

  const tamanhoCentral = centrais.reduce((s, x) => s + x.length, 0)
  if (deslocamento + tamanhoCentral > 0xffffffff || entradas.length > 0xffff)
    throw new Error("Planilha grande demais para exportar.")
  const fim = new Uint8Array(22)
  const f = new DataView(fim.buffer)
  f.setUint32(0, 0x06054b50, true)
  f.setUint16(8, entradas.length, true)
  f.setUint16(10, entradas.length, true)
  f.setUint32(12, tamanhoCentral, true)
  f.setUint32(16, deslocamento, true)

  const saida = new Uint8Array(deslocamento + tamanhoCentral + fim.length)
  let p = 0
  for (const parte of [...locais, ...centrais, fim]) {
    saida.set(parte, p)
    p += parte.length
  }
  return saida
}
