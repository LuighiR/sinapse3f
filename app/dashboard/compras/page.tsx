"use client"

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { useRouter } from "next/navigation"
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  FileSpreadsheet,
  Layers,
  ListFilter,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingCart,
  SortAsc,
  SortDesc,
  Warehouse,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { Button } from "@/components/ui/button"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { useAuth } from "@/lib/auth-context"
import { api, ApiError } from "@/lib/api"
import { userFacingError } from "@/lib/api-errors"
import { ConsultaProdutos } from "./consulta-produtos"
import { AvisoOrdem, type AlvoAvisoOrdem } from "./aviso-ordem"
import { adiar } from "./consulta-fila"
import { Detalhes, type Detalhe } from "./detalhes"
import { exportarReposicao } from "./exportar-reposicao"
import {
  CARTOES,
  LIMITE_BUSCA,
  ORDENS,
  PADRAO,
  alternarFiltro,
  RAPIDOS,
  SITUACOES_LEGADAS,
  fonteDetalhe,
  opcoesFamilia,
  precisaCompleto,
  proximaOrdenacao,
  revalidaCompleto,
  rotaFila,
  rotaItem,
  situacaoVazia,
  type OrdemFila,
  type RespostaFila,
} from "./fila"
import {
  AlertaDoDia,
  AlertasLegados,
  FiltrosRapidos,
  Indicadores,
  Paginacao,
  Vazio,
} from "./fila-tela"
import type { PropostaConversao } from "./conversao"
import {
  dataBR,
  normalizar,
  plural,
  porId,
  type Dialogo,
  type Painel,
  type Posicao,
} from "./modelo"
import {
  agruparOrdens,
  filtrarOrdens,
  propsConversaoProposta,
  type GrupoOrdem,
} from "./ordens-calculo"
import { Propostas } from "./propostas"
import { Relatorios } from "./relatorios"
import {
  LIMITE_SELECAO,
  chave,
  desmarcarVarias,
  gruposDisponiveis,
  ordensEmAberto,
  resolver,
  selecionarVarias,
  separarComOrdem,
  type Item,
  type OrdemEmAberto,
} from "./reposicao"
import { Simulador } from "./simulador"
import { TabelaOrdens } from "./tabela-ordens"
import { TabelaReposicao } from "./tabela-reposicao"
import { useCompleto, useFila } from "./use-fila"
import s from "./compras.module.css"
import f from "./fila.module.css"

type Secao =
  | "Reposição"
  | "Produtos"
  | "Ordens de compra"
  | "Propostas"
  | "Relatórios"

const titulos: Record<Secao, string> = {
  Reposição: "Fila de reposição",
  Produtos: "Consulta de produtos",
  "Ordens de compra": "Ordens de compra",
  Propostas: "Propostas de compra",
  Relatórios: "Relatórios",
}
// Referência estável para não recriar a seleção a cada renderização.
const NENHUM: Item[] = []
const DESCARTE =
  "Há uma proposta em edição. Sair agora descarta as alterações não salvas. Deseja sair?"
// Filtros da fila sem repetir chaves entre filtros rápidos e cartões.
const FILTROS_FILA = [...RAPIDOS, ...CARTOES].filter(
  (item, i, lista) => lista.findIndex((x) => x.chave === item.chave) === i
)

// Ficha aberta: dados próprios (GET /compras/item ou resultado de mutação)
// ou null para usar o painel completo da aba.
type Ficha = { alvo: Detalhe; dados: Painel | null }
type PendenciaAvisoOrdem = {
  alvo: AlvoAvisoOrdem
  todos: Item[]
  semOrdem: Item[]
}

