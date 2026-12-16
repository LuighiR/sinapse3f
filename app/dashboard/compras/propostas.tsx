"use client"

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react"
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ClipboardList,
  FileClock,
  Info,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAuth } from "@/lib/auth-context"
import { api, ApiError } from "@/lib/api"
import { userFacingError } from "@/lib/api-errors"
import {
  agruparPorFornecedor,
  alterarFornecedorPadrao,
  aplicarPadraoEmTodas,
  bloqueiosFornecedores,
  definirFornecedorItem,
  definirPrecoItem,
  dividirPorFornecedor,
  executarConversao,
  fornecedorConfirmado,
  fornecedorEfetivo,
  lerPreco,
  lerQuantidade,
  LIMITE_ITENS,
  montarEntrada,
  podeConverter,
  prazoProposta,
  quantidadeInicial,
  resumir,
  simularItem,
  somarDias,
  textoPreco,
  textoQuantidade,
  totaisCusto,
  totaisProposta,
  validar,
  valorDoExcesso,
  type GrupoFornecedor,
  type ItemSimulado,
  type ItemTribuicao,
  type Rascunho,
  type TotalCusto,
  type TotalUnidade,
} from "./propostas-calculo"
import {
  fornecedorSugerido,
  motivoBloqueio,
  ofertaDe,
  ordensDaProposta,
  rankingFornecedores,
  rotuloFornecedor,
  temHistoricoNoProduto,
  ultimoCustoReal,
  type MotivoBloqueio,
  type ResumoFornecedor,
  type UltimoCusto,
} from "./propostas-fornecedores"
import type { PropostaConversao } from "./conversao"
import {
  dataBR,
  duracao,
  media,
  plural,
  porId,
  quantidade,
  type Painel,
  type Posicao,
} from "./modelo"
import {
  AvisoOrdem,
  type AlvoAvisoOrdem,
} from "./aviso-ordem"
import {
  ordensEmAberto,
} from "./reposicao"
import s from "./propostas.module.css"

// Contrato congelado com a API (equivalente em B). Cada item pode substituir o
// fornecedor padrão (fornecedor ausente/null herda o cabeçalho) e levar o preço
// negociado de compra (precoCompra), nunca o preço de venda.
export type EntradaItem = {
  produto: string
  quantidade: number
  fornecedor: string | null
  precoCompra: number | null
}
export type Entrada = {
  id?: string
  revisao?: number
  filial: string
  fornecedor: string | null
  previsao: string | null
  parcial: boolean
  justificativa: string
  itens: EntradaItem[]
  acao: "salvar" | "enviar"
}
export type Decisao = {
  revisao: number
  acao: "aprovar" | "recusar"
  motivo: string
}
export type PropostaItem = {
  produto: string
  codigo: string
  descricao: string
  unidade: string
  quantidade: number
  saldo: number | null
  minimo: number | null
  maximo: number | null
  aCaminho: number | null
  sugestao: number | null
  mediaDia: number | null
  dias: number | null
  excesso: number | null
  // Preço principal de venda no snapshot (nunca custo).
  preco: number | null
  // Campos novos do contrato. Ausentes em legado herdam o cabeçalho da
  // proposta; precoCompra ausente é sem preço negociado (nunca zero).
  fornecedor?: string | null
  fornecedorNome?: string | null
  // Gravado pela API no snapshot (F1): true quando a linha escolheu o
  // fornecedor explicitamente (inclusive igual ao padrão), false quando herda
  // o cabeçalho. Ausente em legado: inferido na reabertura.
  fornecedorExplicito?: boolean
  precoCompra?: number | null
  // Gravado pela API no snapshot, somente leitura: true relação conhecida,
  // false escolha manual a confirmar, null sem fornecedor ou registro
  // legado. Ausente em respostas antigas: tratado como a confirmar.
  fornecedorConfirmado?: boolean | null
}
export type Proposta = {
  id: string
  revisao: number
  status: "rascunho" | "pendente" | "aprovada" | "recusada"
  filial: string
  fornecedor: string | null
  previsao: string | null
  parcial: boolean
  justificativa: string
  motivo: string | null
  criadaEm: string
  atualizadaEm: string
  enviadaEm?: string | null
  filialNome: string
  fornecedorNome: string | null
  itens: PropostaItem[]
}

// Itens cujo fornecedor efetivo não tem confirmação registrada no snapshot.
// Valor ausente ou nulo com fornecedor (registro legado) também exige
// confirmação. Nunca recalcula pelo cadastro atual.
export function itensAConfirmar(p: Pick<Proposta, "fornecedor" | "itens">) {
  return p.itens.filter((i) => {
    const efetivo = i.fornecedor ?? p.fornecedor ?? null
    return Boolean(efetivo) && i.fornecedorConfirmado !== true
  })
}

// Fornecedores efetivamente usados nas linhas da proposta (legado herda o
// cabeçalho). Mantém a ordem de primeira aparição.
export function fornecedoresDaProposta(
  p: Pick<Proposta, "fornecedor" | "fornecedorNome" | "itens">
) {
  const mapa = new Map<string, string>()
  for (const i of p.itens) {
    const id = i.fornecedor ?? p.fornecedor ?? null
    if (!id) continue
    const nome =
      i.fornecedorNome ??
      (id === p.fornecedor ? p.fornecedorNome : null) ??
      id
    if (!mapa.has(id)) mapa.set(id, nome)
  }
  if (!mapa.size && p.fornecedor)
    mapa.set(p.fornecedor, p.fornecedorNome ?? p.fornecedor)
  return [...mapa].map(([id, nome]) => ({ id, nome }))
}

function itemEfetivo(
  p: Pick<Proposta, "fornecedor" | "fornecedorNome">,
  i: PropostaItem,
  dados: Painel
) {
  const id = i.fornecedor ?? p.fornecedor ?? null
  const nome = id
    ? (i.fornecedorNome ??
        (id === p.fornecedor ? p.fornecedorNome : null) ??
        dados.fornecedores.find((f) => f.id === id)?.nome ??
        id)
    : null
  return { id, nome }
}

function codigos(itens: { codigo: string }[]) {
  const lista = itens.slice(0, 5).map((i) => i.codigo)
  return (
    lista.join(", ") + (itens.length > 5 ? " e mais " + (itens.length - 5) : "")
  )
}

type Status = Proposta["status"]
const situacoes: Record<Status, { rotulo: string; tom: string }> = {
  rascunho: { rotulo: "Rascunho", tom: "neutro" },
  pendente: { rotulo: "Aguardando aprovação", tom: "atraso" },
  aprovada: { rotulo: "Aprovada", tom: "normal" },
  recusada: { rotulo: "Recusada", tom: "falta" },
}
const filtros: { chave: "" | Status; rotulo: string }[] = [
  { chave: "", rotulo: "Todas" },
  { chave: "rascunho", rotulo: "Rascunhos" },
  { chave: "pendente", rotulo: "Pendentes" },
  { chave: "aprovada", rotulo: "Aprovadas" },
  { chave: "recusada", rotulo: "Recusadas" },
]

const dinheiro = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
})
const momento = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
})
function dataHora(iso: string) {
  const data = new Date(iso)
  return Number.isNaN(data.getTime()) ? "—" : momento.format(data)
}
const codigo = (id: string) => "#" + id.slice(0, 8)
const reais = (valor: number) => Math.round(valor * 100) / 100
const diasTexto = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 })
function textoDias(valor: number) {
  return diasTexto.format(valor) + (valor === 1 ? " dia" : " dias")
}
function dataCurta(data: string | null) {
  return data ? data.split("-").reverse().join("/") : "data não informada"
}
function legendaMotivo(motivo: MotivoBloqueio) {
  if (motivo === "inativo") return "inativo"
  if (motivo === "inexistente") return "não encontrado"
  if (motivo === "vinculo_desativado") return "vínculo desativado"
  return ""
}

// Último custo unitário real do histórico: valor por unidade de compra da OC,
// com data e número da OC. Nunca converte unidade de compra diferente.
function textoUltimoCusto(c: UltimoCusto) {
  return (
    dinheiro.format(c.valor) +
    " / " +
    c.unidade +
    " · " +
    dataCurta(c.data) +
    " (OC " +
    c.numero +
    ")"
  )
}

function textoPrazoOferta(r: ResumoFornecedor) {
  if (r.ofertasTotal === 0) return "Sem oferta ativa para os itens"
  if (r.prazoOferta !== null)
    return "Prazo de oferta: até " + plural(r.prazoOferta, "dia", "dias")
  return "Prazo de oferta não informado"
}

function textoCobertura(r: ResumoFornecedor) {
  if (r.total === 0) return "Cobertura: sem itens na proposta"
  return (
    "Cobertura: " +
    r.cobertura +
    " de " +
    r.total +
    (r.total === 1 ? " item" : " itens")
  )
}

function detalheCobertura(r: ResumoFornecedor) {
  if (r.total === 0) return ""
  const partes: string[] = []
  if (r.porOferta > 0) partes.push(r.porOferta + " com oferta")
  if (r.porHistorico > 0) partes.push(r.porHistorico + " só por histórico")
  if (r.itensDescobertos.length > 0)
    partes.push(r.itensDescobertos.length + " sem oferta nem histórico")
  return partes.join(" · ")
}

type Contexto = "listar" | "salvar" | "enviar" | "decidir"

class FalhaProposta extends Error {
  constructor(
    readonly status: number | null,
    mensagem: string
  ) {
    super(mensagem)
  }
}

// A API expõe só o status. Cada recusa vira uma orientação objetiva.
function falha(error: unknown, contexto: Contexto) {
  const status = error instanceof ApiError ? error.status : null
  const textos: Partial<Record<number, string>> = {
    400:
      contexto === "decidir"
        ? "A decisão foi recusada. Para recusar, escreva o motivo."
        : "A API recusou os dados. Confira quantidades, preço de compra, fornecedores (existentes, ativos e sem vínculo desativado), previsão e justificativa.",
    403:
      contexto === "decidir"
        ? "Você não pode decidir esta proposta. Fora da demonstração, a aprovação cabe a OWNER ou ADMIN e a autoaprovação não é permitida."
        : contexto === "listar"
          ? "Seu perfil não tem acesso às propostas internas."
          : "Sem permissão. Só quem criou o rascunho pode alterá-lo, e apenas perfis de gestão planejam compras.",
    404: "Proposta não encontrada ou fora do seu acesso. A lista foi recarregada.",
    409:
      contexto === "salvar" || contexto === "enviar"
        ? "Nada foi gravado. A proposta mudou desde a sua leitura (outra revisão ou situação) ou um produto deste rascunho mudou de código após a restauração da demonstração. Nesse caso, inicie uma nova simulação."
        : "A proposta mudou desde a sua leitura: outra revisão ou outra situação. Nada foi sobrescrito.",
  }
  return new FalhaProposta(
    status,
    (status && textos[status]) ||
      userFacingError(
        error,
        contexto === "listar"
          ? "Não foi possível carregar as propostas."
          : "Não foi possível concluir. Tente novamente."
      )
  )
}

type Tela =
  | { tipo: "lista" }
  | { tipo: "detalhe"; id: string }
  | {
      tipo: "editor"
      base: Proposta | null
      inicial: Rascunho
      aviso: string
    }

