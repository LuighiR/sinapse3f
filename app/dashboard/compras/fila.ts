// Fila de reposição: parâmetros, rotas e textos da tela sobre GET /compras/fila.
// Filtros, contagens, ordem e paginação são do servidor. Aqui só se monta a
// consulta e se apresenta o envelope, sem recalcular regra comercial.
import { dataBR, type Ordem, type Painel, type Posicao } from "./modelo.ts"

export const TAMANHO_PAGINA = 50
export const LIMITE_BUSCA = 120
// Valor reservado de `grupo` na API para produtos sem família. U+0000 não
// existe em texto do PostgreSQL, então não colide com nenhuma família real.
export const SEM_GRUPO_FILA = "\u0000sem-grupo"
const ROTULO_SEM_GRUPO = "Sem grupo"

export type DirecaoFila = "asc" | "desc"
export type OrdemFila =
  | "prioridade"
  | "dias"
  | "codigo"
  | "descricao"
  | "vendas"
  | "saldo"
  | "cobertura"
  | "caminho"
  | "chegada"
  | "sugestao"

export const DIRECAO_PADRAO: Record<OrdemFila, DirecaoFila> = {
  prioridade: "asc",
  dias: "asc",
  codigo: "asc",
  descricao: "asc",
  vendas: "desc",
  saldo: "asc",
  cobertura: "asc",
  caminho: "desc",
  chegada: "asc",
  sugestao: "desc",
}

export type ParametrosFila = {
  pagina: number
  filtro: string
  busca: string
  filial: string
  grupo: string
  ordem: OrdemFila
  direcao: DirecaoFila
}

// Prévia leve do monitor: até 3 itens por lista, sem séries.
export type ItemPrevia = {
  produto: string
  filial: string
  descricao: string
  unidade: string
  saldo: string | null
  variacao: number | null
}
export type Previa = { total: number; semDados: boolean; itens: ItemPrevia[] }
export type MonitorFila = {
  fechamento: string | null
  novas: Previa
  acelerados: Previa
}

export type RespostaFila = {
  painel: Painel
  pagina: number
  tamanho: number
  total: number
  paginas: number
  contagens: Record<string, number>
  grupos: string[]
  // Metadados leves do servidor. Opcionais para tolerar uma API anterior.
  semGrupo?: boolean
  monitor?: MonitorFila
  motivos?: Record<string, string[]>
}

export const PADRAO: ParametrosFila = {
  pagina: 1,
  filtro: "acao",
  busca: "",
  filial: "",
  grupo: "",
  ordem: "prioridade",
  direcao: "asc",
}

export const ORDENS: { chave: OrdemFila; titulo: string }[] = [
  { chave: "prioridade", titulo: "Prioridade" },
  { chave: "dias", titulo: "Dias até a falta" },
  { chave: "codigo", titulo: "Código" },
  { chave: "descricao", titulo: "Descrição" },
  { chave: "vendas", titulo: "Vendas 30d" },
  { chave: "saldo", titulo: "Saldo" },
  { chave: "cobertura", titulo: "Cobertura" },
  { chave: "caminho", titulo: "A caminho" },
  { chave: "chegada", titulo: "Chegada / OC" },
  { chave: "sugestao", titulo: "Sugestão" },
]

// 1º clique usa o sentido útil da coluna, 2º inverte e 3º volta para Prioridade.
export function proximaOrdenacao(
  ordemAtual: OrdemFila,
  direcaoAtual: DirecaoFila,
  coluna: OrdemFila
): { ordem: OrdemFila; direcao: DirecaoFila } {
  if (coluna !== ordemAtual)
    return { ordem: coluna, direcao: DIRECAO_PADRAO[coluna] }
  if (direcaoAtual === DIRECAO_PADRAO[coluna])
    return { ordem: coluna, direcao: direcaoAtual === "asc" ? "desc" : "asc" }
  return { ordem: "prioridade", direcao: DIRECAO_PADRAO.prioridade }
}

export type Tom = "falta" | "atraso" | "comprado" | "normal" | "pendencia"

