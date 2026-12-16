"use client"

import { useRef, useState, type ReactNode } from "react"
import {
  ChevronRight,
  CircleCheck,
  CircleHelp,
  ClipboardList,
  Search,
  ShieldCheck,
  Truck,
} from "lucide-react"
import { dataBR, normalizar, quantidade, type Painel } from "./modelo"
import { moeda } from "./comercial"
import {
  diaMes,
  entregaAposFalta,
  estocados,
  exposicao,
  filtrar,
  limite,
  numero,
  plural,
  porcento,
  prazoEmDias,
  somarDias,
  valorVenda,
  type Exposicao,
  type Linha,
  type Situacao,
} from "./relatorios-calculos"
import s from "./relatorios.module.css"

export { AnaliseItem } from "./analise-item"

type Abrir = (produto: string, filial: string) => void

const situacoes: { chave: Situacao; titulo: string; vazio: string }[] = [
  {
    chave: "risco",
    titulo: "Menos de 30 dias",
    vazio: "Nenhuma falta prevista em menos de 30 dias.",
  },
  {
    chave: "urgente",
    titulo: "Até 1 dia",
    vazio: "Nenhum item zerado ou no último dia.",
  },
  {
    chave: "mes",
    titulo: "Entre 1 e 30 dias",
    vazio: "Nenhum item nesta faixa.",
  },
  {
    chave: "tarde",
    titulo: "Risco até a entrega",
    vazio: "Nenhuma entrega prevista para o dia da falta ou depois.",
  },
  {
    chave: "evitada",
    titulo: "Fora do risco pela compra",
    vazio: "Nenhum item saiu do risco por causa de um pedido.",
  },
  {
    chave: "semEstimativa",
    titulo: "Sem estimativa",
    vazio: "Todos os itens têm saldo e histórico de vendas.",
  },
  { chave: "semGiro", titulo: "Sem giro", vazio: "Nenhum item sem vendas." },
  { chave: "todos", titulo: "Todos", vazio: "Nenhum produto estocado." },
]

const motivos: Record<string, string> = {
  zerado: "Sem estoque",
  sem_giro: "Sem vendas em 30 dias",
  sem_historico: "Sem histórico de vendas",
  sem_saldo: "Saldo não informado",
}

// Escalas fixas das barras, para que a mesma largura signifique o mesmo valor.
const MESES_GIRO = 24
const DIAS_REGUA = 30

function tomDe(risco: string) {
  if (risco === "zerado" || risco === "urgente") return "falta"
  if (risco === "mes") return "atraso"
  return risco === "estavel" ? "normal" : "neutro"
}

function mesesDoMinimo({ posicao, analise }: Linha) {
  return Number(posicao.minimo) / ((analise.mediaDia ?? 0) * 30)
}

function sobreMaximo({ posicao, analise }: Linha) {
  return analise.excesso! / (Number(posicao.maximo) || 1)
}

function fracao(valor: number, teto: number) {
  return Math.min(100, (Math.max(0, valor) / teto) * 100) + "%"
}

function situacaoCompra({ posicao, analise, produto }: Linha, dados: Painel) {
  const tarde = analise.chegaTarde ? entregaAposFalta(posicao, dados) : null
  if (tarde)
    return (
      `OC ${tarde.numero} chega ${diaMes(tarde.data)}, ` +
      (tarde.atraso
        ? plural(tarde.atraso, "dia depois", "dias depois")
        : "no mesmo dia da falta")
    )
  if (analise.chegaTarde)
    return "Entrega prevista para o dia da falta ou depois"
  if (posicao.vencida)
    return `Entrega vencida em ${diaMes(posicao.vencida)}, fora da conta`
  if (posicao.semData) return "Pedido sem previsão, fora da conta"
  if (analise.aCaminho)
    return (
      numero(analise.aCaminho, produto.unidade) +
      " a caminho" +
      (posicao.proxima ? `, chega ${diaMes(posicao.proxima)}` : "")
    )
  if (posicao.compra === "sem_compra") return "Sem compra em aberto"
  return "Pedido a conferir"
}

