"use client"

// Peças visuais da fila de reposição. Recebem as contagens e o envelope do
// servidor prontos; nenhuma delas filtra, conta ou ordena posições.
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  PackageCheck,
  PackageX,
  ShoppingCart,
  Timer,
  TrendingUp,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  ALERTAS_LEGADOS,
  CARTOES,
  RAPIDOS,
  intervalo,
  numero,
  type MonitorFila,
  type Previa,
  type ItemPrevia,
  type RespostaFila,
  type SituacaoVazia,
} from "./fila"
import { dataBR, percentual, quantidade } from "./modelo"
import c from "./compras.module.css"
import s from "./fila.module.css"

const icones = {
  zerado: PackageX,
  atraso: CalendarClock,
  risco: AlertTriangle,
  falta: ShoppingCart,
  semana: Timer,
  coberto: PackageCheck,
} as const

type Filtragem = {
  contagens: Record<string, number>
  filtro: string
  filtrar: (chave: string) => void
}

export function Indicadores({ contagens, filtro, filtrar }: Filtragem) {
  return (
    <div className={s.cartoes} role="group" aria-label="Indicadores da fila">
      {CARTOES.map((c) => {
        const Icone = icones[c.chave as keyof typeof icones]
        return (
          <button
            type="button"
            key={c.chave}
            aria-pressed={filtro === c.chave}
            data-chave={c.chave}
            data-tom={c.tom}
            title={c.descricao}
            onClick={() => filtrar(c.chave)}
          >
            <span className={s.icone} aria-hidden>
              <Icone size={16} />
            </span>
            <span className={s.texto}>
              <span className={s.rotulo}>{c.titulo}</span>
              <small>{c.descricao}</small>
            </span>
            <strong>{numero(contagens[c.chave])}</strong>
          </button>
        )
      })}
    </div>
  )
}

export function FiltrosRapidos({ contagens, filtro, filtrar }: Filtragem) {
  return (
    <div className={s.rapidos} role="group" aria-label="Filtros rápidos">
      {RAPIDOS.map((r) => (
        <button
          type="button"
          key={r.chave}
          aria-pressed={filtro === r.chave}
          data-chave={r.chave}
          onClick={() => filtrar(r.chave)}
        >
          {r.titulo}
          <strong>{numero(contagens[r.chave])}</strong>
        </button>
      ))}
    </div>
  )
}