// Seis indicadores não exclusivos. Um item pode contar em mais de um.
export const CARTOES: {
  chave: string
  titulo: string
  descricao: string
  tom: Tom
}[] = [
  {
    chave: "zerado",
    titulo: "Zerados sem compra",
    descricao: "Saldo zero ou negativo e nenhuma OC aberta.",
    tom: "falta",
  },
  {
    chave: "atraso",
    titulo: "Entregas atrasadas",
    descricao: "OC aberta com entrega vencida.",
    tom: "atraso",
  },
  {
    chave: "risco",
    titulo: "Entrega depois da falta",
    descricao: "A compra chega no dia da falta ou depois dela.",
    tom: "falta",
  },
  {
    chave: "falta",
    titulo: "Abaixo do mínimo sem compra",
    descricao: "Saldo abaixo do mínimo e nenhuma OC aberta.",
    tom: "falta",
  },
  {
    chave: "semana",
    titulo: "Pedir em até 7 dias",
    descricao: "Prazo para pedir vence em até 7 dias ou já venceu.",
    tom: "atraso",
  },
  {
    chave: "coberto",
    titulo: "Cobertos por compra",
    descricao: "Abaixo do mínimo, com OC que cobre a reposição. Fora da fila.",
    tom: "normal",
  },
]

export const RAPIDOS: { chave: string; titulo: string }[] = [
  { chave: "acao", titulo: "Exigem ação" },
  { chave: "sem_compra", titulo: "Sem compra" },
  { chave: "atraso", titulo: "Entregas atrasadas" },
  { chave: "risco", titulo: "Risco de ruptura" },
  { chave: "comprado", titulo: "Comprados e aguardando entrega" },
  { chave: "todos", titulo: "Todos os produtos" },
]

// Alertas da tela anterior: 4 indicadores fixos e 6 do monitor. falta e atraso
// viraram cartões e comprado virou filtro rápido; os demais ficam aqui.
export const ALERTAS_LEGADOS: { chave: string; titulo: string; tom: Tom }[] = [
  { chave: "pendencia", titulo: "Dados incompletos", tom: "pendencia" },
  { chave: "urgentes", titulo: "Zerados ou até 1 dia", tom: "falta" },
  { chave: "mes", titulo: "Mais de 1 e menos de 30 dias", tom: "atraso" },
  { chave: "chegaTarde", titulo: "Risco até a entrega", tom: "falta" },
  { chave: "semPrevisao", titulo: "Sem estimativa", tom: "pendencia" },
  { chave: "novas", titulo: "Entraram abaixo do mínimo", tom: "falta" },
  { chave: "acelerados", titulo: "Vendas aceleradas na semana", tom: "atraso" },
]

// Opções do seletor Situação: fila nova, legado da lista e previsões.
export const SITUACOES_LEGADAS: { chave: string; titulo: string }[] = [
  { chave: "pendencia", titulo: "Dados incompletos" },
  { chave: "semData", titulo: "Entrega sem data" },
  { chave: "normal", titulo: "Estoque normal" },
  { chave: "insuficiente", titulo: "Pedido insuficiente" },
  { chave: "urgentes", titulo: "Zerados ou até 1 dia" },
  { chave: "mes", titulo: "Mais de 1 e menos de 30 dias" },
  { chave: "chegaTarde", titulo: "Risco até a entrega" },
  { chave: "semPrevisao", titulo: "Sem estimativa" },
  { chave: "novas", titulo: "Novas abaixo do mínimo" },
  { chave: "acelerados", titulo: "Vendas aceleradas" },
  { chave: "giroLento", titulo: "Giro lento" },
  { chave: "excesso", titulo: "Acima do máximo" },
  { chave: "semMaximo", titulo: "Sem máximo" },
]

function paginaValida(pagina: number) {
  return Number.isInteger(pagina) && pagina >= 1 ? pagina : 1
}