export default function ComprasPage() {
  const { session } = useAuth()
  const router = useRouter()
  const [aba, setAba] = useState<Secao>("Reposição")
  const [filial, setFilial] = useState("")
  // Busca e situação das abas Produtos e Ordens de compra.
  const [buscaAba, setBuscaAba] = useState("")
  const [situacaoOC, setSituacaoOC] = useState("")
  const [textoFila, setTextoFila] = useState("")
  const [agrupar, setAgrupar] = useState(false)
  const [recolhidos, setRecolhidos] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [expandida, setExpandida] = useState("")
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [abrindoFicha, setAbrindoFicha] = useState(false)
  const [dialogo, setDialogo] = useState<Dialogo | null>(null)
  // A seleção guarda produto/filial e a empresa em que foi feita. Atravessa
  // páginas; os objetos completos vêm da leitura mais recente quando precisa.
  const [selecao, setSelecao] = useState({ escopo: "", itens: NENHUM })
  const [avisoOrdem, setAvisoOrdem] = useState<PendenciaAvisoOrdem | null>(null)
  const [editando, setEditando] = useState(false)
  const [exportando, setExportando] = useState(false)
  // Trava síncrona contra duplo clique/toque antes de o botão desabilitar.
  const salvandoRef = useRef(false)
  const permitido =
    session?.tenantId === process.env.NEXT_PUBLIC_COMPRAS_TENANT_ID
  const escopo = session?.tenantId ?? ""
  const acesso = useMemo(
    () =>
      session && permitido
        ? { tenantId: session.tenantId, token: session.accessToken }
        : null,
    [session, permitido]
  )
  // A fila só é lida com a Reposição aberta; edição e diálogo pausam a revalidação.
  const fila = useFila(
    acesso,
    aba === "Reposição",
    !!dialogo || editando || !!avisoOrdem
  )
  // Produtos, OC e Relatórios revalidam a cada 60 s, pausando na edição.
  const completo = useCompleto(
    acesso,
    revalidaCompleto(aba) && !dialogo && !editando
  )
  const [buscaAdiada] = useState(() =>
    adiar((texto: string) => fila.mudar({ busca: texto }), 300)
  )
  const carregarCompleto = completo.carregar
  const temCompleto = !!completo.dados

  useEffect(() => {
    if (!session) router.replace("/login")
  }, [session, router])

  // Abas que usam o painel completo recarregam ao entrar. A Reposição nunca.
  useEffect(() => {
    if (!acesso || !precisaCompleto(aba, false)) return
    const t = window.setTimeout(() => void carregarCompleto(), 0)
    return () => window.clearTimeout(t)
  }, [acesso, aba, carregarCompleto])

  // Edição da demonstração precisa do painel completo e da sua versão.
  useEffect(() => {
    if (!acesso || !dialogo || temCompleto) return
    const t = window.setTimeout(() => void carregarCompleto(), 0)
    return () => window.clearTimeout(t)
  }, [acesso, dialogo, temCompleto, carregarCompleto])

  useEffect(() => () => buscaAdiada.cancelar(), [buscaAdiada])

  // Fechar ou recarregar a página com proposta em edição pede confirmação.
  useEffect(() => {
    if (!editando) return
    const avisar = (evento: BeforeUnloadEvent) => {
      evento.preventDefault()
    }
    window.addEventListener("beforeunload", avisar)
    return () => window.removeEventListener("beforeunload", avisar)
  }, [editando])

  const itensAtivos = selecao.escopo === escopo ? selecao.itens : NENHUM
  const estoqueCompleto = completo.dados?.estoque
  const resolvidas = useMemo(
    () => resolver(itensAtivos.map(chave), estoqueCompleto ?? []),
    [itensAtivos, estoqueCompleto]
  )

  if (!session) return null
  const credenciais = { tenantId: session.tenantId, token: session.accessToken }
  const resposta = fila.resposta
  const base: Painel | null = resposta?.painel ?? completo.dados
  const gestao = !!base && (base.podePlanejar || base.podeAprovar)
  const secoes: Secao[] = [
    "Reposição",
    "Produtos",
    "Ordens de compra",
    ...(gestao ? (["Propostas"] as const) : []),
    "Relatórios",
  ]
  // Sem permissão de gestão, a aba Propostas some e a tela volta à Reposição.
  const atual: Secao = aba === "Propostas" && !gestao ? "Reposição" : aba
  const naFila = atual === "Reposição"
  const travarFilial = atual === "Propostas" && editando
  const params = fila.params
  const erro = naFila ? fila.erro : completo.erro
  const buscando = naFila ? fila.carregando : completo.carregando
  const atualizado = naFila ? fila.atualizado : completo.atualizado
  const recarregar = () =>
    void (naFila ? fila.recarregar() : completo.carregar())

  function definirSelecao(itens: Item[]) {
    setSelecao({ escopo, itens })
  }
  function limparSelecao() {
    definirSelecao([])
  }
  function nomeFilial(id: string) {
    return base?.filiais.find((x) => x.id === id)?.nome ?? id
  }
  function sairDaEdicao() {
    if (atual !== "Propostas" || !editando) return true
    if (!window.confirm(DESCARTE)) return false
    setEditando(false)
    return true
  }
  function mudarAba(secao: Secao) {
    if (secao !== atual && !sairDaEdicao()) return
    setAba(secao)
    setBuscaAba("")
    setSituacaoOC("")
  }
  // Trocar para outra filial limpa a seleção. Voltar a "Todas" ou à mesma
  // filial preserva, pois os itens continuam válidos.
  function mudarFilial(id: string) {
    setFilial(id)
    fila.mudar({ filial: id })
    const destino = itensAtivos[0]?.filial
    if (id && destino && destino !== id) {
      limparSelecao()
      toast.info("Seleção limpa ao trocar de filial.")
    }
  }
  function buscarNaFila(texto: string, imediato = false) {
    const limitado = texto.slice(0, LIMITE_BUSCA)
    setTextoFila(limitado)
    if (imediato) {
      buscaAdiada.cancelar()
      fila.mudar({ busca: limitado })
    } else buscaAdiada(limitado)
  }
  function filtrar(chaveFiltro: string) {
    fila.mudar({
      filtro: alternarFiltro(params.filtro, chaveFiltro),
    })
  }
  function limparFiltros() {
    buscaAdiada.cancelar()
    setTextoFila("")
    setFilial("")
    fila.mudar({ ...PADRAO })
  }
  function aplicarSelecao(candidatas: Item[]) {
    const resultado = selecionarVarias(itensAtivos, candidatas, nomeFilial)
    if ("erro" in resultado) {
      toast.error(resultado.erro)
      return
    }
    const novos = candidatas
      .filter((p) => !itensAtivos.some((i) => chave(i) === chave(p)))
      .map(({ produto, filial }) => ({ produto, filial }))
    if (novos.length) definirSelecao([...itensAtivos, ...novos])
  }
  function abrirAvisoItem(p: Posicao, ordens: OrdemEmAberto[]) {
    const prod = resposta?.painel.produtos.find((x) => x.id === p.produto)
    setAvisoOrdem({
      alvo: {
        modo: "item",
        produto: p.produto,
        descricao: prod?.descricao ?? "Produto " + p.produto,
        filialNome: nomeFilial(p.filial),
        ordens,
      },
      todos: [p],
      semOrdem: [],
    })
  }
  function marcar(p: Posicao, marcado: boolean) {
    if (!marcado) {
      definirSelecao(itensAtivos.filter((i) => chave(i) !== chave(p)))
      return
    }
    const resultado = selecionarVarias(itensAtivos, [p], nomeFilial)
    if ("erro" in resultado) {
      toast.error(resultado.erro)
      return
    }
    if (itensAtivos.some((i) => chave(i) === chave(p))) return
    const abertas = ordensEmAberto(p, resposta?.painel.ordens ?? [])
    if (!abertas.length) {
      aplicarSelecao([p])
      return
    }
    abrirAvisoItem(p, abertas)
  }
  function marcarVarias(lista: Posicao[], marcado: boolean) {
    if (!marcado) {
      const restantes = new Set(desmarcarVarias(itensAtivos.map(chave), lista))
      definirSelecao(itensAtivos.filter((i) => restantes.has(chave(i))))
      return
    }
    const resultado = selecionarVarias(itensAtivos, lista, nomeFilial)
    if ("erro" in resultado) {
      toast.error(resultado.erro)
      return
    }
    const novas = lista.filter(
      (p) => !itensAtivos.some((i) => chave(i) === chave(p))
    )
    if (!novas.length) return
    const { comOrdem, semOrdem } = separarComOrdem(
      novas,
      resposta?.painel.ordens ?? []
    )
    if (!comOrdem.length) {
      aplicarSelecao(novas)
      return
    }
    if (novas.length === 1) {
      abrirAvisoItem(comOrdem[0].item, comOrdem[0].ordens)
      return
    }
    const produtosFila = porId(resposta?.painel.produtos ?? [])
    setAvisoOrdem({
      alvo: {
        modo: "lote",
        total: novas.length,
        filialNome: nomeFilial(novas[0].filial),
        comOrdem: comOrdem.map(({ item, ordens }) => {
          const prod = produtosFila.get(item.produto)
          return {
            produto: item.produto,
            codigo: prod?.codigo ?? "—",
            descricao: prod?.descricao ?? "Produto " + item.produto,
            ordens,
          }
        }),
        semOrdemTotal: semOrdem.length,
      },
      todos: novas,
      semOrdem,
    })
  }
  function simular() {
    if (!base?.podePlanejar || !itensAtivos.length) return
    setAba("Propostas")
  }
  function repor(produto: string, destino: string) {
    const codigo = completo.dados?.produtos.find((p) => p.id === produto)?.codigo
    mudarAba("Reposição")
    mudarFilial(destino)
    buscarNaFila(codigo ?? "", true)
    fila.mudar({ filtro: "todos", filial: destino })
  }
  function alternarGrupo(nome: string) {
    setRecolhidos((atuais) => {
      const proximos = new Set(atuais)
      if (!proximos.delete(nome)) proximos.add(nome)
      return proximos
    })
  }

  // Na fila, a ficha do produto (com séries) só é lida ao abrir, por produto.
  // Uma OC precisa de todos os seus itens, inclusive de outros produtos e fora
  // da página: só nesse clique a Reposição lê o painel completo.
  async function abrirFicha(alvo: Detalhe) {
    if (fonteDetalhe(atual, alvo) === "completo") {
      if (completo.dados && !naFila) {
        setFicha({ alvo, dados: null })
        return
      }
      setAbrindoFicha(true)
      const painel = await completo.carregar()
      setAbrindoFicha(false)
      if (painel) setFicha({ alvo, dados: painel })
      else toast.error("Não foi possível abrir a ordem de compra. Tente novamente.")
      return
    }
    const produto = "produto" in alvo ? alvo.produto : ""
    setAbrindoFicha(true)
    try {
      const item = await api<Painel>(rotaItem(produto), {
        ...credenciais,
        cache: "no-store",
      })
      setFicha({ alvo, dados: item })
    } catch (error) {
      toast.error(
        error instanceof ApiError && error.status === 404
          ? "Produto não encontrado nesta leitura. Atualize a fila."
          : userFacingError(error, "Não foi possível abrir a ficha.")
      )
    } finally {
      setAbrindoFicha(false)
    }
  }

  // Excel integral do filtro: lido só no clique, sem séries.
  async function exportar() {
    if (!resposta?.total || exportando) return
    setExportando(true)
    try {
      const todos = await api<RespostaFila>(rotaFila(params, "excel"), {
        ...credenciais,
        cache: "no-store",
      })
      await exportarReposicao(todos.painel, todos.painel.estoque)
      toast.success(
        "Planilha gerada com " +
          plural(todos.painel.estoque.length, "posição", "posições") +
          " do filtro atual."
      )
    } catch (error) {
      toast.error(
        userFacingError(
          error,
          "Não foi possível gerar a planilha. Tente novamente."
        )
      )
    } finally {
      setExportando(false)
    }
  }

  function descreverOCs(resultado: Painel, grupos: GrupoOrdem[]) {
    const nomes = porId(resultado.fornecedores)
    return grupos
      .map((grupo) => {
        const fornecedor = nomes.get(grupo.base.fornecedor ?? "")?.nome
        return "OC " + grupo.numero + (fornecedor ? " (" + fornecedor + ")" : "")
      })
      .join(", ")
  }

  async function salvar(comando: Record<string, unknown>) {
    const dados = completo.dados
    if (!dados?.editavel) return
    if (salvandoRef.current)
      throw Error("Já existe uma operação em andamento. Aguarde terminar.")
    salvandoRef.current = true
    const idsAnteriores = new Set(dados.ordens.map((item) => item.id))
    try {
      const resultado = await api<Painel>("/compras/demonstracao", {
        ...credenciais,
        method: "POST",
        body: JSON.stringify({ ...comando, versao: dados.versao }),
      })
      completo.definir(resultado)
      setDialogo(null)
      if (comando.tipo === "restaurar" || comando.tipo === "produto") {
        setFicha(null)
        setFilial("")
        mudarAba("Reposição")
      }
      if (comando.tipo === "restaurar") {
        limparSelecao()
        limparFiltros()
      }
      if (comando.tipo === "produto") {
        buscarNaFila(String(comando.codigo), true)
        fila.mudar({ filtro: "todos", filial: "" })
      }
      const novas = agruparOrdens(
        resultado.ordens.filter((item) => !idsAnteriores.has(item.id))
      )
      if (comando.tipo === "ordemLote") {
        // Abre a ficha da OC recém-criada com o painel devolvido pela API.
        if (novas[0]) setFicha({ alvo: { ordem: novas[0].id }, dados: resultado })
        else if (ficha?.dados) setFicha({ ...ficha, dados: resultado })
      } else if (comando.tipo === "converterProposta") {
        // Permanece na aba atual; o painel atualizado leva as OCs vinculadas
        // para Propostas e Ordens. A ficha aberta, se houver, também atualiza.
        if (ficha?.dados) setFicha({ ...ficha, dados: resultado })
      } else if (ficha?.dados) setFicha({ ...ficha, dados: resultado })
      // Revalida a fila e relê o painel completo (ordens, saldos, versão)
      // depois da mutação, sem substituir a fila pelo painel.
      void fila.recarregar()
      void completo.carregar()
      toast.success(
        comando.tipo === "restaurar"
          ? "Exemplos restaurados."
          : comando.tipo === "ordemLote"
            ? novas[0]
              ? "Ordem de compra simulada OC " + novas[0].numero + " criada."
              : "Demonstração atualizada."
            : comando.tipo === "converterProposta"
              ? novas.length
                ? (novas.length === 1
                    ? "Proposta convertida em 1 ordem simulada: "
                    : "Proposta convertida em " +
                      novas.length +
                      " ordens simuladas: ") + descreverOCs(resultado, novas)
                : "Proposta convertida."
              : "Demonstração atualizada."
      )
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 400 &&
        comando.tipo === "converterProposta" &&
        error.serverMessage
      ) {
        // A API identifica o item bloqueado (ex.: não estocado) pelo código
        // do produto; só a conversão da demo repassa essa mensagem de domínio.
        throw Error(error.serverMessage)
      }
      if (error instanceof ApiError && error.status === 409) {
        if (comando.tipo === "converterProposta") {
          void completo.carregar()
          throw Error(
            "A proposta já foi convertida ou mudou desde a sua leitura. O painel foi atualizado com as ordens vinculadas; nada foi convertido de novo."
          )
        }
        throw Error(
          "Confira se o código já existe ou se outra pessoa alterou os exemplos. Feche e tente novamente."
        )
      }
      throw Error(
        userFacingError(
          error,
          comando.tipo === "converterProposta"
            ? "Não foi possível converter a proposta. Confira os dados e tente novamente."
            : "Confira os valores e o saldo disponível antes de tentar novamente."
        )
      )
    } finally {
      salvandoRef.current = false
    }
  }

  const dadosCompletos = completo.dados
  const posicoes = resposta?.painel.estoque ?? []
  const familias = resposta?.grupos ?? []
  const opcoesGrupo = opcoesFamilia(resposta)
  const agrupada = agrupar && familias.length > 0
  const naPagina = new Set(posicoes.map(chave))
  const foraDaPagina = itensAtivos.filter((p) => !naPagina.has(chave(p))).length
  const loteVisivel = selecionarVarias(itensAtivos, posicoes, nomeFilial)
  const marcadasVisiveis = posicoes.filter((p) =>
    itensAtivos.some((i) => chave(i) === chave(p))
  ).length
  const vazio = resposta ? situacaoVazia(resposta, params) : null
  const filialSelecao = itensAtivos[0]?.filial

  const termo = normalizar(buscaAba)
  const encontrados = new Set(
    (dadosCompletos?.produtos ?? [])
      .filter((p) =>
        normalizar(
          [p.codigo, p.descricao, p.referencia, p.barras].join(" ")
        ).includes(termo)
      )
      .map((p) => p.id)
  )
  const fornecedores = porId(dadosCompletos?.fornecedores ?? [])
  // Agrupa por OC e mantém a ordem inteira quando um item casa com a busca.
  const ordens = filtrarOrdens(dadosCompletos?.ordens ?? [], {
    filial,
    situacao: situacaoOC,
    encontrados: termo ? encontrados : null,
    termo,
    nomeFornecedor: (id) => fornecedores.get(id ?? "")?.nome ?? "",
  })
  const fichaDados = ficha ? (ficha.dados ?? dadosCompletos) : null

  const leitura = (
    <div className={s.atualizacao}>
      <span>
        {atualizado
          ? (erro ? "Leitura anterior" : "Consultado") + " às " + atualizado
          : "Consultando…"}
      </span>
      <Button
        size="icon-sm"
        variant="ghost"
        title="Atualizar"
        aria-label="Atualizar dados"
        disabled={buscando}
        onClick={recarregar}
      >
        <RefreshCw className={buscando ? "animate-spin" : ""} />
      </Button>
    </div>
  )
  const estilo = {
    "--sidebar-width": "15rem",
    "--header-height": "3.25rem",
  } as CSSProperties
  const aguardandoCompleto = !naFila && !dadosCompletos

  return (
    <SidebarProvider style={estilo}>
      <AppSidebar variant="inset" />
      <SidebarInset className="min-w-0">
        <SiteHeader title="Compras" />
        <div className={s.painel}>
          {!permitido && (
            <p>O módulo de Compras está indisponível para esta empresa.</p>
          )}
          {erro && (
            <div className={s.erro} role="alert">
              <span>
                {erro}{" "}
                {(naFila ? resposta : dadosCompletos) &&
                  "Exibindo a última leitura."}
              </span>
              <Button variant="outline" onClick={recarregar}>
                Tentar novamente
              </Button>
            </div>
          )}
          {permitido && !base && !erro && (
            <p role="status">Consultando a fila de reposição…</p>
          )}
          {permitido && base && (
            <>
              <div className={s.cabecalho}>
                <div className={s.titulo}>
                  <div className={s.empresa}>
                    {session.tenantName}
                    <span data-demo={base.demo || undefined}>
                      {base.demo ? "Demonstração" : "Somente leitura"}
                    </span>
                  </div>
                  <h2>{titulos[atual]}</h2>
                </div>
                <div className={s.acoes}>
                  <label
                    className={s.filial}
                    title={
                      travarFilial
                        ? "Conclua ou cancele a proposta para trocar a filial."
                        : undefined
                    }
                  >
                    <Warehouse size={17} aria-hidden />
                    <select
                      aria-label="Filial"
                      value={filial}
                      disabled={travarFilial}
                      onChange={(e) => mudarFilial(e.target.value)}
                    >
                      <option value="">Todas as filiais</option>
                      {base.filiais.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  {leitura}
                  {naFila && (
                    <Button
                      variant="outline"
                      disabled={!resposta?.total || exportando}
                      title={
                        resposta?.total
                          ? "Exporta as " +
                            resposta.total +
                            " posições do filtro atual, todas as páginas"
                          : "Nenhuma posição no filtro atual"
                      }
                      onClick={exportar}
                    >
                      <FileSpreadsheet />
                      {exportando ? "Gerando…" : "Exportar Excel"}
                    </Button>
                  )}
                  {naFila && base.podePlanejar && (
                    <Button
                      disabled={!itensAtivos.length}
                      title={
                        itensAtivos.length
                          ? "Abrir a simulação com os itens selecionados"
                          : "Marque itens de uma filial na lista"
                      }
                      onClick={simular}
                    >
                      <ShoppingCart />
                      Simular compra ({itensAtivos.length})
                    </Button>
                  )}
                  {base.editavel &&
                    (atual === "Produtos" || atual === "Ordens de compra") && (
                      <Button
                        onClick={() =>
                          setDialogo(
                            atual === "Produtos"
                              ? { tipo: "produto", filial }
                              : { tipo: "ordem", filial }
                          )
                        }
                      >
                        <Plus />
                        {atual === "Produtos" ? "Adicionar produto" : "Nova OC"}
                        <span className={s.demo}>Demo</span>
                      </Button>
                    )}
                </div>
              </div>
              <nav aria-label="Seções de Compras" className={s.abas}>
                {secoes.map((secao) => (
                  <button
                    type="button"
                    key={secao}
                    aria-current={atual === secao ? "page" : undefined}
                    onClick={() => mudarAba(secao)}
                  >
                    {secao}
                    {secao === "Propostas" && itensAtivos.length > 0 && (
                      <span className={s.contador}>{itensAtivos.length}</span>
                    )}
                  </button>
                ))}
              </nav>
              {naFila && resposta && (
                <>
                  <Indicadores
                    contagens={resposta.contagens}
                    filtro={params.filtro}
                    filtrar={filtrar}
                  />
                  <FiltrosRapidos
                    contagens={resposta.contagens}
                    filtro={params.filtro}
                    filtrar={(c) => fila.mudar({ filtro: c })}
                  />
                  <AlertasLegados
                    contagens={resposta.contagens}
                    filtro={params.filtro}
                    filtrar={filtrar}
                  />
                  <AlertaDoDia
                    monitor={resposta.monitor}
                    filiais={resposta.painel.filiais}
                    filtro={params.filtro}
                    verTodos={(c) => fila.mudar({ filtro: c })}
                    abrir={({ produto, filial }) =>
                      void abrirFicha({ produto, filial })
                    }
                  />
                </>
              )}
              {aguardandoCompleto && (
                <p role="status" className={f.status}>
                  Carregando dados de {atual.toLowerCase()}…
                </p>
              )}
              {atual === "Relatórios" && dadosCompletos && (
                <Relatorios
                  dados={dadosCompletos}
                  filial={filial}
                  abrir={(produto, destino) =>
                    void abrirFicha({ produto, filial: destino })
                  }
                />
              )}
              {atual === "Propostas" && dadosCompletos && (
                <Propostas
                  dados={dadosCompletos}
                  filial={filial}
                  selecao={resolvidas.posicoes}
                  limparSelecao={limparSelecao}
                  voltar={() => {
                    // Saída voluntária após salvar ou cancelar: nunca pede
                    // confirmação, mesmo que emEdicao ainda não tenha chegado.
                    setEditando(false)
                    setAba("Reposição")
                  }}
                  emEdicao={setEditando}
                  abrirOrdem={(ordem) => void abrirFicha({ ordem })}
                  {...propsConversaoProposta(
                    dadosCompletos,
                    (proposta: PropostaConversao) =>
                      setDialogo({ tipo: "converterProposta", proposta })
                  )}
                />
              )}
              {naFila && resposta && (
                <section className={s.bloco}>
                  <div className={s.ferramentas}>
                    <label className={s.pesquisa}>
                      <Search size={17} aria-hidden />
                      <input
                        type="search"
                        value={textoFila}
                        maxLength={LIMITE_BUSCA}
                        onChange={(e) => buscarNaFila(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") buscarNaFila(textoFila, true)
                        }}
                        aria-label="Pesquisar na fila"
                        placeholder="Código, descrição, família, fornecedor ou filial"
                      />
                      {textoFila && (
                        <button
                          type="button"
                          className={s.link}
                          aria-label="Limpar busca"
                          title="Limpar busca"
                          onClick={() => buscarNaFila("", true)}
                        >
                          <X size={16} aria-hidden />
                        </button>
                      )}
                    </label>
                    {opcoesGrupo.length > 0 && (
                      <label className={s.filial}>
                        <Layers size={16} aria-hidden />
                        <select
                          aria-label="Família"
                          value={params.grupo}
                          onChange={(e) => fila.mudar({ grupo: e.target.value })}
                        >
                          <option value="">Todas as famílias</option>
                          {opcoesGrupo.map((o) => (
                            <option key={o.valor} value={o.valor}>
                              {o.titulo}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className={s.filial}>
                      <ListFilter size={16} aria-hidden />
                      <select
                        aria-label="Situação"
                        value={params.filtro}
                        onChange={(e) => fila.mudar({ filtro: e.target.value })}
                      >
                        <optgroup label="Fila">
                          {FILTROS_FILA.map((i) => (
                            <option key={i.chave} value={i.chave}>
                              {i.titulo}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Situação, previsão e demanda">
                          {SITUACOES_LEGADAS.map((i) => (
                            <option key={i.chave} value={i.chave}>
                              {i.titulo}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </label>
                    <div className={s.ordenacao}>
                      <label className={s.filial}>
                        {params.direcao === "desc" ? (
                          <SortDesc size={16} aria-hidden />
                        ) : (
                          <SortAsc size={16} aria-hidden />
                        )}
                        <select
                          aria-label="Ordenar por"
                          value={params.ordem}
                          onChange={(e) =>
                            fila.mudar({ ordem: e.target.value as OrdemFila })
                          }
                        >
                          {ORDENS.map((o) => (
                            <option key={o.chave} value={o.chave}>
                              {o.titulo}
                            </option>
                          ))}
                        </select>
                      </label>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className={s.inverterOrdem}
                        aria-label={
                          params.direcao === "asc"
                            ? "Sentido crescente. Inverter ordenação"
                            : "Sentido decrescente. Inverter ordenação"
                        }
                        title={
                          params.direcao === "asc"
                            ? "Sentido crescente (clique para inverter)"
                            : "Sentido decrescente (clique para inverter)"
                        }
                        onClick={() =>
                          fila.mudar({
                            direcao: params.direcao === "asc" ? "desc" : "asc",
                          })
                        }
                      >
                        {params.direcao === "desc" ? <ArrowDown /> : <ArrowUp />}
                      </Button>
                    </div>
                    {familias.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-pressed={agrupar}
                        title="Agrupa a página atual por família, mantendo a ordem dentro de cada uma"
                        onClick={() => setAgrupar(!agrupar)}
                      >
                        <Layers />
                        {agrupar ? "Desagrupar" : "Agrupar por família"}
                      </Button>
                    )}
                    {agrupada && posicoes.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className={s.recolher}
                        onClick={() =>
                          setRecolhidos(
                            recolhidos.size
                              ? new Set()
                              : new Set(
                                  gruposDisponiveis(resposta.painel.produtos).concat(
                                    [""]
                                  )
                                )
                          )
                        }
                      >
                        {recolhidos.size ? <ChevronsUpDown /> : <ChevronsDownUp />}
                        {recolhidos.size ? "Expandir famílias" : "Recolher famílias"}
                      </Button>
                    )}
                  </div>
                  {base.podePlanejar && (
                    <div
                      className={s.lote}
                      data-ativo={itensAtivos.length > 0 || undefined}
                      role="region"
                      aria-label="Seleção para simular compra"
                    >
                      <label className={s.todos}>
                        <input
                          type="checkbox"
                          className={s.caixa}
                          checked={
                            marcadasVisiveis > 0 &&
                            marcadasVisiveis === posicoes.length
                          }
                          ref={(el) => {
                            if (el)
                              el.indeterminate =
                                marcadasVisiveis > 0 &&
                                marcadasVisiveis < posicoes.length
                          }}
                          disabled={
                            !posicoes.length ||
                            ("erro" in loteVisivel && marcadasVisiveis === 0)
                          }
                          title={
                            "erro" in loteVisivel ? loteVisivel.erro : undefined
                          }
                          onChange={(e) =>
                            marcarVarias(posicoes, e.target.checked)
                          }
                        />
                        Selecionar a página
                      </label>
                      <p aria-live="polite">
                        {itensAtivos.length ? (
                          <>
                            <strong>
                              {plural(
                                itensAtivos.length,
                                "item selecionado",
                                "itens selecionados"
                              )}
                            </strong>{" "}
                            em {nomeFilial(filialSelecao ?? "")}
                            {foraDaPagina > 0 && (
                              <>
                                {" "}
                                · {foraDaPagina} em outras páginas ou fora do
                                filtro
                              </>
                            )}
                            <small>
                              Outras filiais ficam bloqueadas. Limite de{" "}
                              {LIMITE_SELECAO} itens por proposta.
                            </small>
                          </>
                        ) : (
                          <>
                            Marque itens de uma mesma filial para simular a
                            compra. A seleção continua ao trocar de página.
                            <small>
                              {"erro" in loteVisivel && posicoes.length > 0
                                ? "Itens visíveis em mais de uma filial: escolha a filial para selecionar em lote. "
                                : ""}
                              A proposta é interna e não emite pedido no ERP.
                            </small>
                          </>
                        )}
                      </p>
                      {itensAtivos.length > 0 && (
                        <div className={s.loteAcoes}>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={limparSelecao}
                          >
                            <X />
                            Limpar seleção
                          </Button>
                          <Button size="sm" onClick={simular}>
                            Simular compra ({itensAtivos.length})
                            <ChevronRight />
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                  {posicoes.length > 0 && (
                    <div
                      className={
                        s.rolagem + (fila.carregando ? " " + f.carregando : "")
                      }
                      aria-busy={fila.carregando || undefined}
                    >
                      <TabelaReposicao
                        dados={resposta.painel}
                        posicoes={posicoes}
                        filial={filial}
                        agrupada={agrupada}
                        recolhidos={recolhidos}
                        alternarGrupo={alternarGrupo}
                        selecionaveis={base.podePlanejar}
                        selecionadas={itensAtivos}
                        marcar={marcar}
                        marcarVarias={marcarVarias}
                        expandida={expandida}
                        expandir={setExpandida}
                        abrir={({ produto, filial }: Posicao) =>
                          void abrirFicha({ produto, filial })
                        }
                        abrirOrdem={(ordem) => void abrirFicha({ ordem })}
                        ordem={params.ordem}
                        direcao={params.direcao}
                        ordenar={(coluna) =>
                          fila.mudar(
                            proximaOrdenacao(
                              params.ordem,
                              params.direcao,
                              coluna
                            )
                          )
                        }
                        motivos={resposta.motivos}
                        criarOrdem={
                          base.editavel
                            ? (p) =>
                                setDialogo({
                                  tipo: "ordem",
                                  filial: p.filial,
                                  posicao: p,
                                })
                            : undefined
                        }
                      />
                    </div>
                  )}
                  {vazio && (
                    <Vazio
                      situacao={vazio}
                      limpar={limparFiltros}
                      verTodos={() => fila.mudar({ filtro: "todos" })}
                    />
                  )}
                  <Paginacao
                    resposta={resposta}
                    ir={(pagina) => fila.mudar({ pagina })}
                    ocupado={fila.carregando}
                  />
                  <footer className={s.rodape}>
                    <span>
                      {abrindoFicha ? "Abrindo ficha… · " : ""}
                      Fila de {dataBR(resposta.painel.hoje)}
                    </span>
                    {base.editavel && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDialogo({ tipo: "restaurar" })}
                      >
                        <RotateCcw />
                        Restaurar exemplos
                        <span className={s.demo}>Demo</span>
                      </Button>
                    )}
                  </footer>
                </section>
              )}
              {(atual === "Produtos" || atual === "Ordens de compra") &&
                dadosCompletos && (
                  <section className={s.bloco}>
                    <div className={s.ferramentas}>
                      <label className={s.pesquisa}>
                        <Search size={17} aria-hidden />
                        <input
                          type="search"
                          value={buscaAba}
                          onChange={(e) => setBuscaAba(e.target.value)}
                          aria-label="Pesquisar"
                          placeholder={
                            atual === "Ordens de compra"
                              ? "Buscar OC, fornecedor ou produto"
                              : "Buscar por produto, código ou referência"
                          }
                        />
                      </label>
                      {atual === "Ordens de compra" && (
                        <label className={s.filial}>
                          <ListFilter size={16} aria-hidden />
                          <select
                            aria-label="Situação"
                            value={situacaoOC}
                            onChange={(e) => setSituacaoOC(e.target.value)}
                          >
                            <option value="">Todas as situações</option>
                            <option value="aberto">Em aberto</option>
                            <option value="encerrado">Encerradas</option>
                            <option value="indeterminado">Conferir dados</option>
                          </select>
                        </label>
                      )}
                    </div>
                    {atual === "Produtos" ? (
                      <ConsultaProdutos
                        dados={dadosCompletos}
                        filial={filial}
                        busca={buscaAba}
                        abrir={(produto, destino) =>
                          void abrirFicha({ produto, filial: destino ?? filial })
                        }
                        repor={repor}
                      />
                    ) : (
                      <div className={s.rolagem}>
                        <TabelaOrdens
                          dados={dadosCompletos}
                          ordens={ordens}
                          abrirOrdem={(ordem) => void abrirFicha({ ordem })}
                        />
                      </div>
                    )}
                    {atual === "Ordens de compra" && !ordens.length && (
                      <div className={s.vazio}>
                        <ClipboardList aria-hidden />
                        <strong>Nenhum resultado</strong>
                        <Button
                          variant="outline"
                          onClick={() => {
                            mudarAba(atual)
                            setFilial("")
                          }}
                        >
                          Limpar filtros
                        </Button>
                      </div>
                    )}
                    <footer className={s.rodape}>
                      <span>
                        {atual === "Produtos"
                          ? "Consulta de " + dataBR(dadosCompletos.hoje)
                          : plural(ordens.length, "registro", "registros") +
                            " · " +
                            dataBR(dadosCompletos.hoje)}
                      </span>
                      {base.editavel && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDialogo({ tipo: "restaurar" })}
                        >
                          <RotateCcw />
                          Restaurar exemplos
                          <span className={s.demo}>Demo</span>
                        </Button>
                      )}
                    </footer>
                  </section>
                )}
              {avisoOrdem && resposta && (
                <AvisoOrdem
                  alvo={avisoOrdem.alvo}
                  hoje={resposta.painel.hoje}
                  nomeFornecedor={(id) =>
                    id
                      ? (resposta.painel.fornecedores.find((x) => x.id === id)
                          ?.nome ?? "Fornecedor não informado")
                      : ""
                  }
                  onCancelar={() => setAvisoOrdem(null)}
                  onContinuar={() => {
                    const proximos = avisoOrdem.todos
                    setAvisoOrdem(null)
                    aplicarSelecao(proximos)
                  }}
                  onSemOrdem={() => {
                    const proximos = avisoOrdem.semOrdem
                    setAvisoOrdem(null)
                    aplicarSelecao(proximos)
                  }}
                  onAbrirOrdem={(ordem) => {
                    setAvisoOrdem(null)
                    void abrirFicha({ ordem })
                  }}
                />
              )}
              {ficha && fichaDados && (
                <Detalhes
                  detalhe={ficha.alvo}
                  dados={fichaDados}
                  fechar={() => setFicha(null)}
                  abrir={setDialogo}
                />
              )}
              {dialogo && !dadosCompletos && (
                <p role="status" className={f.status}>
                  Carregando dados para edição…
                </p>
              )}
              {dialogo && dadosCompletos && (
                <Simulador
                  dados={dadosCompletos}
                  dialogo={dialogo}
                  fechar={() => setDialogo(null)}
                  salvar={salvar}
                  abrirOrdem={(ordem) => {
                    setDialogo(null)
                    void abrirFicha({ ordem })
                  }}
                />
              )}
            </>
          )}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