function rascunhoDaSelecao(dados: Painel, selecao: Posicao[]) {
  const filial = selecao[0]?.filial ?? ""
  const vistos = new Set<string>()
  const posicoes = selecao.filter((p) => {
    if (p.filial !== filial || vistos.has(p.produto)) return false
    vistos.add(p.produto)
    return true
  })
  const usadas = posicoes.slice(0, LIMITE_ITENS)
  const ignorados = selecao.length - usadas.length
  const produtos = usadas.map((p) => p.produto)
  const inicial: Rascunho = {
    filial,
    // Só um fornecedor ativo com oferta para todos os itens vem indicado.
    // Escolha manual nunca é sugerida.
    fornecedor: fornecedorSugerido(dados, produtos),
    previsao: null,
    parcial: false,
    justificativa: "",
    itens: usadas.map((p) => ({
      produto: p.produto,
      texto: quantidadeInicial(p),
      fornecedor: null,
      preco: "",
    })),
  }
  return {
    inicial,
    aviso: ignorados
      ? plural(ignorados, "item ficou", "itens ficaram") +
        " fora: outra filial, repetido ou acima de 100."
      : "",
  }
}

// Reabertura de rascunho (F1): a flag fornecedorExplicito gravada pelo
// servidor manda; true preserva a escolha da linha mesmo se o id for igual ao
// padrão, false herda o cabeçalho. Em legado sem flag, só é explícito quando
// o fornecedor efetivo não é nulo e difere do cabeçalho. Preço negociado é
// restaurado em texto.
export function rascunhoDaProposta(p: Proposta): Rascunho {
  return {
    filial: p.filial,
    fornecedor: p.fornecedor,
    previsao: p.previsao,
    parcial: p.parcial,
    justificativa: p.justificativa,
    itens: p.itens.map((i) => {
      const efetivo = i.fornecedor ?? p.fornecedor ?? null
      const explicito =
        typeof i.fornecedorExplicito === "boolean"
          ? i.fornecedorExplicito
          : efetivo !== null && efetivo !== p.fornecedor
      return {
        produto: i.produto,
        texto: textoQuantidade(i.quantidade),
        fornecedor: explicito && efetivo !== null ? efetivo : null,
        preco: i.precoCompra != null ? textoPreco(i.precoCompra) : "",
      }
    }),
  }
}