function Filtros<T extends string>({
  nome,
  opcoes,
  atual,
  mudar,
  rotulo,
}: {
  nome: string
  opcoes: { chave: T; titulo: string; total: number }[]
  atual: T
  mudar: (chave: T) => void
  rotulo?: string
}) {
  return (
    <div className={s.filtros} role="group" aria-label={nome}>
      {rotulo && (
        <span className={s.rotuloFiltro} aria-hidden="true">
          {rotulo}
        </span>
      )}
      {opcoes.map(({ chave, titulo, total }) => (
        <button
          key={chave}
          type="button"
          aria-pressed={atual === chave}
          onClick={() => mudar(chave)}
        >
          {titulo} <b>{total}</b>
        </button>
      ))}
    </div>
  )
}

function Identidade({
  linha,
  nota,
  soFilial = false,
}: {
  linha: Linha
  nota?: ReactNode
  soFilial?: boolean
}) {
  return (
    <span className={s.identidade}>
      <strong>{soFilial ? linha.filial : linha.produto.descricao}</strong>
      {!soFilial && (
        <small>
          Cód. {linha.produto.codigo}, {linha.filial}
        </small>
      )}
      {nota && <small>{nota}</small>}
    </span>
  )
}

function Vazio({ children }: { children: ReactNode }) {
  return (
    <p className={s.vazio}>
      <CircleCheck size={17} aria-hidden="true" />
      {children}
    </p>
  )
}

function Lista({
  linhas,
  abrir,
  vazio = "",
  conteudo,
  inicial = 5,
}: {
  linhas: Linha[]
  abrir: Abrir
  vazio?: string
  conteudo: (linha: Linha) => ReactNode
  inicial?: number
}) {
  const [aberta, setAberta] = useState(false)
  if (!linhas.length) return <Vazio>{vazio}</Vazio>
  return (
    <>
      <ul className={s.lista}>
        {(aberta ? linhas : linhas.slice(0, inicial)).map((linha) => (
          <li key={linha.chave}>
            <button
              type="button"
              onClick={() => abrir(linha.posicao.produto, linha.posicao.filial)}
            >
              {conteudo(linha)}
              <ChevronRight
                className={s.seta}
                size={16}
                role="img"
                aria-label="Abrir ficha"
              />
            </button>
          </li>
        ))}
      </ul>
      {linhas.length > inicial && (
        <button
          type="button"
          className={s.mais}
          aria-expanded={aberta}
          onClick={() => setAberta(!aberta)}
        >
          {aberta ? "Mostrar menos" : `Mostrar todos os ${linhas.length}`}
        </button>
      )}
    </>
  )
}

// Painel temático com uma ou duas colunas. Varia o fundo, não repete cartões.
function Tema({
  titulo,
  texto,
  children,
  largo = false,
}: {
  titulo: string
  texto?: string
  children: ReactNode
  largo?: boolean
}) {
  return (
    <section className={s.tema} data-largo={largo || undefined}>
      <header>
        <h3>{titulo}</h3>
        {texto && <p className={s.texto}>{texto}</p>}
      </header>
      <div className={s.colunas}>{children}</div>
    </section>
  )
}

function Bloco({
  titulo,
  texto,
  children,
}: {
  titulo: string
  texto: string
  children: ReactNode
}) {
  return (
    <div className={s.bloco}>
      <h4>{titulo}</h4>
      <p className={s.texto}>{texto}</p>
      {children}
    </div>
  )
}

function Trilho({
  largura,
  marca,
  tom,
}: {
  largura: string
  marca?: string
  tom?: string
}) {
  return (
    <span className={s.trilho} data-tom={tom} aria-hidden="true">
      <i style={{ width: largura }} />
      {marca && <b style={{ left: marca }} />}
    </span>
  )
}