// Parâmetro vazio ou só com espaços é omitido: o servidor aplica o padrão na
// ausência e responde 400 a um valor presente e vazio.
export function rotaFila(p: ParametrosFila, formato?: "excel") {
  const q = new URLSearchParams()
  const preenchido = (valor: string | undefined) => !!valor && valor.trim() !== ""
  if (formato) q.set("formato", formato)
  else q.set("pagina", String(paginaValida(p.pagina)))
  if (preenchido(p.filtro)) q.set("filtro", p.filtro.trim())
  const busca = p.busca.trim().slice(0, LIMITE_BUSCA)
  if (busca) q.set("busca", busca)
  if (preenchido(p.filial)) q.set("filial", p.filial.trim())
  if (preenchido(p.grupo)) q.set("grupo", p.grupo)
  if (preenchido(p.ordem)) q.set("ordem", p.ordem.trim())
  if (preenchido(p.direcao)) q.set("direcao", p.direcao.trim())
  return "/compras/fila?" + q.toString()
}

// Cartões e alertas alternam: o mesmo clique volta a Exigem ação.
export function alternarFiltro(atual: string, chave: string) {
  return atual === chave ? PADRAO.filtro : chave
}

export function rotaItem(produto: string) {
  return "/compras/item?produto=" + encodeURIComponent(produto)
}

// Aplica a mudança e volta à página 1 quando o recorte muda.
export function mudar(
  atual: ParametrosFila,
  patch: Partial<ParametrosFila>
): ParametrosFila {
  const proximo = { ...atual, ...patch }
  if (
    patch.ordem !== undefined &&
    patch.ordem !== atual.ordem &&
    patch.direcao === undefined
  ) {
    proximo.direcao = DIRECAO_PADRAO[patch.ordem]
  }
  proximo.pagina = paginaValida(proximo.pagina)
  const recorte = (
    ["filtro", "busca", "filial", "grupo", "ordem", "direcao"] as const
  ).some((k) => proximo[k] !== atual[k])
  if (recorte) proximo.pagina = 1
  const igual = (Object.keys(proximo) as (keyof ParametrosFila)[]).every(
    (k) => proximo[k] === atual[k]
  )
  return igual ? atual : proximo
}

const inteiro = new Intl.NumberFormat("pt-BR")
export function numero(valor: number | undefined) {
  return typeof valor === "number" && Number.isFinite(valor)
    ? inteiro.format(valor)
    : "—"
}

export function intervalo(r: RespostaFila) {
  if (!r.total) return "Nenhum item"
  const inicio = (r.pagina - 1) * r.tamanho + 1
  const fim = Math.min(r.pagina * r.tamanho, r.total)
  return numero(inicio) + "–" + numero(fim) + " de " + numero(r.total)
}

export type SituacaoVazia =
  | "sem-dados"
  | "sem-resultado"
  | "sem-pendencias"
  | "filtro-vazio"

// contagens.todos é o recorte de busca, filial e grupo antes do filtro rápido.
export function situacaoVazia(
  r: RespostaFila,
  p: ParametrosFila
): SituacaoVazia | null {
  if (r.total > 0) return null
  const recortado = !!(p.busca.trim() || p.filial || p.grupo)
  if (!r.contagens.todos) return recortado ? "sem-resultado" : "sem-dados"
  return p.filtro === "acao" ? "sem-pendencias" : "filtro-vazio"
}