export function Propostas({
  dados,
  filial,
  selecao,
  limparSelecao,
  voltar,
  emEdicao,
  abrirOrdem,
  onConverter,
}: {
  dados: Painel
  filial: string
  selecao: Posicao[]
  limparSelecao: () => void
  voltar: () => void
  emEdicao?: (ativa: boolean) => void
  abrirOrdem?: (ordem: string) => void
  // Contrato com ordensUI: só é passado em demonstração editável; chamado
  // somente para proposta aprovada, sem vínculo e com todas as linhas atribuídas.
  onConverter?: (proposta: PropostaConversao) => void
}) {
  const { session } = useAuth()
  const acesso = dados.podePlanejar || dados.podeAprovar
  const [tela, setTela] = useState<Tela>(() =>
    selecao.length && dados.podePlanejar
      ? { tipo: "editor", base: null, ...rascunhoDaSelecao(dados, selecao) }
      : { tipo: "lista" }
  )
  const [propostas, setPropostas] = useState<Proposta[] | null>(null)
  const [erro, setErro] = useState("")
  const [carregando, setCarregando] = useState(false)
  const [sujo, setSujo] = useState(false)
  const rodada = useRef(0)
  const aviso = useRef(emEdicao)
  useEffect(() => {
    aviso.current = emEdicao
  })

  const editando = tela.tipo === "editor" && (sujo || !tela.base)
  useEffect(() => {
    aviso.current?.(editando)
  }, [editando])
  useEffect(() => {
    const sinal = aviso
    return () => sinal.current?.(false)
  }, [])
  useEffect(() => {
    if (!editando) return
    const proteger = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", proteger)
    return () => window.removeEventListener("beforeunload", proteger)
  }, [editando])

  const credenciais = session
    ? { tenantId: session.tenantId, token: session.accessToken }
    : null

  const carregar = useCallback(async () => {
    if (!session || !acesso) return
    const atual = ++rodada.current
    setCarregando(true)
    try {
      const lista = await api<Proposta[]>("/compras/propostas", {
        tenantId: session.tenantId,
        token: session.accessToken,
        cache: "no-store",
      })
      if (atual !== rodada.current) return
      setPropostas(Array.isArray(lista) ? lista : [])
      setErro("")
    } catch (error) {
      if (atual === rodada.current) setErro(falha(error, "listar").message)
    } finally {
      if (atual === rodada.current) setCarregando(false)
    }
  }, [session, acesso])

  useEffect(() => {
    const inicial = window.setTimeout(() => void carregar(), 0)
    return () => window.clearTimeout(inicial)
  }, [carregar])

  const registrar = (p: Proposta) =>
    setPropostas((lista) => [p, ...(lista ?? []).filter((x) => x.id !== p.id)])

  async function enviarProposta(entrada: Entrada) {
    if (!credenciais) throw new FalhaProposta(401, "Sessão expirada.")
    try {
      return await api<Proposta>("/compras/propostas", {
        ...credenciais,
        method: "POST",
        cache: "no-store",
        body: JSON.stringify(entrada),
      })
    } catch (error) {
      const resultado = falha(error, entrada.acao)
      if (resultado.status === 404 || resultado.status === 409) void carregar()
      throw resultado
    }
  }

  async function decidir(proposta: Proposta, decisao: Decisao) {
    if (!credenciais) throw new FalhaProposta(401, "Sessão expirada.")
    try {
      const resultado = await api<Proposta>(
        "/compras/propostas/" + encodeURIComponent(proposta.id) + "/decisao",
        {
          ...credenciais,
          method: "POST",
          cache: "no-store",
          body: JSON.stringify(decisao),
        }
      )
      registrar(resultado)
      toast.success(
        (decisao.acao === "aprovar"
          ? "Proposta aprovada internamente. Nenhuma ordem de compra foi emitida automaticamente."
          : "Proposta recusada.") +
          (decisao.acao === "aprovar"
            ? " Na demonstração, a conversão em ordens simuladas é um passo explícito."
            : " Nenhuma ordem de compra foi emitida.")
      )
    } catch (error) {
      const resultado = falha(error, "decidir")
      if (resultado.status === 404 || resultado.status === 409) void carregar()
      throw resultado
    }
  }

  // Sai do editor sem disparar a confirmação de descarte do painel.
  function sairDoEditor(proxima: Tela | "reposicao") {
    aviso.current?.(false)
    setSujo(false)
    limparSelecao()
    if (proxima === "reposicao") voltar()
    else setTela(proxima)
  }

  if (!acesso)
    return (
      <div className={s.propostas}>
        <Aviso tom="neutro" icone={<Lock size={16} />}>
          Seu perfil não tem acesso às propostas internas de compra.
        </Aviso>
      </div>
    )

  if (tela.tipo === "editor")
    return (
      <div className={s.propostas}>
        <EditorProposta
          key={(tela.base?.id ?? "nova") + ":" + (tela.base?.revisao ?? 0)}
          dados={dados}
          base={tela.base}
          inicial={tela.inicial}
          aviso={tela.aviso}
          salvar={enviarProposta}
          informarSujo={setSujo}
          abrirOrdem={abrirOrdem}
          concluir={(p, acao) => {
            registrar(p)
            if (acao === "enviar") {
              toast.success(
                "Proposta enviada para aprovação interna. Nenhuma ordem de compra foi emitida."
              )
              sairDoEditor({ tipo: "detalhe", id: p.id })
            } else {
              toast.success(
                "Rascunho salvo. Nenhuma ordem de compra foi emitida."
              )
              aviso.current?.(false)
              limparSelecao()
              setSujo(false)
              setTela({
                tipo: "editor",
                base: p,
                inicial: rascunhoDaProposta(p),
                aviso: "",
              })
            }
          }}
          cancelar={() => sairDoEditor("reposicao")}
          descartar={() => {
            void carregar()
            sairDoEditor(
              tela.base
                ? { tipo: "detalhe", id: tela.base.id }
                : { tipo: "lista" }
            )
          }}
        />
      </div>
    )

  const atualizar = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Atualizar propostas"
      title="Atualizar"
      disabled={carregando}
      onClick={() => void carregar()}
    >
      <RefreshCw className={carregando ? "animate-spin" : ""} />
    </Button>
  )

  if (tela.tipo === "detalhe") {
    const proposta = propostas?.find((p) => p.id === tela.id)
    return (
      <div className={s.propostas}>
        {proposta ? (
          <DetalheProposta
            dados={dados}
            proposta={proposta}
            atualizar={atualizar}
            voltar={() => setTela({ tipo: "lista" })}
            abrirRascunho={() =>
              setTela({
                tipo: "editor",
                base: proposta,
                inicial: rascunhoDaProposta(proposta),
                aviso: "",
              })
            }
            decidir={(decisao) => decidir(proposta, decisao)}
            onConverter={onConverter}
          />
        ) : (
          <div className={s.vazio}>
            <FileClock aria-hidden />
            <strong>
              {carregando || !propostas
                ? "Carregando proposta…"
                : "Proposta não encontrada"}
            </strong>
            {erro && <p role="alert">{erro}</p>}
            <Button
              variant="outline"
              onClick={() => setTela({ tipo: "lista" })}
            >
              <ArrowLeft /> Voltar à lista
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={s.propostas}>
      {selecao.length > 0 && !dados.podePlanejar && (
        <Aviso tom="neutro" icone={<Lock size={16} />}>
          Seu perfil pode decidir propostas, mas não simular compras. A seleção
          da Reposição não foi usada.
        </Aviso>
      )}
      <ListaPropostas
        dados={dados}
        filial={filial}
        propostas={propostas}
        erro={erro}
        carregando={carregando}
        atualizar={atualizar}
        tentar={() => void carregar()}
        abrir={(id) => setTela({ tipo: "detalhe", id })}
        voltar={voltar}
      />
    </div>
  )
}

function Aviso({
  tom,
  icone,
  children,
  acoes,
}: {
  tom: "neutro" | "atraso" | "falta" | "info" | "normal"
  icone?: ReactNode
  children: ReactNode
  acoes?: ReactNode
}) {
  return (
    <div
      className={s.aviso}
      data-tom={tom}
      role={tom === "falta" ? "alert" : undefined}
    >
      <span className={s.avisoIcone} aria-hidden>
        {icone ?? <Info size={16} />}
      </span>
      <div>{children}</div>
      {acoes && <div className={s.avisoAcoes}>{acoes}</div>}
    </div>
  )
}

type ItemConfirmar = {
  codigo: string
  fornecedorNome: string
  fornecedorConfirmado?: boolean | null
}

// Agrupa por fornecedor efetivo para a aprovação e o detalhe nunca esconderem
// uma escolha nova (sem oferta conhecida) em nenhuma linha.
function AvisoConfirmar({
  itens,
  total,
}: {
  itens: ItemConfirmar[]
  total: number
}) {
  const grupos = new Map<string, ItemConfirmar[]>()
  for (const item of itens) {
    const lista = grupos.get(item.fornecedorNome) ?? []
    lista.push(item)
    grupos.set(item.fornecedorNome, lista)
  }
  return (
    <>
      {[...grupos].map(([nome, lista], indice) => (
        <span key={nome}>
          {indice > 0 && " "}
          <strong>Fornecedor a confirmar.</strong>{" "}
          {nome +
            (lista.some((i) => i.fornecedorConfirmado === false)
              ? " foi escolhido manualmente, sem oferta conhecida para "
              : " não tem confirmação registrada para ") +
            (lista.length === total
              ? "todos os itens"
              : plural(lista.length, "item", "itens") +
                " (" +
                codigos(lista) +
                ")") +
            ". Confirme com o fornecedor antes de comprar. Nenhum prazo foi sugerido para esses itens."}
        </span>
      ))}
    </>
  )
}

function Situacao({ status }: { status: Status }) {
  const { rotulo, tom } = situacoes[status] ?? situacoes.rascunho
  return (
    <span className={s.situacao} data-tom={tom}>
      {rotulo}
    </span>
  )
}

function Totais({ totais }: { totais: TotalUnidade[] }) {
  if (!totais.length) return <>—</>
  return (
    <>
      {totais.map((t, i) => (
        <span key={t.unidade} className={s.total}>
          {i > 0 && " · "}
          {quantidade(t.quantidade, t.unidade)}
        </span>
      ))}
    </>
  )
}

// Custo negociado: nunca mostra R$ 0,00 quando não há preço. Parcial quando
// falta preço em algum item.
function ValorCusto({
  custo,
  vazio,
}: {
  custo: TotalCusto
  vazio: string
}) {
  if (!custo.itens) return <>—</>
  if (custo.comPreco === 0)
    return (
      <span className={s.parcial}>
        {vazio}
        <small>{plural(custo.semPreco, "item", "itens")} sem preço de compra</small>
      </span>
    )
  if (custo.completo) return <>{dinheiro.format(custo.total)}</>
  return (
    <span className={s.parcial}>
      {dinheiro.format(custo.total)} parcial
      <small>{plural(custo.semPreco, "item", "itens")} sem preço de compra</small>
    </span>
  )
}

// Cobertura de todos os fornecedores ativos para os itens atuais (editor) ou
// para os itens da proposta (detalhe). No editor cada cartão escolhe o padrão.
function PainelFornecedores({
  dados,
  produtos,
  selecionado,
  onEscolher,
  atribuicoes,
}: {
  dados: Painel
  produtos: string[]
  selecionado?: string | null
  onEscolher?: (id: string) => void
  atribuicoes?: Map<string, number>
}) {
  const ranking = rankingFornecedores(dados, produtos)
  return (
    <section className={s.fornecedores} aria-label="Fornecedores ativos">
      <header className={s.fornecedoresTopo}>
        <h4>Fornecedores ativos</h4>
        <small>
          {onEscolher
            ? "Todos os fornecedores ativos aparecem, com ou sem oferta. Clique para escolher o fornecedor padrão; sem oferta conhecida fica a confirmar."
            : "Cobertura calculada sobre os itens desta proposta: oferta ativa ou histórico de OC confirmada, parcial ou recebida."}
        </small>
      </header>
      {ranking.length === 0 ? (
        <p className={s.nota}>Nenhum fornecedor ativo cadastrado.</p>
      ) : (
        <ul className={s.listaFornecedores}>
          {ranking.map((r) => {
            const atribuidos = atribuicoes?.get(r.id) ?? 0
            const partes = (
              <>
                <span className={s.fornecedorCabecalho}>
                  <strong>{r.nome}</strong>
                  {r.historico && (
                    <span className={s.selo} data-tom="normal">
                      Histórico de compras
                    </span>
                  )}
                  {onEscolher && selecionado === r.id && (
                    <span className={s.selo} data-tom="info">
                      Padrão atual
                    </span>
                  )}
                  {!onEscolher && atribuidos > 0 && (
                    <span className={s.selo} data-tom="info">
                      {plural(atribuidos, "item atribuído", "itens atribuídos")}
                    </span>
                  )}
                </span>
                <span className={s.fornecedorLinha}>{textoCobertura(r)}</span>
                {detalheCobertura(r) && (
                  <small>{detalheCobertura(r)}</small>
                )}
                <small>{textoPrazoOferta(r)}</small>
                <small>
                  {r.ultimoCusto
                    ? "Último custo real: " + textoUltimoCusto(r.ultimoCusto)
                    : "Sem custo real registrado"}
                </small>
                {r.historico && (
                  <small className={s.marcaHistorico}>
                    OCs confirmadas, parciais ou recebidas em{" "}
                    {plural(r.itensComHistorico.length, "item", "itens")}
                  </small>
                )}
              </>
            )
            return (
              <li key={r.id}>
                {onEscolher ? (
                  <button
                    type="button"
                    className={s.cartaoFornecedor}
                    data-fornecedor={r.id}
                    data-destaque={r.historico || undefined}
                    aria-pressed={selecionado === r.id}
                    onClick={() => onEscolher(r.id)}
                  >
                    {partes}
                  </button>
                ) : (
                  <div
                    className={s.cartaoFornecedor}
                    data-fornecedor={r.id}
                    data-destaque={r.historico || undefined}
                    data-atribuido={atribuidos > 0 || undefined}
                  >
                    {partes}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// Resumo agrupado por fornecedor: quantidades por unidade, custo negociado e
// pendências. Base da divisão (linha inteira por fornecedor) e da conversão
// (uma OC simulada por fornecedor).
function ResumoGrupos({ grupos }: { grupos: GrupoFornecedor[] }) {
  if (!grupos.length) return null
  return (
    <section className={s.grupos} aria-label="Divisão por fornecedor">
      <h4>Divisão por fornecedor</h4>
      <ul>
        {grupos.map((g) => (
          <li
            key={g.fornecedor ?? "sem-fornecedor"}
            data-grupo-fornecedor={g.fornecedor ?? ""}
          >
            <div className={s.grupoTopo}>
              <strong>{g.nome}</strong>
              <span>{plural(g.itens.length, "item", "itens")}</span>
              {g.aConfirmar > 0 && (
                <span className={s.marcaConfirmar}>
                  {plural(g.aConfirmar, "a confirmar", "a confirmar")}
                </span>
              )}
            </div>
            <small>Cód. {g.itens.map((i) => i.codigo).join(", ")}</small>
            <small>
              {g.porUnidade.map((u, indice) => (
                <span key={u.unidade}>
                  {indice > 0 && " · "}
                  {quantidade(u.quantidade, u.unidade)}
                </span>
              ))}
            </small>
            <small className={s.grupoCusto}>
              Custo negociado:{" "}
              <ValorCusto custo={g.custo} vazio="sem preço informado" />
            </small>
          </li>
        ))}
      </ul>
      <p className={s.nota}>
        Cada linha inteira pertence a um só fornecedor. Na conversão, é criada
        uma ordem simulada por fornecedor.
      </p>
    </section>
  )
}

export function ListaPropostas({
  dados,
  filial,
  propostas,
  erro,
  carregando,
  atualizar,
  tentar,
  abrir,
  voltar,
}: {
  dados: Painel
  filial: string
  propostas: Proposta[] | null
  erro: string
  carregando: boolean
  atualizar: ReactNode
  tentar: () => void
  abrir: (id: string) => void
  voltar: () => void
}) {
  const [filtro, setFiltro] = useState<"" | Status>("")
  const nomeFilial = porId(dados.filiais).get(filial)?.nome
  const daFilial = (propostas ?? []).filter(
    (p) => !filial || p.filial === filial
  )
  const visiveis = daFilial.filter((p) => !filtro || p.status === filtro)
  const contar = (status: "" | Status) =>
    daFilial.filter((p) => !status || p.status === status).length

  return (
    <section className={s.bloco} aria-label="Propostas de compra">
      <header className={s.topo}>
        <div>
          <h3>Propostas de compra</h3>
          <p>
            Simulações e aprovações internas
            {nomeFilial ? " · " + nomeFilial : " · todas as filiais"}. Nada aqui
            emite ordem no ERP.
          </p>
        </div>
        <div className={s.topoAcoes}>
          {atualizar}
          {dados.podePlanejar && (
            <Button variant="outline" onClick={voltar}>
              <Plus /> Simular a partir da Reposição
            </Button>
          )}
        </div>
      </header>
      <div className={s.filtros} role="group" aria-label="Filtrar por situação">
        {filtros.map((f) => (
          <button
            key={f.chave || "todas"}
            type="button"
            aria-pressed={filtro === f.chave}
            onClick={() => setFiltro(f.chave)}
          >
            {f.rotulo}
            <span>{propostas ? contar(f.chave) : "–"}</span>
          </button>
        ))}
      </div>
      {erro && (
        <Aviso
          tom="falta"
          icone={<TriangleAlert size={16} />}
          acoes={
            <Button variant="outline" size="sm" onClick={tentar}>
              Tentar novamente
            </Button>
          }
        >
          {erro} {propostas && "Exibindo a última leitura."}
        </Aviso>
      )}
      {!propostas && !erro && (
        <p className={s.carregando} role="status">
          Carregando propostas…
        </p>
      )}
      {propostas && !visiveis.length && (
        <div className={s.vazio}>
          <ClipboardList aria-hidden />
          <strong>
            {daFilial.length
              ? "Nenhuma proposta nesta situação"
              : "Nenhuma proposta ainda"}
          </strong>
          <p>
            {dados.podePlanejar
              ? "Na Reposição, marque itens da mesma filial e use Simular compra. A simulação pode ser salva como rascunho e enviada para aprovação."
              : "As propostas enviadas pelos compradores aparecem aqui para aprovação."}
          </p>
          <div className={s.vazioAcoes}>
            {filtro && (
              <Button variant="outline" onClick={() => setFiltro("")}>
                Ver todas
              </Button>
            )}
            <Button variant="outline" onClick={voltar}>
              <ArrowLeft /> Ir para Reposição
            </Button>
          </div>
        </div>
      )}
      {visiveis.length > 0 && (
        <div className={s.rolagem}>
          <table className={s.tabelaLista}>
            <thead>
              <tr>
                <th>Proposta</th>
                <th>Situação</th>
                <th>Filial e fornecedor</th>
                <th>Itens</th>
                <th>Previsão</th>
                <th>Atualizada</th>
                <th aria-label="Abrir" />
              </tr>
            </thead>
            <tbody>
              {visiveis.map((p) => {
                const totais = totaisProposta(p.itens)
                const nomes = fornecedoresDaProposta(p)
                return (
                  <tr key={p.id}>
                    <td>
                      <button
                        type="button"
                        className={s.link}
                        onClick={() => abrir(p.id)}
                      >
                        Proposta {codigo(p.id)}
                      </button>
                      <small>Criada {dataHora(p.criadaEm)}</small>
                    </td>
                    <td>
                      <Situacao status={p.status} />
                    </td>
                    <td data-label="Filial e fornecedor">
                      {p.filialNome}
                      <small>
                        {nomes.length === 0
                          ? "Sem fornecedor"
                          : nomes.length === 1
                            ? nomes[0].nome
                            : "Dividida entre " +
                              nomes.length +
                              " fornecedores: " +
                              nomes
                                .slice(0, 4)
                                .map((n) => n.nome)
                                .join(", ") +
                              (nomes.length > 4
                                ? " e mais " + (nomes.length - 4)
                                : "")}
                        {itensAConfirmar(p).length > 0 && (
                          <span className={s.marcaConfirmar}>
                            {" "}
                            · a confirmar
                          </span>
                        )}
                      </small>
                    </td>
                    <td data-label="Itens">
                      {plural(p.itens.length, "item", "itens")}
                      <small>
                        <Totais totais={totais.porUnidade} />
                      </small>
                    </td>
                    <td data-label="Previsão">
                      {p.previsao ? dataBR(p.previsao) : "Sem data"}
                      {p.parcial && <small>Aceita parcial</small>}
                    </td>
                    <td data-label="Atualizada">
                      {dataHora(p.atualizadaEm)}
                      <small>Revisão {p.revisao}</small>
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={"Abrir proposta " + codigo(p.id)}
                        onClick={() => abrir(p.id)}
                      >
                        <ChevronRight />
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <footer className={s.rodape}>
        <span>
          {propostas
            ? plural(visiveis.length, "proposta", "propostas")
            : carregando
              ? "Consultando…"
              : ""}
        </span>
        <span>Até 100 mais recentes · leitura sem cache</span>
      </footer>
    </section>
  )
}

function itensConfirmarDaProposta(p: Proposta, dados: Painel): ItemConfirmar[] {
  return itensAConfirmar(p).map((i) => {
    const { nome } = itemEfetivo(p, i, dados)
    return {
      codigo: i.codigo,
      fornecedorNome: nome ?? "Fornecedor",
      fornecedorConfirmado: i.fornecedorConfirmado ?? null,
    }
  })
}

function gruposDaProposta(p: Proposta, dados: Painel): GrupoFornecedor[] {
  return agruparPorFornecedor(
    p.itens.map((i): ItemTribuicao => {
      const { id, nome } = itemEfetivo(p, i, dados)
      return {
        produto: i.produto,
        codigo: i.codigo,
        descricao: i.descricao,
        unidade: i.unidade,
        quantidade: i.quantidade,
        fornecedor: id,
        fornecedorNome: nome,
        precoCompra: i.precoCompra ?? null,
        // Legado com fornecedor e sem marca de confirmação conta como a confirmar.
        fornecedorConfirmado: id === null ? null : i.fornecedorConfirmado === true,
      }
    })
  )
}

export function DetalheProposta({
  dados,
  proposta: p,
  atualizar,
  voltar,
  abrirRascunho,
  decidir,
  onConverter,
}: {
  dados: Painel
  proposta: Proposta
  atualizar: ReactNode
  voltar: () => void
  abrirRascunho: () => void
  decidir: (decisao: Decisao) => Promise<void>
  onConverter?: (proposta: PropostaConversao) => void
}) {
  const [dialogo, setDialogo] = useState<Decisao["acao"] | null>(null)
  const [convertendo, setConvertendo] = useState(false)
  const totais = totaisProposta(p.itens)
  const decidida = p.status === "aprovada" || p.status === "recusada"
  const confirmar = itensConfirmarDaProposta(p, dados)
  const grupos = gruposDaProposta(p, dados)
  const nomes = fornecedoresDaProposta(p)
  const vinculadas = ordensDaProposta(dados.ordens, p.id)
  const custoTotal = totaisCusto(
    p.itens.map((i) => ({
      quantidade: i.quantidade,
      precoCompra: i.precoCompra ?? null,
    }))
  )
  const atribuicoes = new Map<string, number>()
  for (const g of grupos) {
    if (g.fornecedor) atribuicoes.set(g.fornecedor, g.itens.length)
  }
  const substituidas = p.fornecedor
    ? p.itens.filter((i) => (i.fornecedor ?? p.fornecedor) !== p.fornecedor)
        .length
    : 0
  const pode = podeConverter(p, vinculadas.length)
  const porFornecedor = grupos.filter((g) => g.fornecedor !== null)

  // Fecha o painel de confirmação no mesmo evento: um segundo clique não
  // reencontra o botão, e uma vez convertida a proposta passa a ter vínculo em
  // ordens.propostaId, o que bloqueia nova conversão (o callback também só é
  // chamado para proposta aprovada, sem vínculo e com todas as linhas atribuídas).
  function confirmarConversao() {
    if (!onConverter) return
    const chamou = executarConversao(p, vinculadas.length, onConverter, false)
    if (!chamou) return
    setConvertendo(false)
  }

  return (
    <section className={s.bloco} aria-label={"Proposta " + codigo(p.id)}>
      <header className={s.topo}>
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={voltar}
            className={s.voltar}
          >
            <ArrowLeft /> Propostas
          </Button>
          <h3>
            Proposta {codigo(p.id)} <Situacao status={p.status} />
          </h3>
          <p>
            {p.filialNome} · revisão {p.revisao} · última atualização em{" "}
            {dataHora(p.atualizadaEm)}
          </p>
        </div>
        <div className={s.topoAcoes}>
          {atualizar}
          {p.status === "rascunho" && dados.podePlanejar && (
            <Button onClick={abrirRascunho}>Continuar rascunho</Button>
          )}
          {p.status === "pendente" && dados.podeAprovar && (
            <>
              <Button variant="outline" onClick={() => setDialogo("recusar")}>
                <X /> Recusar
              </Button>
              <Button onClick={() => setDialogo("aprovar")}>
                <Check /> Aprovar
              </Button>
            </>
          )}
        </div>
      </header>

      <div className={s.detalheCorpo}>
        <Aviso tom="info" icone={<ShieldCheck size={16} />}>
          Decisão interna do Sinapse. Nenhuma ordem de compra é emitida no ERP.
          Na demonstração, uma proposta aprovada pode ser convertida em ordens
          simuladas por um botão explícito, com uma ordem por fornecedor.
          {p.status === "pendente" && !dados.podeAprovar && (
            <> Aguardando decisão de OWNER ou ADMIN.</>
          )}
          {p.status === "pendente" && dados.podeAprovar && dados.demo && (
            <>
              {" "}
              Na demonstração, um perfil de gestão pode aprovar a própria
              proposta para ilustrar o fluxo.
            </>
          )}
          {p.status === "rascunho" && (
            <> Só quem criou o rascunho pode alterá-lo ou enviá-lo.</>
          )}
        </Aviso>
        {confirmar.length > 0 && (
          <Aviso tom="atraso" icone={<TriangleAlert size={16} />}>
            <AvisoConfirmar itens={confirmar} total={p.itens.length} />
          </Aviso>
        )}

        <dl className={s.fatos}>
          <div>
            <dt>Filial</dt>
            <dd>{p.filialNome}</dd>
          </div>
          <div>
            <dt>Fornecedor padrão</dt>
            <dd>
              {p.fornecedorNome ?? "Sem fornecedor padrão"}
              <small>
                {p.fornecedor
                  ? substituidas > 0
                    ? plural(substituidas, "linha", "linhas") +
                      " com fornecedor diferente do padrão"
                    : "Linhas herdam este fornecedor"
                  : "Atribuição por linha, sem padrão"}
              </small>
            </dd>
          </div>
          <div>
            <dt>Fornecedores na proposta</dt>
            <dd>
              {nomes.length === 0
                ? "Sem fornecedor"
                : nomes.length === 1
                  ? nomes[0].nome
                  : nomes.length + " fornecedores"}
              <small>
                {nomes.length > 1
                  ? "Divisão por linha · uma OC simulada por fornecedor"
                  : nomes.length === 1
                    ? "Uma OC simulada na conversão"
                    : "Sem fornecedor efetivo para converter"}
              </small>
            </dd>
          </div>
          <div>
            <dt>Previsão geral de entrega</dt>
            <dd>{p.previsao ? dataBR(p.previsao) : "Sem data"}</dd>
          </div>
          <div>
            <dt>Entrega parcial</dt>
            <dd>{p.parcial ? "Aceita" : "Não aceita"}</dd>
          </div>
          <div>
            <dt>Quantidade</dt>
            <dd>
              <Totais totais={totais.porUnidade} />
            </dd>
          </div>
          <div>
            <dt>Custo negociado (compra)</dt>
            <dd>
              <ValorCusto
                custo={custoTotal}
                vazio="Sem custo negociado informado"
              />
            </dd>
          </div>
          <div>
            <dt>Excesso a preço de venda</dt>
            <dd>
              <ValorExcesso
                valor={totais.valorExcesso}
                completo={totais.valorCompleto}
                semValor={totais.itensSemValor}
              />
            </dd>
          </div>
        </dl>

        {p.status === "aprovada" ? (
          <section className={s.conversao} aria-label="Conversão em ordens simuladas">
            <h4>Conversão em ordens de compra simuladas</h4>
            {vinculadas.length > 0 ? (
              <>
                <Aviso tom="normal" icone={<Check size={16} />}>
                  <strong>Esta proposta já foi convertida.</strong> Há{" "}
                  {plural(vinculadas.length, "ordem simulada vinculada", "ordens simuladas vinculadas")}{" "}
                  por propostaId. Nova conversão bloqueada para evitar
                  duplicidade.
                </Aviso>
                <ul className={s.vinculos}>
                  {vinculadas.map((o) => {
                    const nome = o.fornecedor
                      ? dados.fornecedores.find((f) => f.id === o.fornecedor)
                          ?.nome ?? o.fornecedor
                      : "Sem fornecedor"
                    const situacao = o.situacaoOrdem ?? o.situacao ?? "—"
                    return (
                      <li key={o.id}>
                        <strong>OC {o.numero ?? o.ordem ?? o.id}</strong>
                        {" · "}
                        {nome}
                        {" · "}
                        {situacao}
                        {o.emissao || o.comprada
                          ? " · " + dataCurta((o.emissao ?? o.comprada ?? "").slice(0, 10))
                          : ""}
                      </li>
                    )
                  })}
                </ul>
              </>
            ) : !pode ? (
              <Aviso tom="atraso" icone={<TriangleAlert size={16} />}>
                Há item sem fornecedor efetivo na proposta; não é possível
                converter em ordens simuladas.
              </Aviso>
            ) : !onConverter ? (
              <Aviso tom="info" icone={<Info size={16} />}>
                Conversão em ordens simuladas disponível apenas na demonstração
                editável. Nenhuma ordem de compra foi emitida.
              </Aviso>
            ) : (
              <>
                <p className={s.textoConversao}>
                  Serão criadas{" "}
                  {plural(
                    porFornecedor.length,
                    "ordem simulada",
                    "ordens simuladas"
                  )}
                  , uma por fornecedor, com as quantidades aprovadas. Nada é
                  enviado ao ERP nem ao fornecedor.
                </p>
                <div className={s.conversaoAcoes}>
                  <Button
                    type="button"
                    data-acao="converter"
                    onClick={() => setConvertendo(true)}
                  >
                    <ClipboardList /> Converter em ordens simuladas
                  </Button>
                </div>
              </>
            )}
            {convertendo && pode && onConverter && (
              <div
                className={s.confirmarConversao}
                role="group"
                aria-label="Confirmar conversão"
              >
                <p>
                  <strong>
                    Confirmar conversão da proposta {codigo(p.id)}?
                  </strong>{" "}
                  Serão criadas{" "}
                  {plural(
                    porFornecedor.length,
                    "ordem simulada",
                    "ordens simuladas"
                  )}
                  , uma por fornecedor:{" "}
                  {porFornecedor
                    .map(
                      (g) =>
                        g.nome +
                        " (" +
                        plural(g.itens.length, "item", "itens") +
                        ")"
                    )
                    .join(", ")}
                  . Nada é enviado ao ERP.
                </p>
                <div className={s.conversaoAcoes}>
                  <Button
                    type="button"
                    data-acao="confirmar-conversao"
                    onClick={confirmarConversao}
                  >
                    <Check /> Confirmar conversão
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConvertendo(false)}
                  >
                    Voltar
                  </Button>
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className={s.conversao} aria-label="Conversão em ordens simuladas">
            <h4>Conversão em ordens de compra simuladas</h4>
            <p className={s.nota}>
              Somente propostas aprovadas podem ser convertidas em ordens
              simuladas, por ação explícita. Aprovar não gera ordem de compra
              automaticamente.
            </p>
          </section>
        )}

        <div className={s.textos}>
          <div>
            <h4>Justificativa</h4>
            <p>{p.justificativa.trim() || "Sem justificativa."}</p>
          </div>
          <div>
            <h4>Histórico</h4>
            <ol className={s.historico}>
              <li>
                <span>Criada</span>
                <time dateTime={p.criadaEm}>{dataHora(p.criadaEm)}</time>
              </li>
              {decidida && p.enviadaEm && (
                <li>
                  <span>Enviada para aprovação</span>
                  <time dateTime={p.enviadaEm}>{dataHora(p.enviadaEm)}</time>
                </li>
              )}
              {p.status !== "rascunho" && (
                <li data-tom={situacoes[p.status].tom}>
                  <span>
                    {p.status === "pendente"
                      ? "Enviada para aprovação"
                      : decidida
                        ? (p.status === "aprovada" ? "Aprovada" : "Recusada") +
                          " internamente"
                        : ""}
                  </span>
                  <time dateTime={p.atualizadaEm}>
                    {dataHora(p.atualizadaEm)}
                  </time>
                  {decidida && <q>{p.motivo?.trim() || "Sem observação."}</q>}
                </li>
              )}
              {p.status === "rascunho" && (
                <li>
                  <span>Última alteração</span>
                  <time dateTime={p.atualizadaEm}>
                    {dataHora(p.atualizadaEm)}
                  </time>
                </li>
              )}
            </ol>
          </div>
        </div>

        <ResumoGrupos grupos={grupos} />

        <PainelFornecedores
          dados={dados}
          produtos={p.itens.map((i) => i.produto)}
          atribuicoes={atribuicoes}
        />

        <div className={s.rolagem}>
          <table className={s.tabelaItens}>
            <caption>Itens na leitura do momento da proposta</caption>
            <thead>
              <tr>
                <th>Produto</th>
                <th>Fornecedor</th>
                <th>Quantidade</th>
                <th>Preço de compra</th>
                <th>Disponível</th>
                <th>Consumo</th>
                <th>A caminho</th>
                <th>Sugestão</th>
                <th>Excesso</th>
              </tr>
            </thead>
            <tbody>
              {p.itens.map((i) => {
                const valor = valorDoExcesso(i.excesso, i.preco)
                const { id: fornecedorId, nome: fornecedorNome } = itemEfetivo(
                  p,
                  i,
                  dados
                )
                const unidade = i.unidade.toLowerCase()
                const custoReal = fornecedorId
                  ? ultimoCustoReal(dados.ordens, i.produto, fornecedorId)
                  : null
                const preco = i.precoCompra ?? null
                const subtotal =
                  preco !== null ? reais(preco * i.quantidade) : null
                return (
                  <tr key={i.produto}>
                    <td>
                      <strong>{i.descricao}</strong>
                      <small>Cód. {i.codigo}</small>
                    </td>
                    <td data-label="Fornecedor">
                      {fornecedorId ? (
                        <>
                          <strong>{fornecedorNome ?? fornecedorId}</strong>
                          {i.fornecedorConfirmado === true ? (
                            <small>Oferta conhecida</small>
                          ) : (
                            <small className={s.pendencia}>
                              <TriangleAlert size={12} aria-hidden />
                              {i.fornecedorConfirmado === false
                                ? "Escolhido manualmente: a confirmar"
                                : "Fornecedor sem confirmação registrada"}
                            </small>
                          )}
                          <small>
                            {custoReal
                              ? "Último custo real: " + textoUltimoCusto(custoReal)
                              : "Sem custo real registrado"}
                          </small>
                        </>
                      ) : (
                        <strong>Sem fornecedor</strong>
                      )}
                    </td>
                    <td data-label="Quantidade">
                      <strong>{quantidade(i.quantidade, i.unidade)}</strong>
                    </td>
                    <td data-label="Preço de compra">
                      {preco !== null ? (
                        <>
                          <strong>
                            {dinheiro.format(preco)} / {i.unidade}
                          </strong>
                          <small>Custo unitário negociado</small>
                          {subtotal !== null && (
                            <small>Subtotal: {dinheiro.format(subtotal)}</small>
                          )}
                        </>
                      ) : (
                        <>
                          <strong>Sem preço negociado</strong>
                          <small>Subtotal não calculado</small>
                        </>
                      )}
                    </td>
                    <td data-label="Disponível">
                      {conhecido(i.saldo, i.unidade)}
                      <small>
                        Mín. {limite(i.minimo)} · máx. {limite(i.maximo)}
                      </small>
                    </td>
                    <td data-label="Consumo">
                      {media(i.mediaDia, i.unidade)}
                      <small>
                        {i.dias === null
                          ? "Duração sem dado"
                          : "Dura " + duracao(i.dias).toLowerCase()}
                      </small>
                    </td>
                    <td data-label="A caminho">
                      {conhecido(i.aCaminho, i.unidade)}
                    </td>
                    <td data-label="Sugestão">
                      {conhecido(i.sugestao, i.unidade)}
                    </td>
                    <td data-label="Excesso">
                      <strong data-alerta={(i.excesso ?? 0) > 0 || undefined}>
                        {i.excesso === null
                          ? "Indeterminado"
                          : quantidade(i.excesso, i.unidade)}
                      </strong>
                      <small>
                        {i.preco === null
                          ? "Sem preço de venda"
                          : valor === null
                            ? "Venda " +
                              dinheiro.format(i.preco) +
                              " / " +
                              unidade
                            : "Excesso a preço de venda " +
                              dinheiro.format(valor)}
                      </small>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {dialogo && (
        <DialogoDecisao
          acao={dialogo}
          dados={dados}
          proposta={p}
          fechar={() => setDialogo(null)}
          decidir={decidir}
        />
      )}
    </section>
  )
}

function conhecido(valor: number | null, unidade = "") {
  return valor === null ? "Sem dado" : quantidade(valor, unidade)
}
function limite(valor: number | null) {
  return valor === null ? "sem dado" : quantidade(valor)
}

function ValorExcesso({
  valor,
  completo,
  semValor,
}: {
  valor: number
  completo: boolean
  semValor: number
}) {
  if (completo) return <>{dinheiro.format(valor)}</>
  return (
    <span className={s.parcial}>
      {valor > 0 ? dinheiro.format(valor) + " parcial" : "Indisponível"}
      <small>
        {plural(semValor, "item", "itens")} sem preço de venda ou com excesso
        indeterminado
      </small>
    </span>
  )
}

function DialogoDecisao({
  acao,
  dados,
  proposta,
  fechar,
  decidir,
}: {
  acao: Decisao["acao"]
  dados: Painel
  proposta: Proposta
  fechar: () => void
  decidir: (decisao: Decisao) => Promise<void>
}) {
  const id = useId()
  const [motivo, setMotivo] = useState("")
  const [erro, setErro] = useState("")
  const [enviando, setEnviando] = useState(false)
  const recusar = acao === "recusar"
  const confirmar = itensConfirmarDaProposta(proposta, dados)

  async function confirmarDecisao() {
    if (recusar && !motivo.trim()) {
      setErro("Escreva o motivo da recusa.")
      return
    }
    setEnviando(true)
    setErro("")
    try {
      await decidir({ revisao: proposta.revisao, acao, motivo: motivo.trim() })
      fechar()
    } catch (error) {
      const status = error instanceof FalhaProposta ? error.status : null
      setErro(error instanceof Error ? error.message : "Falha ao decidir.")
      // Em conflito a lista já foi recarregada. Fechar evita decidir sobre dado velho.
      if (status === 404 || status === 409) {
        toast.error(
          error instanceof Error ? error.message : "A proposta mudou."
        )
        fechar()
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto && !enviando) fechar()
      }}
    >
      <DialogContent
        className="rounded-2xl sm:max-w-md"
        showCloseButton={!enviando}
      >
        <DialogHeader>
          <DialogTitle>
            {recusar ? "Recusar proposta" : "Aprovar proposta"}{" "}
            {codigo(proposta.id)}
          </DialogTitle>
          <DialogDescription>
            {recusar
              ? "A proposta volta para o comprador como recusada. "
              : "A proposta fica registrada como aprovada. "}
            Esta decisão é interna e não emite ordem de compra; a conversão em
            ordens simuladas, quando houver, é um passo explícito posterior.
          </DialogDescription>
        </DialogHeader>
        {!recusar && confirmar.length > 0 && (
          <Aviso tom="atraso" icone={<TriangleAlert size={16} />}>
            <AvisoConfirmar itens={confirmar} total={proposta.itens.length} />
          </Aviso>
        )}
        <form
          className={s.formDialogo}
          onSubmit={(event) => {
            event.preventDefault()
            void confirmarDecisao()
          }}
        >
          <label htmlFor={id}>
            {recusar ? "Motivo da recusa" : "Observação (opcional)"}
          </label>
          <textarea
            id={id}
            value={motivo}
            rows={3}
            maxLength={1000}
            required={recusar}
            aria-invalid={Boolean(erro) || undefined}
            onChange={(e) => setMotivo(e.target.value)}
          />
          {erro && (
            <p className={s.erroCampo} role="alert">
              {erro}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={enviando}
              onClick={fechar}
            >
              Voltar
            </Button>
            <Button
              type="submit"
              variant={recusar ? "destructive" : "default"}
              disabled={enviando}
            >
              {enviando
                ? "Registrando…"
                : recusar
                  ? "Confirmar recusa"
                  : "Confirmar aprovação"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const chegadas: Record<
  ItemSimulado["chegada"],
  { texto: string; tom: string }
> = {
  a_tempo: { texto: "Chega antes da falta", tom: "normal" },
  risco: { texto: "Risco de faltar até a chegada", tom: "falta" },
  sem_previsao: { texto: "Sem previsão de chegada", tom: "neutro" },
  indeterminado: { texto: "Risco indeterminado", tom: "atraso" },
}

function coberturaItem(item: ItemSimulado, dias: number | null) {
  if (item.semGiro) return "Sem giro"
  if (dias === null)
    return item.mediaDia === null ? "Sem histórico" : "Indeterminada"
  return duracao(dias)
}

export function EditorProposta({
  dados,
  base,
  inicial,
  aviso,
  salvar,
  concluir,
  cancelar,
  descartar,
  informarSujo,
  abrirOrdem,
}: {
  dados: Painel
  base: Proposta | null
  inicial: Rascunho
  aviso: string
  salvar: (entrada: Entrada) => Promise<Proposta>
  concluir: (p: Proposta, acao: Entrada["acao"]) => void
  cancelar: () => void
  descartar: () => void
  informarSujo: (sujo: boolean) => void
  abrirOrdem?: (ordem: string) => void
}) {
  const ids = useId()
  const [rascunho, setRascunho] = useState(inicial)
  const [manual, setManual] = useState(base ? base.previsao !== null : false)
  const [tocados, setTocados] = useState<Set<string>>(() => new Set())
  const [tentou, setTentou] = useState(false)
  const [tentouEnviar, setTentouEnviar] = useState(false)
  const [enviando, setEnviando] = useState<Entrada["acao"] | null>(null)
  const [falhaApi, setFalhaApi] = useState<FalhaProposta | null>(null)
  const [confirmar, setConfirmar] = useState<"enviar" | "cancelar" | null>(null)
  const [avisoAdicionar, setAvisoAdicionar] = useState<{
    produto: string
    alvo: AlvoAvisoOrdem
  } | null>(null)
  const [novo, setNovo] = useState("")

  const filial =
    porId(dados.filiais).get(rascunho.filial)?.nome ??
    base?.filialNome ??
    "Filial indisponível"
  const fornecedores = porId(dados.fornecedores)
  const cadastro = porId(dados.produtos)
  const anteriores = new Map(base?.itens.map((i) => [i.produto, i]))
  // ID reaproveitado por outro código: a linha fica bloqueada e não entra nos
  // fornecedores, prazos ou marcações, que seriam do produto errado.
  const codigoMudou = (produto: string) => {
    const salvo = anteriores.get(produto)
    return salvo !== undefined && cadastro.get(produto)?.codigo !== salvo.codigo
  }
  const produtos = rascunho.itens.map((i) => i.produto)
  const vigentes = produtos.filter((p) => !codigoMudou(p))
  const leituras = rascunho.itens.map((i) => lerQuantidade(i.texto))
  const leiturasPreco = rascunho.itens.map((i) => lerPreco(i.preco ?? ""))
  const efetivos = rascunho.itens.map((i) =>
    fornecedorEfetivo(i, rascunho.fornecedor)
  )
  const prazo = prazoProposta(
    dados,
    rascunho.itens
      .map((i, n) => ({
        produto: i.produto,
        fornecedor: efetivos[n],
      }))
      .filter((_, n) => !codigoMudou(rascunho.itens[n].produto))
  )
  const sugerida = prazo === null ? null : somarDias(dados.hoje, prazo)
  const previsao = manual ? rascunho.previsao : sugerida
  const efetivo: Rascunho = { ...rascunho, previsao }
  const itens = rascunho.itens.map((i, n) => {
    const item = simularItem(
      dados,
      rascunho.filial,
      i.produto,
      leituras[n].valor,
      previsao,
      anteriores.get(i.produto)?.codigo
    )
    // Produto que sumiu da leitura atual mantém o nome gravado no rascunho.
    const salvo = anteriores.get(i.produto)
    return item.encontrado || !salvo
      ? item
      : {
          ...item,
          codigo: salvo.codigo,
          descricao: salvo.descricao,
          unidade: salvo.unidade,
        }
  })
  const resumo = resumir(itens)
  const erros = validar(dados, efetivo, itens, resumo)
  const ranking = rankingFornecedores(dados, vigentes)
  const bloqueios = bloqueiosFornecedores(dados, efetivo, itens)
  const bloqueioPadrao = bloqueios.find((b) => b.escopo === "padrao") ?? null
  const motivoPadrao: MotivoBloqueio | null = bloqueioPadrao
    ? bloqueioPadrao.motivo
    : rascunho.fornecedor && !fornecedores.has(rascunho.fornecedor)
      ? "inexistente"
      : null
  const nomePadrao = rascunho.fornecedor
    ? (fornecedores.get(rascunho.fornecedor)?.nome ??
        (rascunho.fornecedor === base?.fornecedor
          ? base?.fornecedorNome
          : null) ??
        rascunho.fornecedor)
    : ""
  const tributacao: ItemTribuicao[] = itens.map((item, n) => {
    const id = efetivos[n]
    const mudou = codigoMudou(item.produto)
    const nome = id
      ? (fornecedores.get(id)?.nome ??
          (id === base?.fornecedor ? base.fornecedorNome : null) ??
          id)
      : null
    return {
      produto: item.produto,
      codigo: item.codigo,
      descricao: item.descricao,
      unidade: item.unidade,
      quantidade: leituras[n].valor,
      fornecedor: id,
      fornecedorNome: nome,
      precoCompra: leiturasPreco[n].valor,
      fornecedorConfirmado: mudou
        ? null
        : fornecedorConfirmado(dados, item.produto, id),
    }
  })
  const grupos = agruparPorFornecedor(tributacao)
  const custoTotal = totaisCusto(tributacao)
  // Itens em que o fornecedor efetivo é escolha manual, sem oferta conhecida.
  const aConfirmar = itens
    .map((item, n) => ({ item, n, id: efetivos[n] }))
    .filter(
      ({ item, n, id }) =>
        Boolean(id) &&
        !codigoMudou(item.produto) &&
        tributacao[n].fornecedorConfirmado === false
    )
    .map(({ item, id }) => ({
      codigo: item.codigo,
      fornecedorNome:
        (id ? fornecedores.get(id)?.nome : null) ??
        (id === base?.fornecedor ? base?.fornecedorNome : null) ??
        id ??
        "",
      fornecedorConfirmado: false,
    }))
  const semFornecedor = itens.filter(
    (item, n) => item.encontrado && efetivos[n] === null
  ).length
  const historico = dados.fonteOfertas === "historico"

  const assinatura = JSON.stringify(efetivo)
  const [original] = useState(assinatura)
  const sujo = assinatura !== original
  useEffect(() => {
    informarSujo(sujo)
  }, [sujo, informarSujo])

  const usados = new Set(produtos)
  const disponiveis = dados.estoque
    .filter((p) => p.filial === rascunho.filial && !usados.has(p.produto))
    .filter((p) => !codigoMudou(p.produto))
    .flatMap((posicao) => {
      const produto = cadastro.get(posicao.produto)
      return produto ? [{ posicao, produto }] : []
    })
    .sort((a, b) =>
      a.produto.descricao.localeCompare(b.produto.descricao, "pt-BR")
    )

  const alterar = (parcial: Partial<Rascunho>) =>
    setRascunho((r) => ({ ...r, ...parcial }))
  const alterarItem = (produto: string, texto: string) =>
    setRascunho((r) => ({
      ...r,
      itens: r.itens.map((i) => (i.produto === produto ? { ...i, texto } : i)),
    }))
  const tocar = (produto: string) =>
    setTocados((t) => (t.has(produto) ? t : new Set(t).add(produto)))

  function incluirProduto(produto: string) {
    const posicao = dados.estoque.find(
      (p) => p.produto === produto && p.filial === rascunho.filial
    )
    if (!posicao || rascunho.itens.length >= LIMITE_ITENS) return
    setRascunho((r) => ({
      ...r,
      itens: [
        ...r.itens,
        { produto, texto: quantidadeInicial(posicao), fornecedor: null, preco: "" },
      ],
    }))
    setNovo("")
  }

  function adicionar(produto: string) {
    if (!produto) return
    const posicao = dados.estoque.find(
      (p) => p.produto === produto && p.filial === rascunho.filial
    )
    if (!posicao || rascunho.itens.length >= LIMITE_ITENS) return
    const abertas = ordensEmAberto(
      { produto, filial: rascunho.filial },
      dados.ordens
    )
    if (!abertas.length) {
      incluirProduto(produto)
      return
    }
    setNovo("")
    setAvisoAdicionar({
      produto,
      alvo: {
        modo: "item",
        produto,
        descricao: cadastro.get(produto)?.descricao ?? "Produto " + produto,
        filialNome: filial,
        ordens: abertas,
      },
    })
  }

  async function executar(acao: Entrada["acao"]) {
    setTentou(true)
    setTentouEnviar(acao === "enviar")
    setConfirmar(null)
    if ((acao === "salvar" ? erros.salvar : erros.enviar).length) return
    setEnviando(acao)
    setFalhaApi(null)
    try {
      const resultado = await salvar(
        montarEntrada(
          efetivo,
          acao,
          base ? { id: base.id, revisao: base.revisao } : undefined
        )
      )
      concluir(resultado, acao)
    } catch (error) {
      setFalhaApi(
        error instanceof FalhaProposta
          ? error
          : new FalhaProposta(
              null,
              "Não foi possível concluir. Tente novamente."
            )
      )
    } finally {
      setEnviando(null)
    }
  }

  const bloqueio = enviando !== null
  const pendenciasEnvio = erros.enviar

  return (
    <form
      className={s.editor}
      aria-label={
        base ? "Editar rascunho " + codigo(base.id) : "Nova simulação de compra"
      }
      onSubmit={(event) => {
        event.preventDefault()
        setTentou(true)
        setTentouEnviar(true)
        if (!erros.enviar.length) setConfirmar("enviar")
      }}
    >
      <header className={s.editorTopo}>
        <div>
          <h3>
            {base ? "Rascunho " + codigo(base.id) : "Simular compra"}
            {base && <Situacao status="rascunho" />}
          </h3>
          <p>
            Proposta interna para aprovação. Não emite ordem de compra no ERP
            nem altera estoque ou previsões.
          </p>
        </div>
      </header>

      {aviso && <Aviso tom="atraso">{aviso}</Aviso>}
      {bloqueios.length > 0 && (
        <Aviso tom="falta" icone={<TriangleAlert size={16} />}>
          <strong>Fornecedor bloqueado.</strong>
          <ul className={s.listaBloqueios}>
            {bloqueios.map((b) => (
              <li key={b.escopo + ":" + b.fornecedor + ":" + (b.produto ?? "")}>
                {b.mensagem}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
      {aConfirmar.length > 0 && (
        <Aviso tom="atraso" icone={<TriangleAlert size={16} />}>
          <AvisoConfirmar itens={aConfirmar} total={itens.length} />
        </Aviso>
      )}
      {falhaApi && (
        <Aviso
          tom="falta"
          icone={<TriangleAlert size={16} />}
          acoes={
            falhaApi.status === 409 || falhaApi.status === 404 ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={descartar}
                >
                  Descartar e ver versão do servidor
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setFalhaApi(null)}
                >
                  Continuar editando
                </Button>
              </>
            ) : undefined
          }
        >
          {falhaApi.message}
        </Aviso>
      )}

      <section className={s.dados} aria-labelledby={ids + "dados"}>
        <h4 id={ids + "dados"}>Dados da proposta</h4>
        <div className={s.campo}>
          <span className={s.rotulo}>Filial de destino</span>
          <span className={s.travado}>
            <Lock size={14} aria-hidden /> {filial}
          </span>
          <small>Todos os itens são desta filial.</small>
        </div>

        <div className={s.campo}>
          <label htmlFor={ids + "fornecedor"} className={s.rotulo}>
            Fornecedor padrão
          </label>
          <select
            id={ids + "fornecedor"}
            aria-label="Fornecedor padrão"
            value={rascunho.fornecedor ?? ""}
            aria-invalid={Boolean(bloqueioPadrao) || undefined}
            aria-describedby={ids + "fornecedor-ajuda"}
            onChange={(e) =>
              setRascunho((r) =>
                alterarFornecedorPadrao(r, e.target.value || null)
              )
            }
          >
            <option value="">Sem fornecedor padrão (atribuir por linha)</option>
            {ranking.map((r) => (
              <option key={r.id} value={r.id}>
                {rotuloFornecedor(r)}
              </option>
            ))}
            {rascunho.fornecedor &&
              !ranking.some((r) => r.id === rascunho.fornecedor) && (
                <option value={rascunho.fornecedor}>
                  {nomePadrao +
                    (motivoPadrao ? " (" + legendaMotivo(motivoPadrao) + " — troque)" : "")}
                </option>
              )}
          </select>
          <small id={ids + "fornecedor-ajuda"}>
            {rascunho.fornecedor
              ? "Linhas sem substituição herdam este padrão; trocar o padrão atualiza só as linhas herdadas e preserva as escolhas por linha."
              : "Cada linha recebe o próprio fornecedor. Você pode escolher o padrão antes de adicionar produtos."}{" "}
            Todos os fornecedores ativos aparecem, inclusive sem oferta; sem
            oferta conhecida fica a confirmar.
            {historico &&
              " Relações do painel podem vir do histórico de compras (não homologadas)."}
          </small>
          {rascunho.itens.length > 0 && rascunho.fornecedor !== null && (
            <span className={s.acoesFornecedor}>
              <button
                type="button"
                className={s.linkPequeno}
                onClick={() => setRascunho((r) => dividirPorFornecedor(r))}
              >
                Dividir entre fornecedores
              </button>
              {rascunho.itens.some((i) => i.fornecedor) && (
                <button
                  type="button"
                  className={s.linkPequeno}
                  onClick={() => setRascunho((r) => aplicarPadraoEmTodas(r))}
                >
                  Usar o padrão em todas as linhas
                </button>
              )}
            </span>
          )}
          {rascunho.itens.length > 0 && rascunho.fornecedor === null && (
            <small className={s.dica}>
              Divisão por linha ativa: cada linha inteira fica com um
              fornecedor. Na conversão, uma ordem simulada por fornecedor.
            </small>
          )}
        </div>

        <div className={s.campo}>
          <label htmlFor={ids + "previsao"} className={s.rotulo}>
            Previsão geral de entrega
          </label>
          <input
            id={ids + "previsao"}
            type="date"
            min={dados.hoje}
            value={previsao ?? ""}
            aria-describedby={ids + "previsao-ajuda"}
            aria-invalid={
              (tentou && (!previsao || previsao < dados.hoje)) || undefined
            }
            onChange={(e) => {
              setManual(true)
              alterar({ previsao: e.target.value || null })
            }}
          />
          <small id={ids + "previsao-ajuda"}>
            {prazo === null
              ? !rascunho.itens.length
                ? "Inclua itens e escolha os fornecedores para sugerir a data."
                : efetivos.some(Boolean)
                  ? "Sem prazo de oferta para algum item (fornecedor sem oferta, prazo não informado ou item sem fornecedor). Informe a data."
                  : "Escolha o fornecedor para sugerir a data."
              : "Maior prazo de oferta entre os itens: " +
                plural(prazo, "dia", "dias") +
                ". Sugerida " +
                dataBR(sugerida) +
                "."}
          </small>
          {manual && sugerida && previsao !== sugerida && (
            <button
              type="button"
              className={s.linkPequeno}
              onClick={() => setManual(false)}
            >
              Usar data sugerida ({dataBR(sugerida)})
            </button>
          )}
        </div>

        <label className={s.marcar}>
          <input
            type="checkbox"
            checked={rascunho.parcial}
            onChange={(e) => alterar({ parcial: e.target.checked })}
          />
          Aceita entrega parcial
        </label>

        <div className={s.campo}>
          <label htmlFor={ids + "justificativa"} className={s.rotulo}>
            Justificativa
            {resumo.exigeJustificativa ? (
              <span className={s.obrigatorio}>obrigatória para enviar</span>
            ) : (
              <span className={s.opcional}>opcional</span>
            )}
          </label>
          <textarea
            id={ids + "justificativa"}
            rows={4}
            maxLength={2000}
            value={rascunho.justificativa}
            aria-describedby={ids + "justificativa-ajuda"}
            aria-invalid={
              (tentou &&
                resumo.exigeJustificativa &&
                !rascunho.justificativa.trim()) ||
              undefined
            }
            onChange={(e) => alterar({ justificativa: e.target.value })}
          />
          <small id={ids + "justificativa-ajuda"}>
            {resumo.exigeJustificativa
              ? resumo.comExcesso
                ? "Há quantidade acima do máximo. Explique o motivo."
                : "Limite, saldo ou a caminho indefinido em algum item. Explique a decisão."
              : "Sem excesso nem dado indefinido."}
          </small>
        </div>
      </section>

      <PainelFornecedores
        dados={dados}
        produtos={vigentes}
        selecionado={rascunho.fornecedor}
        onEscolher={(id) =>
          setRascunho((r) => alterarFornecedorPadrao(r, id))
        }
      />

      <section className={s.itens} aria-labelledby={ids + "itens"}>
        <div className={s.itensTopo}>
          <h4 id={ids + "itens"}>
            Itens{" "}
            <span>
              {rascunho.itens.length}/{LIMITE_ITENS}
            </span>
          </h4>
          <label className={s.adicionar}>
            <Plus size={15} aria-hidden />
            <select
              aria-label="Adicionar produto desta filial"
              value={novo}
              disabled={
                rascunho.itens.length >= LIMITE_ITENS || !disponiveis.length
              }
              onChange={(e) => adicionar(e.target.value)}
            >
              <option value="">
                {disponiveis.length
                  ? "Adicionar produto desta filial"
                  : "Nenhum outro produto na filial"}
              </option>
              {disponiveis.map(({ posicao, produto }) => (
                <option key={posicao.produto} value={posicao.produto}>
                  {produto.codigo} · {produto.descricao}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!rascunho.itens.length ? (
          <div className={s.vazio}>
            <ClipboardList aria-hidden />
            <strong>Nenhum item na simulação</strong>
            <p>
              Escolha o fornecedor padrão acima e adicione produtos desta
              filial, ou volte à Reposição.
            </p>
          </div>
        ) : (
          <div className={s.rolagem}>
            <table className={s.tabelaEditor}>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Fornecedor</th>
                  <th>Quantidade</th>
                  <th>Preço de compra</th>
                  <th>Estoque</th>
                  <th>Consumo</th>
                  <th>Nova cobertura</th>
                  <th>Excesso</th>
                  <th aria-label="Remover" />
                </tr>
              </thead>
              <tbody>
                {itens.map((item, n) => {
                  const texto = rascunho.itens[n].texto
                  const leitura = leituras[n]
                  const mostrarErro =
                    leitura.erro && (tentou || tocados.has(item.produto))
                  const leituraPreco = leiturasPreco[n]
                  const precoVazio = !(rascunho.itens[n].preco ?? "").trim()
                  const erroPreco =
                    leituraPreco.erro && (tentou || tocados.has(item.produto))
                      ? leituraPreco.erro
                      : tentouEnviar && precoVazio
                        ? "Informe o preço de compra para enviar."
                        : null
                  const mostrarErroPreco = Boolean(erroPreco)
                  const unidade = item.unidade.toLowerCase()
                  const campoId = ids + "q-" + n
                  const campoPrecoId = ids + "p-" + n
                  const chegada = chegadas[item.chegada]
                  const fornecedorLinha = rascunho.itens[n].fornecedor ?? null
                  const fornecedorDaLinha = efetivos[n]
                  const motivoLinha = fornecedorDaLinha
                    ? motivoBloqueio(dados, item.produto, fornecedorDaLinha)
                    : null
                  const confirmadoLinha = fornecedorDaLinha
                    ? fornecedorConfirmado(
                        dados,
                        item.produto,
                        fornecedorDaLinha
                      )
                    : null
                  const ofertaLinha = fornecedorDaLinha
                    ? ofertaDe(dados, item.produto, fornecedorDaLinha)
                    : null
                  const temHistoricoLinha = fornecedorDaLinha
                    ? temHistoricoNoProduto(
                        dados.ordens,
                        item.produto,
                        fornecedorDaLinha
                      )
                    : false
                  const custoLinha = fornecedorDaLinha
                    ? ultimoCustoReal(
                        dados.ordens,
                        item.produto,
                        fornecedorDaLinha
                      )
                    : null
                  const opcaoEspecial =
                    fornecedorLinha !== null &&
                    (!ranking.some((r) => r.id === fornecedorLinha) ||
                      motivoLinha !== null)
                  const nomeLinhaEspecial = fornecedorLinha
                    ? (fornecedores.get(fornecedorLinha)?.nome ??
                        (fornecedorLinha === base?.fornecedor
                          ? base?.fornecedorNome
                          : null) ??
                        fornecedorLinha)
                    : ""
                  const mediaProduto = item.prazoMedio
                  const subtotal =
                    leituraPreco.valor !== null && leitura.valor !== null
                      ? reais(leituraPreco.valor * leitura.valor)
                      : null
                  const ocsLinha = codigoMudou(item.produto)
                    ? []
                    : ordensEmAberto(
                        { produto: item.produto, filial: rascunho.filial },
                        dados.ordens
                      )
                  return (
                    <tr
                      key={item.produto}
                      data-sem-posicao={!item.encontrado || undefined}
                    >
                      <td>
                        <strong>{item.descricao}</strong>
                        <small>
                          Cód. {item.codigo}
                          {item.grupo ? " · " + item.grupo : ""}
                        </small>
                        {ocsLinha.length > 0 && (
                          <small className={s.textoAlerta}>
                            {ocsLinha.map((oc, idx) => (
                              <span key={oc.ordem}>
                                {idx > 0 && ", "}
                                {abrirOrdem ? (
                                  <button
                                    type="button"
                                    className={s.linkPequeno}
                                    aria-label={"Abrir OC " + oc.numero}
                                    onClick={() => abrirOrdem(oc.ordem)}
                                  >
                                    OC {oc.numero}
                                  </button>
                                ) : (
                                  <>OC {oc.numero}</>
                                )}
                                {oc.aConferir
                                  ? " (situação a conferir)"
                                  : " em aberto"}
                              </span>
                            ))}
                          </small>
                        )}
                        {item.pendencias.length > 0 && (
                          <small className={s.pendencia}>
                            <TriangleAlert size={12} aria-hidden />
                            {item.pendencias.join(" ")}
                          </small>
                        )}
                      </td>
                      <td data-label="Fornecedor" className={s.colFornecedor}>
                        <select
                          className={s.selecaoLinha}
                          aria-label={"Fornecedor de " + item.descricao}
                          aria-invalid={motivoLinha ? true : undefined}
                          data-erro={motivoLinha ? true : undefined}
                          value={fornecedorLinha ?? ""}
                          onChange={(e) =>
                            setRascunho((r) =>
                              definirFornecedorItem(
                                r,
                                item.produto,
                                e.target.value || null
                              )
                            )
                          }
                        >
                          <option value="">
                            {rascunho.fornecedor
                              ? "Usar padrão: " + nomePadrao
                              : "Sem fornecedor"}
                          </option>
                          {ranking.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.nome}
                            </option>
                          ))}
                          {opcaoEspecial && fornecedorLinha && (
                            <option value={fornecedorLinha}>
                              {nomeLinhaEspecial +
                                (motivoLinha
                                  ? " (" + legendaMotivo(motivoLinha) + " — troque)"
                                  : "")}
                            </option>
                          )}
                        </select>
                        {fornecedorDaLinha === null ? (
                          <small>Sem fornecedor definido.</small>
                        ) : motivoLinha ? (
                          <small className={s.textoAlerta}>
                            Fornecedor bloqueado ({legendaMotivo(motivoLinha)}):
                            troque o fornecedor desta linha.
                          </small>
                        ) : (
                          <small
                            className={
                              confirmadoLinha ? undefined : s.textoAlerta
                            }
                          >
                            {confirmadoLinha
                              ? "Oferta conhecida"
                              : "Sem oferta conhecida: fornecedor a confirmar"}
                            {ofertaLinha
                              ? " · Prazo de oferta: " +
                                (ofertaLinha.prazoDias == null
                                  ? "não informado"
                                  : plural(ofertaLinha.prazoDias, "dia", "dias"))
                              : ""}
                          </small>
                        )}
                        {temHistoricoLinha && (
                          <small className={s.marcaHistorico}>
                            Já forneceu (OC confirmada/parcial/recebida)
                          </small>
                        )}
                        {fornecedorLinha !== null && (
                          <small>
                            {rascunho.fornecedor === null
                              ? "Escolha explícita desta linha."
                              : fornecedorLinha === rascunho.fornecedor
                                ? "Escolha explícita igual ao padrão: esta linha não acompanha a troca do fornecedor padrão."
                                : "Escolha explícita desta linha: não acompanha a troca do fornecedor padrão."}
                          </small>
                        )}
                      </td>
                      <td data-label="Quantidade">
                        <span
                          className={s.quantidade}
                          data-erro={mostrarErro || undefined}
                        >
                          <input
                            id={campoId}
                            inputMode="decimal"
                            autoComplete="off"
                            value={texto}
                            placeholder="Informe"
                            aria-label={
                              "Quantidade de " +
                              item.descricao +
                              (unidade ? " em " + unidade : "")
                            }
                            aria-invalid={Boolean(mostrarErro) || undefined}
                            aria-describedby={
                              mostrarErro ? campoId + "-erro" : undefined
                            }
                            onChange={(e) =>
                              alterarItem(item.produto, e.target.value)
                            }
                            onBlur={() => tocar(item.produto)}
                          />
                          <span aria-hidden>{unidade}</span>
                        </span>
                        {mostrarErro && (
                          <small id={campoId + "-erro"} className={s.erroCampo}>
                            {leitura.erro}
                          </small>
                        )}
                        <small>
                          Sugestão{" "}
                          {item.sugestao === null
                            ? "sem dado"
                            : quantidade(item.sugestao, unidade)}
                          {item.sugestao !== null &&
                            item.sugestao > 0 &&
                            leitura.valor !== item.sugestao && (
                              <>
                                {" · "}
                                <button
                                  type="button"
                                  className={s.linkPequeno}
                                  onClick={() =>
                                    alterarItem(
                                      item.produto,
                                      textoQuantidade(item.sugestao)
                                    )
                                  }
                                >
                                  usar
                                </button>
                              </>
                            )}
                        </small>
                      </td>
                      <td data-label="Preço de compra" className={s.colPreco}>
                        <span
                          className={s.preco}
                          data-erro={mostrarErroPreco || undefined}
                        >
                          <span aria-hidden>R$</span>
                          <input
                            id={campoPrecoId}
                            inputMode="decimal"
                            autoComplete="off"
                            value={rascunho.itens[n].preco ?? ""}
                            placeholder="Informe"
                            aria-label={
                              "Preço de compra de " +
                              item.descricao +
                              (unidade ? " por " + unidade : "")
                            }
                            aria-invalid={
                              Boolean(mostrarErroPreco) || undefined
                            }
                            aria-describedby={
                              mostrarErroPreco
                                ? campoPrecoId + "-erro"
                                : undefined
                            }
                            onChange={(e) =>
                              setRascunho((r) =>
                                definirPrecoItem(
                                  r,
                                  item.produto,
                                  e.target.value
                                )
                              )
                            }
                            onBlur={() => tocar(item.produto)}
                          />
                          {unidade && <span aria-hidden>/{unidade}</span>}
                        </span>
                        {mostrarErroPreco && (
                          <small
                            id={campoPrecoId + "-erro"}
                            className={s.erroCampo}
                          >
                            {erroPreco}
                          </small>
                        )}
                        <small>
                          {subtotal !== null
                            ? "Subtotal: " + dinheiro.format(subtotal)
                            : "Sem subtotal"}
                        </small>
                        {fornecedorDaLinha && (
                          <small>
                            {custoLinha ? (
                              <>
                                Último custo real: {textoUltimoCusto(custoLinha)}
                                {Boolean(item.unidade.trim()) &&
                                  custoLinha.unidade.trim().toLowerCase() ===
                                    item.unidade.trim().toLowerCase() &&
                                  leituraPreco.valor !== custoLinha.valor && (
                                    <>
                                      {" · "}
                                      <button
                                        type="button"
                                        className={s.linkPequeno}
                                        aria-label={
                                          "Usar último custo real de " +
                                          item.descricao
                                        }
                                        onClick={() =>
                                          setRascunho((r) =>
                                            definirPrecoItem(
                                              r,
                                              item.produto,
                                              textoPreco(custoLinha.valor)
                                            )
                                          )
                                        }
                                      >
                                        usar
                                      </button>
                                    </>
                                  )}
                              </>
                            ) : (
                              "Sem custo real registrado"
                            )}
                          </small>
                        )}
                      </td>
                      <td data-label="Estoque">
                        <strong>{conhecido(item.saldo, unidade)}</strong>
                        <small>
                          Mín. {limite(item.minimo)} ·{" "}
                          {item.maximo === null
                            ? "sem máximo"
                            : "máx. " + limite(item.maximo)}
                        </small>
                        <small>
                          A caminho{" "}
                          {item.aCaminho === null
                            ? "desconhecido"
                            : quantidade(item.aCaminho, unidade)}
                        </small>
                      </td>
                      <td data-label="Consumo">
                        <strong>{media(item.mediaDia, unidade)}</strong>
                        <small>
                          Hoje: {coberturaItem(item, item.dias).toLowerCase()}
                        </small>
                      </td>
                      <td data-label="Nova cobertura">
                        <strong>
                          {coberturaItem(item, item.novaCobertura)}
                        </strong>
                        <small className={s.chegada} data-tom={chegada.tom}>
                          {chegada.texto}
                        </small>
                        <small>
                          {mediaProduto === null
                            ? "Sem média do produto na filial"
                            : "Média do produto na filial: " +
                              textoDias(mediaProduto)}
                        </small>
                      </td>
                      <td data-label="Excesso">
                        <strong
                          data-alerta={(item.excesso ?? 0) > 0 || undefined}
                        >
                          {item.excesso === null
                            ? "Indeterminado"
                            : quantidade(item.excesso, unidade)}
                        </strong>
                        <small>
                          {item.preco === null
                            ? "Sem preço de venda"
                            : item.excesso === null || item.excesso === 0
                              ? "Venda " +
                                dinheiro.format(item.preco) +
                                " / " +
                                unidade
                              : item.valorExcesso === null
                                ? "Sem preço de venda"
                                : "Excesso a preço de venda " +
                                  dinheiro.format(item.valorExcesso)}
                        </small>
                      </td>
                      <td>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={"Remover " + item.descricao}
                          title="Remover item"
                          onClick={() =>
                            setRascunho((r) => ({
                              ...r,
                              itens: r.itens.filter(
                                (i) => i.produto !== item.produto
                              ),
                            }))
                          }
                        >
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className={s.nota}>
          Nova cobertura = (disponível + a caminho + quantidade) ÷ consumo médio
          diário, sem descontar as vendas até a chegada. Excesso = disponível +
          a caminho + quantidade − máximo. Entrega no dia da falta conta como
          risco. Preço de compra é custo negociado por unidade do item; o preço
          de venda aparece só no excesso. Último custo real vem das OCs
          confirmadas, parciais ou recebidas, na unidade de compra da OC.
        </p>
      </section>

      <aside className={s.resumo} aria-labelledby={ids + "resumo"}>
        <h4 id={ids + "resumo"}>Resumo da simulação</h4>
        <dl>
          <div>
            <dt>Itens</dt>
            <dd>{rascunho.itens.length}</dd>
          </div>
          <div>
            <dt>Quantidade</dt>
            <dd>
              {resumo.porUnidade.map((u) => (
                <span key={u.unidade}>
                  {quantidade(u.quantidade, u.unidade)}
                </span>
              ))}
              {!resumo.porUnidade.length && "—"}
            </dd>
          </div>
          <div>
            <dt>Excesso sobre o máximo</dt>
            <dd>
              {resumo.porUnidade.map((u) => (
                <span key={u.unidade} data-alerta={u.excesso > 0 || undefined}>
                  {quantidade(u.excesso, u.unidade)}
                  {u.excessoIncompleto && <small> parcial</small>}
                </span>
              ))}
              {!resumo.porUnidade.length && "—"}
            </dd>
          </div>
          <div>
            <dt>Excesso a preço de venda</dt>
            <dd>
              <ValorExcesso
                valor={resumo.valorExcesso}
                completo={resumo.valorCompleto}
                semValor={resumo.itensSemValor}
              />
            </dd>
          </div>
          <div>
            <dt>Custo negociado (compra)</dt>
            <dd>
              <ValorCusto custo={custoTotal} vazio="Sem preço negociado" />
            </dd>
          </div>
          <div>
            <dt>Previsão geral</dt>
            <dd>
              {previsao ? dataBR(previsao) : "Sem data"}
              {previsao && (
                <small>
                  {manual
                    ? base?.previsao === previsao
                      ? "Data salva no rascunho"
                      : "Ajuste manual"
                    : "Pelo prazo de oferta dos fornecedores"}
                </small>
              )}
            </dd>
          </div>
        </dl>
        <ResumoGrupos grupos={grupos} />
        <ul className={s.sinais}>
          {resumo.emRisco > 0 && (
            <li data-tom="falta">
              {plural(resumo.emRisco, "item pode", "itens podem")} faltar até a
              chegada
            </li>
          )}
          {resumo.indeterminados > 0 && (
            <li data-tom="atraso">
              {plural(resumo.indeterminados, "item", "itens")} com risco
              indeterminado
            </li>
          )}
          {resumo.comOrdemAberta > 0 && (
            <li data-tom="atraso">
              {plural(resumo.comOrdemAberta, "item já tem", "itens já têm")} OC
              em aberto
            </li>
          )}
          {aConfirmar.length > 0 && (
            <li data-tom="atraso">
              Fornecedor a confirmar em{" "}
              {plural(aConfirmar.length, "item", "itens")}
            </li>
          )}
          {semFornecedor > 0 && (
            <li data-tom="atraso">
              {plural(semFornecedor, "item sem", "itens sem")} fornecedor
              definido
            </li>
          )}
          {resumo.comPendencia > 0 && (
            <li data-tom="neutro">
              {plural(resumo.comPendencia, "item", "itens")} com dado incerto
            </li>
          )}
        </ul>
        {pendenciasEnvio.length > 0 && (
          <div className={s.checklist} data-tentou={tentou || undefined}>
            <strong>Para enviar</strong>
            <ul>
              {pendenciasEnvio.slice(0, 6).map((e) => (
                <li key={e}>{e}</li>
              ))}
              {pendenciasEnvio.length > 6 && (
                <li>e mais {pendenciasEnvio.length - 6}</li>
              )}
            </ul>
          </div>
        )}
        {tentou && erros.salvar.length > 0 && (
          <p className={s.erroCampo} role="alert">
            {erros.salvar[0]}
          </p>
        )}
        <div className={s.botoes}>
          <Button type="submit" disabled={bloqueio}>
            <Send />
            {enviando === "enviar" ? "Enviando…" : "Enviar para aprovação"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={bloqueio}
            onClick={() => void executar("salvar")}
          >
            {enviando === "salvar" ? "Salvando…" : "Salvar rascunho"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={bloqueio}
            onClick={() =>
              sujo || !base ? setConfirmar("cancelar") : cancelar()
            }
          >
            Cancelar
          </Button>
        </div>
        <small className={s.rodapeResumo}>
          <ShieldCheck size={13} aria-hidden /> Simulação interna. Não emite OC
          no ERP.
        </small>
      </aside>

      {avisoAdicionar && (
        <AvisoOrdem
          alvo={avisoAdicionar.alvo}
          hoje={dados.hoje}
          nomeFornecedor={(id) =>
            id
              ? (fornecedores.get(id)?.nome ?? "Fornecedor não informado")
              : ""
          }
          onCancelar={() => setAvisoAdicionar(null)}
          onContinuar={() => {
            const produto = avisoAdicionar.produto
            setAvisoAdicionar(null)
            incluirProduto(produto)
          }}
          onAbrirOrdem={(ordem) => {
            setAvisoAdicionar(null)
            abrirOrdem?.(ordem)
          }}
        />
      )}

      {confirmar && (
        <Dialog
          open
          onOpenChange={(aberto) => {
            if (!aberto && !bloqueio) setConfirmar(null)
          }}
        >
          <DialogContent className="rounded-2xl sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {confirmar === "enviar"
                  ? "Enviar para aprovação?"
                  : base
                    ? "Descartar alterações?"
                    : "Descartar simulação?"}
              </DialogTitle>
              <DialogDescription>
                {confirmar === "enviar"
                  ? "A proposta fica pendente e deixa de ser editável. Quem aprova decide internamente. Nenhuma ordem de compra é emitida no ERP."
                  : base
                    ? "As alterações não salvas deste rascunho serão perdidas. A versão salva continua disponível."
                    : "A simulação não foi salva e será perdida. A seleção da Reposição será limpa."}
              </DialogDescription>
            </DialogHeader>
            {confirmar === "enviar" && (
              <p className={s.confirmacao}>
                {plural(rascunho.itens.length, "item", "itens")} ·{" "}
                {grupos.filter((g) => g.fornecedor).length === 0
                  ? "Sem fornecedor"
                  : grupos
                      .filter((g) => g.fornecedor)
                      .map(
                        (g) =>
                          g.nome +
                          " (" +
                          plural(g.itens.length, "item", "itens") +
                          ")"
                      )
                      .join(", ")}{" "}
                · entrega {dataBR(previsao)}
                {resumo.emRisco > 0 && (
                  <strong>
                    {" "}
                    · {plural(resumo.emRisco, "item", "itens")} com risco até a
                    chegada
                  </strong>
                )}
                {aConfirmar.length > 0 && (
                  <strong>
                    {" "}
                    · fornecedor a confirmar em{" "}
                    {plural(aConfirmar.length, "item", "itens")}
                  </strong>
                )}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmar(null)}
              >
                Voltar
              </Button>
              {confirmar === "enviar" ? (
                <Button type="button" onClick={() => void executar("enviar")}>
                  <Send /> Enviar
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    setConfirmar(null)
                    cancelar()
                  }}
                >
                  Descartar
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </form>
  )
}
