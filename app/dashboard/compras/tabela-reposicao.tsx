"use client"

import { Fragment, type CSSProperties } from "react"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  CirclePlus,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Previsao } from "./detalhes"
import {
  cobertura,
  dataBR,
  media,
  naPrevisao,
  percentual,
  porId,
  quantidade,
  resumo,
  type Painel,
  type Posicao,
} from "./modelo"
import {
  agrupar,
  bloqueio,
  chave,
  ordemAberta,
  selecionarVarias,
  type Grupo,
  type Item,
} from "./reposicao"
import {
  motivosDaLinha,
  type DirecaoFila,
  type OrdemFila,
} from "./fila"
import s from "./compras.module.css"
import f from "./fila.module.css"

export const rotulos = {
  falta: "Sem compra",
  atraso: "Em atraso",
  comprado: "Comprado",
  normal: "Normal",
  encomenda: "Sob encomenda",
  pendencia: "Conferir dados",
}

const colunas: { titulo: string; ordem?: OrdemFila; num?: boolean }[] = [
  { titulo: "Situação", ordem: "prioridade" },
  { titulo: "Código", ordem: "codigo" },
  { titulo: "Produto", ordem: "descricao" },
  { titulo: "Un." },
  { titulo: "Vendas 30d", ordem: "vendas", num: true },
  { titulo: "Saldo", ordem: "saldo", num: true },
  { titulo: "Mín. / máx.", num: true },
  { titulo: "Cobertura", ordem: "cobertura" },
  { titulo: "A caminho", ordem: "caminho", num: true },
  { titulo: "Chegada / OC", ordem: "chegada" },
  { titulo: "Sugestão", ordem: "sugestao", num: true },
]

// Horizonte da barra de cobertura. Acima de 30 dias o item é estável.
const HORIZONTE = 30

function tomCobertura(p: Posicao) {
  const { risco } = p.analise
  if (risco === "zerado" || risco === "urgente") return "falta"
  if (risco === "mes") return "atraso"
  if (risco === "estavel") return "normal"
  return "pendencia"
}

export function Prazo({ posicao, hoje }: { posicao: Posicao; hoje: string }) {
  const p = posicao
  if (p.vencida)
    return (
      <span className={s.vermelho}>
        {dataBR(p.vencida)}
        <small>{p.proxima ? "Próxima " + dataBR(p.proxima) : "Vencida"}</small>
      </span>
    )
  if (p.proxima)
    return (
      <>
        {p.proxima === hoje ? "Hoje" : dataBR(p.proxima)}
        {p.semData && <small>Outra sem data</small>}
      </>
    )
  return <>{p.semData ? "Sem previsão" : "—"}</>
}

// Motivo visível da ação: chaves do servidor (mesma regra das contagens) ou,
// sem elas, sinais dos campos que a API já calculou.
function Motivos({
  posicao,
  hoje,
  mapa,
}: {
  posicao: Posicao
  hoje: string
  mapa?: Record<string, string[]>
}) {
  const lista = motivosDaLinha(mapa, posicao, hoje)
  if (!lista.length) return null
  return (
    <span className={f.motivos} aria-label="Motivos">
      {lista.map((m) => (
        <span key={m.texto} data-tom={m.tom}>
          {m.texto}
        </span>
      ))}
    </span>
  )
}

function Marcador({
  marcado,
  parcial = false,
  desabilitado,
  titulo,
  rotulo,
  alterar,
}: {
  marcado: boolean
  parcial?: boolean
  desabilitado: boolean
  titulo?: string
  rotulo: string
  alterar: (marcado: boolean) => void
}) {
  return (
    <input
      type="checkbox"
      className={s.caixa}
      checked={marcado}
      ref={(el) => {
        if (el) el.indeterminate = parcial && !marcado
      }}
      disabled={desabilitado}
      title={titulo}
      aria-label={rotulo}
      onChange={(e) => alterar(e.target.checked)}
    />
  )
}