function somarDias(data: string, dias: number) {
  const d = new Date(data + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

export type Motivo = { texto: string; tom: Tom }

// Sinais exibidos na linha, lidos direto dos campos calculados pela API.
// Não decidem filtro, contagem nem ordem. Nulo nunca conta como zero.
export function motivos(p: Posicao, hoje: string): Motivo[] {
  const a = p.analise
  const lista: Motivo[] = []
  const semCompra = p.compra === "sem_compra"
  if (p.atrasos > 0) lista.push({ texto: "Entrega atrasada", tom: "atraso" })
  if (a.chegaTarde)
    lista.push({ texto: "Chega depois da falta", tom: "falta" })
  if (semCompra && a.risco === "zerado")
    lista.push({ texto: "Zerado sem compra", tom: "falta" })
  else if (semCompra && p.estoque === "baixo")
    lista.push({ texto: "Abaixo do mínimo sem compra", tom: "falta" })
  else if (semCompra && a.risco === "urgente")
    lista.push({ texto: "Falta em até 1 dia", tom: "falta" })
  if (p.compra === "comprado" && a.sugestao !== null && a.sugestao > 0)
    lista.push({ texto: "Pedido insuficiente", tom: "atraso" })
  if (a.pedirAte && a.pedirAte <= somarDias(hoje, 7))
    lista.push({
      texto:
        (a.pedirAte < hoje ? "Pedido vencido em " : "Pedir até ") +
        dataBR(a.pedirAte),
      tom: "atraso",
    })
  if (
    p.estoque === "indeterminado" ||
    p.compra === "indeterminado" ||
    p.dadosIncompletos
  )
    lista.push({ texto: "Conferir dados", tom: "pendencia" })
  return lista
}

const TEXTOS_MOTIVO: Record<string, Motivo> = {
  zerado: { texto: "Zerado sem compra", tom: "falta" },
  atraso: { texto: "Entrega atrasada", tom: "atraso" },
  risco: { texto: "Chega depois da falta", tom: "falta" },
  falta: { texto: "Abaixo do mínimo sem compra", tom: "falta" },
  insuficiente: { texto: "Pedido insuficiente", tom: "atraso" },
  incerto: { texto: "Compra sem previsão ou quantidade confirmada", tom: "pendencia" },
  pendencia: { texto: "Conferir dados", tom: "pendencia" },
  iminente: { texto: "Falta em até 1 dia", tom: "falta" },
}

// Motivos da linha: chaves calculadas pelo servidor (mesma regra das
// contagens). Sem elas (API anterior), mantém os sinais antigos.
export function motivosDaLinha(
  mapa: Record<string, string[]> | undefined,
  p: Posicao,
  hoje: string
): Motivo[] {
  if (!mapa) return motivos(p, hoje)
  const chaves = mapa[p.produto + "/" + p.filial] ?? []
  const zerado = chaves.includes("zerado")
  const lista: Motivo[] = []
  for (const c of chaves) {
    if (zerado && (c === "falta" || c === "iminente")) continue
    if (c === "semana") {
      const ate = p.analise.pedirAte
      lista.push({
        texto: !ate
          ? "Pedir em até 7 dias"
          : (ate < hoje ? "Pedido vencido em " : "Pedir até ") + dataBR(ate),
        tom: "atraso",
      })
    } else if (TEXTOS_MOTIVO[c]) lista.push(TEXTOS_MOTIVO[c])
  }
  return lista
}

// Famílias do seletor: lista global do servidor e, se ele avisar que há
// produtos sem família, a opção reservada Sem grupo.
export function opcoesFamilia(r: RespostaFila | null) {
  const grupos = r?.grupos ?? []
  const opcoes = grupos.map((nome) => ({ valor: nome, titulo: nome }))
  if (r?.semGrupo)
    opcoes.push({
      valor: SEM_GRUPO_FILA,
      titulo: grupos.includes(ROTULO_SEM_GRUPO)
        ? ROTULO_SEM_GRUPO + " (sem família informada)"
        : ROTULO_SEM_GRUPO,
    })
  return opcoes
}

export function mesclarOrdens(...listas: Ordem[][]) {
  const vistas = new Map<string, Ordem>()
  for (const lista of listas)
    for (const o of lista) if (!vistas.has(o.id)) vistas.set(o.id, o)
  return [...vistas.values()]
}

// A Reposição vive só da fila. O painel completo é das outras abas e da edição.
export function precisaCompleto(aba: string, editando: boolean) {
  return aba !== "Reposição" || editando
}

// Na Reposição a ficha do produto vem de GET /compras/item; nas abas
// completas, do painel. Uma OC sempre usa o painel completo, porque seus itens
// podem ser de outros produtos e de posições fora da página.
export function fonteDetalhe(
  aba: string,
  alvo?: { produto: string; filial?: string } | { ordem: string }
): "item" | "completo" {
  if (alvo && "ordem" in alvo) return "completo"
  return aba === "Reposição" ? "item" : "completo"
}

// Abas que se atualizam sozinhas a cada 60 s enquanto visíveis, como antes.
// Propostas fica de fora para não sobrescrever uma edição em curso.
export function revalidaCompleto(aba: string) {
  return ["Produtos", "Ordens de compra", "Relatórios"].includes(aba)
}