// Régua das faltas: cada item em risco fica no dia em que acaba.
function Regua({ linhas, hoje }: { linhas: Linha[]; hoje: string }) {
  const emRisco = filtrar(linhas, "risco")
  if (!emRisco.length) return null
  const FILAS = 4
  const ocupadas = new Map<number, number>()
  const sobras = new Map<number, number>()
  const marcas = emRisco.map((linha) => {
    const { risco, dias } = linha.analise
    const dia = risco === "zerado" ? 0 : Math.min(DIAS_REGUA, dias ?? 0)
    const coluna = Math.floor(dia)
    const fila = ocupadas.get(coluna) ?? 0
    ocupadas.set(coluna, fila + 1)
    if (fila >= FILAS) sobras.set(coluna, (sobras.get(coluna) ?? 0) + 1)
    return { linha, dia, fila }
  })
  const filas = Math.min(FILAS, Math.max(...ocupadas.values()))
  const descricao = (l: Linha) =>
    `${l.produto.descricao}, ${l.filial}: ` +
    (l.analise.risco === "zerado" || !l.analise.dataRuptura
      ? "sem estoque"
      : "falta em " + diaMes(l.analise.dataRuptura))
  return (
    <figure className={s.regua}>
      <ul
        aria-label="Faltas previstas nos próximos 30 dias"
        style={{ height: `calc(${filas} * var(--passo) + 0.5rem)` }}
      >
        <li className={s.zonaUrgente} aria-hidden="true" />
        {marcas.map(({ linha, dia, fila }) =>
          fila < FILAS ? (
            <li
              key={linha.chave}
              data-falta={linha.analise.dataRuptura ?? hoje}
              data-tom={tomDe(linha.analise.risco)}
              title={descricao(linha)}
              style={{
                left: fracao(dia, DIAS_REGUA),
                bottom: `calc(${fila} * var(--passo))`,
              }}
            >
              <span className={s.oculto}>{descricao(linha)}</span>
            </li>
          ) : null
        )}
        {[...sobras].map(([coluna, total]) => (
          <li
            key={"+" + coluna}
            className={s.sobra}
            aria-hidden="true"
            style={{
              left: fracao(coluna, DIAS_REGUA),
              bottom: `calc(${FILAS} * var(--passo))`,
            }}
          >
            +{total}
          </li>
        ))}
      </ul>
      <ol className={s.dias} aria-hidden="true">
        {[0, 7, 14, 21, 30].map((d) => (
          <li key={d} style={{ left: fracao(d, DIAS_REGUA) }}>
            <b>{d ? "+" + d : "Hoje"}</b>
            {diaMes(somarDias(hoje, d))}
          </li>
        ))}
      </ol>
      <figcaption>
        Cada marca é um item em uma filial, no dia da primeira falta prevista,
        já contando as compras que chegam a tempo.
      </figcaption>
    </figure>
  )
}

function Cobertura({
  linha,
  dados,
  alcance,
}: {
  linha: Linha
  dados: Painel
  alcance: number
}) {
  const { analise } = linha
  const { risco, dias, cobertura, dataRuptura } = analise
  const motivo = motivos[risco]
  const pelaCompra =
    dias !== null && cobertura !== null && dias - cobertura > 0.05
  return (
    <>
      <Identidade linha={linha} />
      <span className={s.medida} data-tom={tomDe(risco)}>
        {!motivo && dias !== null && (
          <span className={s.barra} aria-hidden="true">
            {pelaCompra && (
              <i data-parte="pedido" style={{ width: fracao(dias, alcance) }} />
            )}
            <i
              style={{ width: fracao(pelaCompra ? cobertura : dias, alcance) }}
            />
          </span>
        )}
        <span className={s.prazo}>
          <strong>{motivo ?? prazoEmDias(dias)}</strong>
          {!motivo && dataRuptura && <small>falta {diaMes(dataRuptura)}</small>}
        </span>
      </span>
      <span className={s.compra} data-alerta={analise.chegaTarde || undefined}>
        {situacaoCompra(linha, dados)}
        {analise.incompleta && <small>Projeção parcial</small>}
      </span>
    </>
  )
}