export function AlertasLegados({ contagens, filtro, filtrar }: Filtragem) {
  return (
    <section className={s.alertas} aria-label="Outros alertas">
      <h3>Outros alertas</h3>
      <ul>
        {ALERTAS_LEGADOS.map((a) => (
          <li key={a.chave}>
            <button
              type="button"
              aria-pressed={filtro === a.chave}
              data-tom={a.tom}
              disabled={!contagens[a.chave] && filtro !== a.chave}
              onClick={() => filtrar(a.chave)}
            >
              <strong>{numero(contagens[a.chave])}</strong>
              <span>{a.titulo}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Paginacao({
  resposta,
  ir,
  ocupado,
}: {
  resposta: RespostaFila
  ir: (pagina: number) => void
  ocupado: boolean
}) {
  const { pagina, paginas } = resposta
  const inicio = pagina <= 1 || ocupado
  const fim = pagina >= paginas || ocupado
  const botao = (
    rotulo: string,
    destino: number,
    travado: boolean,
    Icone: typeof ChevronLeft
  ) => (
    <Button
      variant="outline"
      size="icon"
      disabled={travado}
      aria-label={rotulo}
      title={rotulo}
      onClick={() => ir(destino)}
    >
      <Icone />
    </Button>
  )
  return (
    <nav className={s.paginacao} aria-label="Paginação da fila">
      <span aria-live="polite">{intervalo(resposta)}</span>
      <div>
        {botao("Primeira página", 1, inicio, ChevronsLeft)}
        {botao("Página anterior", pagina - 1, inicio, ChevronLeft)}
        <span className={s.paginaAtual}>
          Página {numero(pagina)} de {numero(Math.max(1, paginas))}
        </span>
        {botao("Próxima página", pagina + 1, fim, ChevronRight)}
        {botao("Última página", paginas, fim, ChevronsRight)}
      </div>
    </nav>
  )
}

const vazios: Record<SituacaoVazia, { titulo: string; apoio: string }> = {
  "sem-dados": {
    titulo: "Nenhuma posição de estoque nesta leitura.",
    apoio: "Confira a conexão com o banco ou tente novamente.",
  },
  "sem-pendencias": {
    titulo: "Nenhum item exige ação agora.",
    apoio: "Itens cobertos por compra e com estoque normal estão em Todos os produtos.",
  },
  "sem-resultado": {
    titulo: "Nenhum resultado para a busca.",
    apoio: "Confira o termo, a filial e a família escolhidas.",
  },
  "filtro-vazio": {
    titulo: "Nenhum item neste filtro.",
    apoio: "Escolha outro indicador ou veja todos os produtos.",
  },
}

export function Vazio({
  situacao,
  limpar,
  verTodos,
}: {
  situacao: SituacaoVazia
  limpar: () => void
  verTodos?: () => void
}) {
  const { titulo, apoio } = vazios[situacao]
  const Icone = situacao === "sem-pendencias" ? CheckCircle2 : ClipboardList
  return (
    <div className={s.vazio} role="status" data-situacao={situacao}>
      <Icone aria-hidden />
      <strong>{titulo}</strong>
      <span>{apoio}</span>
      <div>
        {(situacao === "sem-resultado" || situacao === "filtro-vazio") && (
          <Button variant="outline" onClick={limpar}>
            Limpar filtros
          </Button>
        )}
        {verTodos && situacao !== "sem-dados" && (
          <Button variant="ghost" onClick={verTodos}>
            Ver todos os produtos
          </Button>
        )}
      </div>
    </div>
  )
}

// Alerta do dia do monitor antigo: data do último fechamento e prévia de até
// 3 itens por lista, vindas prontas do servidor (sem séries nem nova leitura).
export function AlertaDoDia({
  monitor,
  filiais,
  filtro,
  verTodos,
  abrir,
}: {
  monitor: MonitorFila | undefined
  filiais: { id: string; nome: string }[]
  filtro: string
  // Leva sempre à lista correspondente; não alterna como os cartões.
  verTodos: (chave: string) => void
  abrir: (item: ItemPrevia) => void
}) {
  if (!monitor) return null
  const nomes = new Map(filiais.map((f) => [f.id, f.nome]))
  const listas: {
    chave: string
    titulo: string
    icone: typeof AlertTriangle
    previa: Previa
    semDados: string
    valor: (i: ItemPrevia) => string
  }[] = [
    {
      chave: "novas",
      titulo: "Entraram abaixo do mínimo",
      icone: AlertTriangle,
      previa: monitor.novas,
      semDados: "Sem dois fechamentos para comparar.",
      valor: (i) => "Agora " + quantidade(i.saldo, i.unidade),
    },
    {
      chave: "acelerados",
      titulo: "Vendas aceleradas na semana",
      icone: TrendingUp,
      previa: monitor.acelerados,
      semDados: "Sem histórico de vendas para comparar.",
      valor: (i) => percentual(i.variacao ?? 0),
    },
  ]
  return (
    <div className={c.monitor + " " + s.alertaDia}>
      <section aria-label="Alerta do dia">
        <h3>
          Alerta do dia
          <small>
            {monitor.fechamento
              ? "Fechamento de " + dataBR(monitor.fechamento)
              : "Sem fechamento diário"}
          </small>
        </h3>
        <div className={c.listas}>
          {listas.map(({ chave, titulo, icone: Icone, previa, semDados, valor }) => (
            <div key={chave}>
              <h4>
                <Icone size={15} aria-hidden />
                {titulo}
                {!previa.semDados && <strong>{numero(previa.total)}</strong>}
              </h4>
              {!previa.itens.length && (
                <p>{previa.semDados ? semDados : "Nenhum item."}</p>
              )}
              <ul>
                {previa.itens.map((i) => (
                  <li key={i.produto + "/" + i.filial}>
                    <button type="button" onClick={() => abrir(i)}>
                      {i.descricao}
                      <small>{nomes.get(i.filial) ?? i.filial}</small>
                    </button>
                    <span>{valor(i)}</span>
                  </li>
                ))}
              </ul>
              {previa.total > previa.itens.length && (
                <button
                  type="button"
                  aria-pressed={filtro === chave}
                  onClick={() => verTodos(chave)}
                >
                  Ver todos os {numero(previa.total)}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