export function TabelaReposicao({
  dados,
  posicoes,
  filial,
  agrupada,
  recolhidos,
  alternarGrupo,
  selecionaveis,
  selecionadas,
  marcar,
  marcarVarias,
  expandida,
  expandir,
  abrir,
  abrirOrdem,
  criarOrdem,
  ordem,
  direcao,
  ordenar,
  motivos,
}: {
  dados: Painel
  posicoes: Posicao[]
  filial: string
  agrupada: boolean
  recolhidos: ReadonlySet<string>
  alternarGrupo: (grupo: string) => void
  selecionaveis: boolean
  selecionadas: Item[]
  marcar: (posicao: Posicao, marcado: boolean) => void
  marcarVarias: (posicoes: Posicao[], marcado: boolean) => void
  expandida: string
  expandir: (chave: string) => void
  abrir: (posicao: Posicao) => void
  abrirOrdem: (ordem: string) => void
  criarOrdem?: (posicao: Posicao) => void
  ordem?: OrdemFila
  direcao?: DirecaoFila
  ordenar?: (coluna: OrdemFila) => void
  // Motivos por produto/filial calculados pelo servidor para a página.
  motivos?: Record<string, string[]>
}) {
  const produtos = porId(dados.produtos)
  const filiais = porId(dados.filiais)
  const nomeFilial = (id: string) => filiais.get(id)?.nome ?? id
  const marcadas = new Set(selecionadas.map(chave))
  const total = colunas.length + 1 + (selecionaveis ? 1 : 0)
  const grupos: Grupo[] = agrupada
    ? agrupar(posicoes, produtos)
    : [
        {
          chave: "",
          nome: "",
          posicoes,
          falta: 0,
          urgentes: 0,
          atrasos: 0,
        },
      ]

  function linha(p: Posicao) {
    const produto = produtos.get(p.produto)
    if (!produto) return null
    const situacao = resumo(p)
    const k = chave(p)
    const a = p.analise
    const aberta = expandida === k
    const marcado = marcadas.has(k)
    const motivo = bloqueio(selecionadas, p, nomeFilial)
    const oc = ordemAberta(p, dados.ordens)
    const numero = (valor: number | null) =>
      valor === null ? "Sem dado" : quantidade(valor)
    const base = a.cobertura ?? (a.risco === "zerado" ? 0 : null)
    const nivel =
      base === null ? null : Math.max(0, Math.min(1, base / HORIZONTE))
    const fisico =
      p.fisico != null &&
      p.saldo != null &&
      Number(p.fisico) !== Number(p.saldo)
    return (
      <Fragment key={k}>
        <tr
          data-posicao={k}
          data-selecionada={marcado || undefined}
          data-bloqueada={(selecionaveis && motivo) || undefined}
        >
          {selecionaveis && (
            <td className={s.marcar}>
              <Marcador
                marcado={marcado}
                desabilitado={!!motivo}
                titulo={motivo ?? undefined}
                rotulo={
                  "Selecionar " +
                  produto.descricao +
                  " em " +
                  nomeFilial(p.filial)
                }
                alterar={(valor) => marcar(p, valor)}
              />
            </td>
          )}
          <td className={s.colSituacao}>
            <span className={s.situacao} data-tom={situacao}>
              {rotulos[situacao]}
            </span>
            {p.atrasos > 0 && <small>Comprado</small>}
            <Motivos posicao={p} hoje={dados.hoje} mapa={motivos} />
          </td>
          <td data-label="Código" className={s.codigo}>
            {produto.codigo}
          </td>
          <td className={s.colProduto}>
            <button
              type="button"
              className={s.link}
              onClick={() => abrir(p)}
              title="Abrir ficha do produto"
            >
              {produto.descricao}
            </button>
            {(!filial || a.novaFalta || a.giroLento) && (
              <small>
                {[
                  !filial && nomeFilial(p.filial),
                  a.novaFalta && "Nova abaixo do mínimo",
                  a.giroLento && "Giro lento",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            )}
          </td>
          <td data-label="Un." className={s.unidade}>
            {produto.unidade.toLowerCase()}
          </td>
          <td data-label="Vendas 30d" className={s.num}>
            <strong>{numero(a.consumo30)}</strong>
            {a.mediaDia !== null && (
              <small>{media(a.mediaDia, produto.unidade)}</small>
            )}
            {a.acelerado && a.variacao !== null && (
              <small className={s.alerta}>
                {percentual(a.variacao)} na semana
              </small>
            )}
          </td>
          <td data-label="Saldo" className={s.num}>
            <strong className={p.estoque === "baixo" ? s.vermelho : undefined}>
              {p.saldo == null ? "Sem saldo" : quantidade(p.saldo)}
            </strong>
            {fisico && <small>Físico {quantidade(p.fisico)}</small>}
          </td>
          <td data-label="Mín. / máx." className={s.num}>
            {quantidade(p.minimo)}
            {" / "}
            {a.semMaximo || p.maximo == null ? "—" : quantidade(p.maximo)}
            {a.semMaximo && p.estocado && <small>Sem máximo</small>}
          </td>
          <td data-label="Cobertura" className={s.colCobertura}>
            <span className={s.cobertura}>
              <strong
                className={naPrevisao(p, "urgentes") ? s.vermelho : undefined}
              >
                {cobertura(a, a.cobertura)}
              </strong>
              {nivel !== null && (
                <span
                  className={s.barra}
                  data-tom={tomCobertura(p)}
                  style={{ "--nivel": nivel } as CSSProperties}
                  aria-hidden
                />
              )}
            </span>
            {a.chegaTarde ? (
              <small className={s.vermelho}>Risco até a entrega</small>
            ) : (
              a.dias !== null &&
              a.dias !== a.cobertura && (
                <small>Com compras: {cobertura(a, a.dias).toLowerCase()}</small>
              )
            )}
            {a.incompleta && <small>Previsão parcial</small>}
          </td>
          <td data-label="A caminho" className={s.num}>
            <strong>{numero(a.aCaminho)}</strong>
          </td>
          <td data-label="Chegada / OC">
            {p.vencida || p.proxima || p.semData ? (
              <Prazo posicao={p} hoje={dados.hoje} />
            ) : (
              "—"
            )}
            {oc && (
              <small>
                <button
                  type="button"
                  className={s.link}
                  onClick={() => abrirOrdem(oc.ordem)}
                  aria-label={"Abrir OC " + oc.numero}
                >
                  OC {oc.numero}
                </button>
                {oc.outras > 0 && " +" + oc.outras}
              </small>
            )}
          </td>
          <td data-label="Sugestão" className={s.num}>
            <strong>
              {a.sugestao === null && p.estoque === "normal"
                ? "—"
                : numero(a.sugestao)}
            </strong>
            {naPrevisao(p, "insuficiente") && (
              <small className={s.alerta}>Pedido insuficiente</small>
            )}
            {naPrevisao(p, "excesso") && (
              <small>Excesso {numero(a.excesso)}</small>
            )}
          </td>
          <td className={s.acoesLinha}>
            {criarOrdem && situacao === "falta" ? (
              <Button
                variant="ghost"
                size="icon"
                title="Criar OC na demonstração"
                aria-label={
                  "Criar OC de demonstração para " + produto.descricao
                }
                onClick={() => criarOrdem(p)}
              >
                <CirclePlus />
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                title="Abrir ficha"
                aria-label={"Abrir ficha de " + produto.descricao}
                onClick={() => abrir(p)}
              >
                <ChevronRight />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-expanded={aberta}
              title={aberta ? "Ocultar análise" : "Mostrar análise"}
              aria-label={
                (aberta ? "Ocultar" : "Mostrar") +
                " análise de " +
                produto.descricao
              }
              onClick={() => expandir(aberta ? "" : k)}
            >
              <ChevronDown className={aberta ? "rotate-180" : ""} />
            </Button>
          </td>
        </tr>
        {aberta && (
          <tr data-expandida>
            <td colSpan={total}>
              <Previsao posicao={p} unidade={produto.unidade} />
            </td>
          </tr>
        )}
      </Fragment>
    )
  }

  function cabecalhoGrupo(g: Grupo, id: string) {
    const recolhido = recolhidos.has(g.chave)
    const noGrupo = g.posicoes.filter((p) => marcadas.has(chave(p))).length
    const todos = noGrupo > 0 && noGrupo === g.posicoes.length
    const lote = selecionarVarias(selecionadas, g.posicoes, nomeFilial)
    const erro = "erro" in lote ? lote.erro : ""
    return (
      <tr data-grupo>
        <th colSpan={total} scope="rowgroup">
          <div className={s.grupo}>
            {selecionaveis && (
              <Marcador
                marcado={todos}
                parcial={noGrupo > 0}
                desabilitado={!!erro && noGrupo === 0}
                titulo={erro || undefined}
                rotulo={
                  (todos ? "Desmarcar" : "Selecionar") +
                  " os itens visíveis de " +
                  g.nome
                }
                alterar={(valor) => marcarVarias(g.posicoes, valor)}
              />
            )}
            <button
              type="button"
              aria-expanded={!recolhido}
              aria-controls={id}
              onClick={() => alternarGrupo(g.chave)}
            >
              <ChevronRight size={16} aria-hidden />
              <strong>{g.nome}</strong>
              <span>
                {g.posicoes.length} {g.posicoes.length === 1 ? "item" : "itens"}
              </span>
            </button>
            <span className={s.contagens}>
              {g.urgentes > 0 && (
                <span data-tom="falta">
                  {g.urgentes} {g.urgentes === 1 ? "urgente" : "urgentes"}
                </span>
              )}
              {g.falta > 0 && (
                <span data-tom="falta">{g.falta} sem compra</span>
              )}
              {g.atrasos > 0 && (
                <span data-tom="atraso">{g.atrasos} em atraso</span>
              )}
              {noGrupo > 0 && (
                <span data-tom="comprado">
                  {noGrupo} {noGrupo === 1 ? "selecionado" : "selecionados"}
                </span>
              )}
            </span>
          </div>
        </th>
      </tr>
    )
  }

  return (
    <table
      className={selecionaveis ? s.reposicao + " " + s.marcavel : s.reposicao}
    >
      <thead>
        <tr>
          {selecionaveis && (
            <th className={s.marcar}>
              <span className="sr-only">Seleção</span>
            </th>
          )}
          {colunas.map((c) => {
            const ativa = Boolean(c.ordem && ordem === c.ordem)
            const direcaoColuna = ativa ? (direcao ?? "asc") : null
            const IconeOrdem =
              direcaoColuna === "desc"
                ? ArrowDown
                : direcaoColuna === "asc"
                  ? ArrowUp
                  : ArrowUpDown
            return (
              <th
                key={c.titulo}
                className={c.num ? s.num : undefined}
                aria-sort={
                  c.ordem
                    ? direcaoColuna === "desc"
                      ? "descending"
                      : direcaoColuna === "asc"
                        ? "ascending"
                        : "none"
                    : undefined
                }
                data-ordenada={ativa || undefined}
              >
                {c.ordem && ordenar ? (
                  <button
                    type="button"
                    className={s.ordenar}
                    onClick={() => ordenar(c.ordem!)}
                    title={
                      ativa
                        ? direcaoColuna === "desc"
                          ? "Ordenação decrescente. Clique para alternar."
                          : "Ordenação crescente. Clique para alternar."
                        : "Ordenar por " + c.titulo
                    }
                  >
                    <span>{c.titulo}</span>
                    <IconeOrdem
                      size={13}
                      aria-hidden
                      className={ativa ? undefined : s.setaInativa}
                    />
                  </button>
                ) : (
                  c.titulo
                )}
              </th>
            )
          })}
          <th>
            <span className="sr-only">Ações</span>
          </th>
        </tr>
      </thead>
      {grupos.map((g, indice) => {
        const id = "grupo-reposicao-" + indice
        const recolhido = agrupada && recolhidos.has(g.chave)
        return (
          <tbody key={g.chave || "todos"} id={id}>
            {agrupada && cabecalhoGrupo(g, id)}
            {!recolhido && g.posicoes.map(linha)}
          </tbody>
        )
      })}
    </table>
  )
}