export function Relatorios({
  dados,
  filial,
  abrir,
}: {
  dados: Painel
  filial: string
  abrir: (produto: string, filial: string) => void
}) {
  const lista = useRef<HTMLElement>(null)
  const [situacao, setSituacao] = useState<Situacao>("risco")
  const [busca, setBusca] = useState("")
  const [ritmo, setRitmo] = useState<"alta" | "queda" | "todas">("alta")
  const [conferir, setConferir] = useState("semMaximo")

  const linhas = estocados(dados, filial)
  if (!linhas.length)
    return (
      <div className={s.relatorios}>
        <div className={s.semItens}>
          <ClipboardList aria-hidden="true" />
          <strong>Nenhum produto estocado</strong>
          <p>
            {filial
              ? "Escolha outra filial para ver os relatórios."
              : "Os relatórios aparecem quando houver posições de estoque."}
          </p>
        </div>
      </div>
    )

  // Atalho de outros blocos: aplica o filtro e leva até a lista.
  function mostrar(chave: Situacao) {
    setSituacao(chave)
    setBusca("")
    lista.current?.scrollIntoView({ block: "start" })
  }

  const total = (chave: Situacao) => filtrar(linhas, chave).length
  const urgentes = total("urgente")
  const mes = total("mes")
  const tarde = total("tarde")
  const evitadas = total("evitada")
  const semEstimativa = total("semEstimativa")
  const semGiro = total("semGiro")
  const local = filial
    ? "em " + (dados.filiais.find((f) => f.id === filial)?.nome ?? "uma filial")
    : "em todas as filiais"

  const termo = normalizar(busca)
  const listadas = filtrar(linhas, situacao).filter((l) =>
    normalizar(
      [l.produto.codigo, l.produto.descricao, l.produto.referencia].join(" ")
    ).includes(termo)
  )
  const alcance = ["risco", "urgente", "mes"].includes(situacao) ? 30 : 60

  const comparadas = linhas
    .filter((l) => l.analise.variacao !== null)
    .sort((a, b) => b.analise.variacao! - a.analise.variacao!)
  const ritmos = {
    alta: comparadas.filter((l) => l.analise.acelerado),
    queda: comparadas.filter((l) => l.analise.variacao! < -20).reverse(),
    todas: comparadas,
  }

  const novas = linhas.filter((l) => l.analise.novaFalta)
  const antigas = linhas.filter(
    (l) => l.posicao.estoque === "baixo" && l.analise.novaFalta === false
  ).length
  const semFechamento = linhas.filter(
    (l) => l.analise.novaFalta === null
  ).length

  const lentas = linhas
    .filter((l) => l.analise.giroLento)
    .sort((a, b) => mesesDoMinimo(b) - mesesDoMinimo(a))

  const porProduto = new Map<string, Linha[]>()
  for (const linha of linhas) {
    if (!linha.analise.excesso || linha.analise.excesso <= 0) continue
    const grupo = porProduto.get(linha.posicao.produto) ?? []
    grupo.push(linha)
    porProduto.set(linha.posicao.produto, grupo)
  }
  const excessos = [...porProduto.values()]
    .map((grupo) => grupo.sort((a, b) => sobreMaximo(b) - sobreMaximo(a)))
    .sort((a, b) => sobreMaximo(b[0]) - sobreMaximo(a[0]))
  // Exposição a preço de venda (não é custo). Item sem preço fica fora do
  // subtotal e é contado; quantidades continuam na unidade de cada item.
  const valorExcesso = exposicao(
    dados,
    excessos.flat().map((linha) => ({
      linha,
      quantidade: linha.analise.excesso,
    }))
  )
  const sugeridasLentas = lentas.filter((l) => (l.analise.sugestao ?? 0) > 0)
  const valorSugestaoLenta = exposicao(
    dados,
    sugeridasLentas.map((linha) => ({
      linha,
      quantidade: linha.analise.sugestao,
    }))
  )

  const revisoes = [
    { chave: "semMaximo", titulo: "Sem máximo" },
    { chave: "iguais", titulo: "Mínimo igual ao máximo" },
    { chave: "semMinimo", titulo: "Sem mínimo" },
    { chave: "invertidos", titulo: "Máximo menor que o mínimo" },
  ].map((r) => ({
    ...r,
    linhas: linhas.filter((l) => limite(l.posicao) === r.chave),
  }))
  const pendencias = [
    {
      chave: "parcial",
      titulo: "Projeção parcial",
      linhas: linhas.filter((l) => l.analise.incompleta),
    },
    {
      chave: "historico",
      titulo: "Sem histórico",
      linhas: linhas.filter((l) => l.analise.mediaDia === null),
    },
    {
      chave: "saldo",
      titulo: "Sem saldo",
      linhas: linhas.filter((l) => l.posicao.saldo === null),
    },
  ]
  const verificacao = [...revisoes, ...pendencias].find(
    (c) => c.chave === conferir
  )!
  const deLimite = revisoes.some((r) => r.chave === conferir)

  const efeitos = [
    {
      chave: "evitada" as const,
      total: evitadas,
      icone: ShieldCheck,
      tom: "normal",
      texto:
        evitadas === 1
          ? "sai do risco graças à compra"
          : "saem do risco graças às compras",
    },
    {
      chave: "tarde" as const,
      total: tarde,
      icone: Truck,
      tom: "atraso",
      texto:
        tarde === 1
          ? "corre risco até a entrega"
          : "correm risco até a entrega",
    },
    {
      chave: "semEstimativa" as const,
      total: semEstimativa,
      icone: CircleHelp,
      tom: "neutro",
      texto: "sem saldo ou histórico para estimar",
    },
  ]

  return (
    <div className={s.relatorios}>
      <section className={s.resumo} aria-label="Resumo do risco de falta">
        <h3>
          {urgentes > 0 && (
            <button
              type="button"
              data-tom="falta"
              onClick={() => mostrar("urgente")}
            >
              <b>{plural(urgentes, "item", "itens")}</b>{" "}
              {urgentes === 1
                ? "já zerou ou acaba em até 1 dia"
                : "já zeraram ou acabam em até 1 dia"}
            </button>
          )}
          {mes > 0 && (
            <button
              type="button"
              data-tom="atraso"
              onClick={() => mostrar("mes")}
            >
              <b>{urgentes ? "Mais " + mes : plural(mes, "item", "itens")}</b>{" "}
              {mes === 1 ? "acaba" : "acabam"} em menos de 30 dias
            </button>
          )}
          {!urgentes &&
            !mes &&
            (semEstimativa === linhas.length
              ? "Ainda não dá para prever faltas"
              : "Nenhuma falta prevista em menos de 30 dias")}
        </h3>
        <p>
          {linhas.length === 1
            ? "1 produto estocado "
            : linhas.length + " posições de produto por filial "}
          {local}, no ritmo de venda dos 30 dias até{" "}
          {dataBR(somarDias(dados.hoje, -1))}. Pedidos com data contam quando
          chegam antes da falta.
          {dados.demo && " Dados simulados para demonstração."}
        </p>
        <Regua linhas={linhas} hoje={dados.hoje} />
        <div className={s.efeitos}>
          {efeitos.map(({ chave, total, icone: Icone, tom, texto }) => (
            <button
              key={chave}
              type="button"
              data-tom={tom}
              aria-pressed={situacao === chave}
              onClick={() => mostrar(chave)}
            >
              <Icone size={17} aria-hidden="true" />
              <span>
                <b>{total}</b> {texto}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section ref={lista} className={s.ranking}>
        <div className={s.topo}>
          <div>
            <h3>Quando cada item acaba</h3>
            <p className={s.texto}>
              Dias até a primeira falta, começando pelo mais urgente.
            </p>
          </div>
          <label className={s.busca}>
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={busca}
              placeholder="Produto, código ou referência"
              aria-label="Buscar nesta lista"
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
        </div>
        <Filtros
          nome="Situação dos itens"
          atual={situacao}
          mudar={setSituacao}
          opcoes={situacoes.map((i) => ({ ...i, total: total(i.chave) }))}
        />
        {listadas.length > 0 && (
          <div className={s.cabecalho} data-cabecalho="true" aria-hidden="true">
            <span>Produto e filial</span>
            <span className={s.escala}>
              <span>Até a falta</span>
              <span className={s.graus}>
                <b>0</b>
                <b>{alcance / 2}</b>
                <b>{alcance === 60 ? "60 ou mais" : "30 dias"}</b>
              </span>
              <span className={s.legendaBarra}>
                <i data-parte="saldo" />
                Saldo atual
                <i data-parte="pedido" />
                Com pedidos
              </span>
            </span>
            <span>Compra</span>
          </div>
        )}
        <div className={s.faltas}>
          <Lista
            key={situacao}
            linhas={listadas}
            abrir={abrir}
            inicial={10}
            vazio={
              busca
                ? "Nenhum item encontrado na busca."
                : situacoes.find((i) => i.chave === situacao)!.vazio
            }
            conteudo={(linha) => (
              <Cobertura linha={linha} dados={dados} alcance={alcance} />
            )}
          />
        </div>
      </section>

      <Tema titulo="Demanda">
        <Bloco
          titulo="Ritmo da última semana"
          texto="Venda média dos últimos 7 dias contra as 8 semanas anteriores. A barra cresce para a direita na alta e para a esquerda na queda."
        >
          <Filtros
            nome="Variação da semana"
            atual={ritmo}
            mudar={setRitmo}
            opcoes={[
              {
                chave: "alta",
                titulo: "Alta acima de 20%",
                total: ritmos.alta.length,
              },
              {
                chave: "queda",
                titulo: "Queda acima de 20%",
                total: ritmos.queda.length,
              },
              { chave: "todas", titulo: "Todas", total: ritmos.todas.length },
            ]}
          />
          <div className={s.ritmo}>
            <Lista
              key={ritmo}
              linhas={ritmos[ritmo]}
              abrir={abrir}
              vazio={
                comparadas.length
                  ? "Nenhum item com essa variação."
                  : "Faltam 9 semanas de vendas para comparar."
              }
              conteudo={(l) => {
                const variacao = l.analise.variacao!
                return (
                  <>
                    <Identidade
                      linha={l}
                      nota={`${numero(l.analise.media7, l.produto.unidade)} por dia, antes ${numero(l.analise.mediaBase, l.produto.unidade)}`}
                    />
                    <span
                      className={s.divergente}
                      data-sentido={variacao >= 0 ? "alta" : "queda"}
                      aria-hidden="true"
                    >
                      <i
                        style={{
                          width: Math.min(50, Math.abs(variacao) / 2) + "%",
                        }}
                      />
                    </span>
                    <span
                      className={s.valor}
                      data-sentido={variacao >= 0 ? "alta" : "queda"}
                    >
                      <strong>{porcento(variacao)}</strong>
                      {l.analise.diasSemana !== null && (
                        <small>
                          Nesse ritmo, {prazoEmDias(l.analise.diasSemana)}
                        </small>
                      )}
                      {l.analise.dias !== null && (
                        <small>
                          No de 30 dias, {prazoEmDias(l.analise.dias)}
                        </small>
                      )}
                    </span>
                  </>
                )
              }}
            />
          </div>
        </Bloco>

        <Bloco
          titulo="Novas faltas"
          texto={
            "Cruzaram o mínimo no último fechamento completo." +
            (antigas === 1 ? " Outro item está abaixo do mínimo." : "") +
            (antigas > 1 ? ` Outros ${antigas} estão abaixo do mínimo.` : "")
          }
        >
          <Lista
            linhas={novas}
            abrir={abrir}
            vazio={
              semFechamento === linhas.length
                ? "Faltam dois fechamentos para comparar."
                : "Nenhum item cruzou o mínimo no último fechamento."
            }
            conteudo={(l) => (
              <>
                <Identidade linha={l} nota={situacaoCompra(l, dados)} />
                <span className={s.valor}>
                  <strong>
                    {quantidade(l.posicao.saldo, l.produto.unidade)}
                  </strong>
                  <small>
                    Mínimo {quantidade(l.posicao.minimo, l.produto.unidade)}
                  </small>
                </span>
              </>
            )}
          />
          {semFechamento > 0 && semFechamento < linhas.length && (
            <p className={s.nota}>
              {plural(semFechamento, "item", "itens")} sem dois fechamentos para
              comparar.
            </p>
          )}
        </Bloco>
      </Tema>

      <Tema titulo="Compras a caminho">
        <Bloco
          titulo="Saem do risco com a compra"
          texto="Sem o pedido, acabariam em menos de 30 dias. Com ele, passam desse prazo."
        >
          <Lista
            linhas={filtrar(linhas, "evitada")}
            abrir={abrir}
            vazio="Nenhum item saiu do risco por causa de um pedido."
            conteudo={(l) => (
              <>
                <Identidade linha={l} nota={situacaoCompra(l, dados)} />
                <span className={s.valor} data-tom="normal">
                  <strong>{prazoEmDias(l.analise.dias)}</strong>
                  <small>
                    Sem a compra, {prazoEmDias(l.analise.cobertura)}
                  </small>
                </span>
              </>
            )}
          />
        </Bloco>
        <Bloco
          titulo="Chegam depois da falta"
          texto="A entrega está prevista para o dia da falta ou depois. Antecipar ou comprar de outro fornecedor."
        >
          <Lista
            linhas={filtrar(linhas, "tarde")}
            abrir={abrir}
            vazio="Nenhuma entrega prevista para o dia da falta ou depois."
            conteudo={(l) => (
              <>
                <Identidade linha={l} nota={situacaoCompra(l, dados)} />
                <span className={s.valor} data-tom={tomDe(l.analise.risco)}>
                  <strong>{prazoEmDias(l.analise.dias)}</strong>
                  {l.analise.dataRuptura && (
                    <small>Falta {diaMes(l.analise.dataRuptura)}</small>
                  )}
                </span>
              </>
            )}
          />
        </Bloco>
      </Tema>

      <Tema titulo="Estoque parado">
        <Bloco
          titulo="Giro lento"
          texto="O estoque mínimo equivale a mais de 6 meses de venda. A barra vai até 24 meses e o traço marca 6."
        >
          <Lista
            linhas={lentas}
            abrir={abrir}
            vazio="Nenhum mínimo acima de 6 meses de venda."
            conteudo={(l) => {
              const meses = mesesDoMinimo(l)
              return (
                <>
                  <Identidade
                    linha={l}
                    nota={`Vendeu ${numero(l.analise.consumo30, l.produto.unidade)} em 30 dias, mínimo ${quantidade(l.posicao.minimo, l.produto.unidade)}`}
                  />
                  <Trilho
                    tom="neutro"
                    largura={
                      Number.isFinite(meses)
                        ? fracao(meses, MESES_GIRO)
                        : "100%"
                    }
                    marca={fracao(6, MESES_GIRO)}
                  />
                  <span className={s.valor}>
                    <strong>
                      {Number.isFinite(meses)
                        ? meses < 6.005
                          ? "Mais de 6 meses"
                          : numero(meses, "meses", 1)
                        : "Sem vendas"}
                    </strong>
                    <small>
                      {(l.analise.sugestao ?? 0) > 0
                        ? "Sugestão " +
                          numero(l.analise.sugestao, l.produto.unidade) +
                          " · " +
                          textoValor(valorVenda(dados, l, l.analise.sugestao))
                        : "Sem sugestão de compra"}
                    </small>
                  </span>
                </>
              )
            }}
          />
          {sugeridasLentas.length > 0 && (
            <p className={s.nota}>
              Sugestão de compra nestes itens a preço de venda:{" "}
              <ValorExposicao total={valorSugestaoLenta} />
            </p>
          )}
          {semGiro > 0 && (
            <p className={s.nota}>
              {plural(semGiro, "item", "itens")} com saldo e nenhuma venda em 30
              dias.{" "}
              <button type="button" onClick={() => mostrar("semGiro")}>
                Ver itens sem giro
              </button>
            </p>
          )}
        </Bloco>

        <Bloco
          titulo="Acima do máximo"
          texto="Saldo mais pedidos, menos o máximo. Não desconta as vendas até a chegada. A barra mostra quanto passa do máximo."
        >
          {excessos.length ? (
            <ul className={s.grupos}>
              {excessos.map((grupo) => (
                <li key={grupo[0].posicao.produto}>
                  {grupo.length > 1 && (
                    <p>
                      <span>
                        {grupo[0].produto.descricao}, {grupo.length} filiais
                      </span>
                      <strong>
                        {numero(
                          grupo.reduce((t, l) => t + l.analise.excesso!, 0),
                          grupo[0].produto.unidade
                        )}
                      </strong>
                    </p>
                  )}
                  <Lista
                    linhas={grupo}
                    abrir={abrir}
                    conteudo={(l) => (
                      <>
                        <Identidade
                          linha={l}
                          soFilial={grupo.length > 1}
                          nota={
                            "Máximo " +
                            quantidade(l.posicao.maximo, l.produto.unidade) +
                            (l.analise.aCaminho
                              ? ", " +
                                numero(l.analise.aCaminho, l.produto.unidade) +
                                " a caminho"
                              : "")
                          }
                        />
                        <Trilho
                          tom="comprado"
                          largura={fracao(sobreMaximo(l), 1)}
                        />
                        <span className={s.valor}>
                          <strong>
                            {numero(l.analise.excesso, l.produto.unidade)}
                          </strong>
                          <small>
                            {porcento(sobreMaximo(l) * 100).replace("+", "")}{" "}
                            acima ·{" "}
                            {textoValor(
                              valorVenda(dados, l, l.analise.excesso)
                            )}
                          </small>
                        </span>
                      </>
                    )}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <Vazio>Nenhum item acima do máximo.</Vazio>
          )}
          {excessos.length > 0 && (
            <p className={s.nota}>
              Excesso a preço de venda: <ValorExposicao total={valorExcesso} />
            </p>
          )}
          <p className={s.nota}>
            Quantidades na unidade de estoque de cada item, sem somar unidades
            diferentes. O valor usa o preço de venda principal da filial ou o
            geral e não é custo nem valor imobilizado.
          </p>
        </Bloco>
      </Tema>

      <Tema
        titulo="Cadastro e dados a conferir"
        texto="Sem um máximo válido, a sugestão usa o mínimo e o excesso não é medido. Pedidos vencidos, sem data ou sem conversão ficam fora da projeção."
        largo
      >
        <div className={s.bloco}>
          <div className={s.gruposFiltro}>
            <Filtros
              nome="Problema nos limites"
              rotulo="Limites"
              atual={conferir}
              mudar={setConferir}
              opcoes={revisoes.map((r) => ({ ...r, total: r.linhas.length }))}
            />
            <Filtros
              nome="Dados que limitam a previsão"
              rotulo="Previsão"
              atual={conferir}
              mudar={setConferir}
              opcoes={pendencias.map((p) => ({
                ...p,
                total: p.linhas.length,
              }))}
            />
          </div>
          <Lista
            key={conferir}
            linhas={verificacao.linhas}
            abrir={abrir}
            inicial={8}
            vazio={
              deLimite
                ? "Nenhum item com esse problema."
                : "Nenhuma pendência deste tipo."
            }
            conteudo={(l) => (
              <>
                <Identidade
                  linha={l}
                  nota={
                    conferir === "parcial"
                      ? situacaoCompra(l, dados)
                      : undefined
                  }
                />
                {deLimite ? (
                  <span className={s.valor}>
                    <small>
                      Mínimo {quantidade(l.posicao.minimo, l.produto.unidade)}
                    </small>
                    <small>
                      Máximo {quantidade(l.posicao.maximo, l.produto.unidade)}
                    </small>
                  </span>
                ) : (
                  <span className={s.valor}>
                    <strong>
                      {quantidade(l.posicao.saldo, l.produto.unidade)}
                    </strong>
                    <small>Saldo atual</small>
                  </span>
                )}
              </>
            )}
          />
        </div>
      </Tema>
    </div>
  )
}

function textoValor(valor: number | null) {
  return valor === null ? "sem preço" : moeda(valor)
}

function ValorExposicao({ total }: { total: Exposicao }) {
  if (!total.comPreco)
    return (
      <strong>
        indisponível, {plural(total.semPreco, "item", "itens")} sem preço
      </strong>
    )
  return (
    <>
      <strong>{moeda(total.valor)}</strong>
      {total.semPreco > 0 &&
        " (subtotal parcial, " +
          plural(total.semPreco, "item", "itens") +
          (total.semPreco === 1
            ? " sem preço ficou de fora)"
            : " sem preço ficaram de fora)")}
    </>
  )
}
