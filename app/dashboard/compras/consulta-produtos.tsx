"use client"

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import {
  ArrowUpRight,
  CalendarClock,
  ClipboardList,
  PackageSearch,
  Search,
  Truck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { dataBR, quantidade, type Painel } from "./modelo"
import {
  grupoDe,
  moeda,
  precoPrincipal,
  precosDe,
  rotulos,
  type Situacao,
} from "./comercial"
import {
  buscarProdutos,
  comprasAbertas,
  fornecedoresConhecidos,
  historico,
  linhasPorFilial,
  mover,
  tabelaPrecos,
  type CompraAberta,
  type LinhaFilial,
} from "./consulta-produtos-dados"
import s from "./consulta-produtos.module.css"

type Props = {
  dados: Painel
  filial: string
  busca: string
  abrir: (produto: string, filial?: string) => void
  repor: (produto: string, filial: string) => void
}

const horario = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
})
function momento(iso: string | null | undefined) {
  if (!iso) return null
  const data = new Date(iso)
  return Number.isNaN(data.getTime()) ? null : horario.format(data)
}

function Chip({ situacao }: { situacao: Situacao | null }) {
  if (!situacao) return <span className={s.chip}>Sem posição</span>
  return (
    <span className={s.chip} data-tom={situacao}>
      {rotulos[situacao]}
    </span>
  )
}

function Entrega({ compra }: { compra: CompraAberta }) {
  if (compra.atrasoDias > 0)
    return (
      <span className={s.vermelho}>
        {`Atrasada há ${compra.atrasoDias} ${compra.atrasoDias === 1 ? "dia" : "dias"} (${dataBR(compra.proxima)})`}
      </span>
    )
  if (compra.proxima) return <span>{"Previsão " + dataBR(compra.proxima)}</span>
  return <span className={s.alerta}>Sem previsão</span>
}

function Compras({
  compras,
  outras,
  fornecedores,
  historico,
  unidade,
  contexto,
}: {
  compras: CompraAberta[]
  outras: number
  fornecedores: { nome: string; prazoDias: number | null }[]
  historico: boolean
  unidade: string
  contexto: string
}) {
  return (
    <section
      className={s.banner}
      data-tom={
        compras.some((c) => c.atrasoDias > 0)
          ? "atraso"
          : compras.length
            ? "comprado"
            : "pendencia"
      }
      aria-label="Compra e fornecedor"
    >
      <Truck size={18} aria-hidden />
      <div>
        {compras.length ? (
          <ul>
            {compras.map((c) => (
              <li key={c.id}>
                <strong>{"OC " + c.numero}</strong>
                <span>{c.fornecedor ?? "Fornecedor não informado"}</span>
                <span>
                  {c.pendenteEstoque !== null
                    ? quantidade(c.pendenteEstoque, unidade) + " pendentes"
                    : c.pendenteCompra !== null
                      ? quantidade(c.pendenteCompra, c.unidadeCompra) +
                        " pendentes, sem conversão para " +
                        unidade.toLowerCase()
                      : "Saldo pendente desconhecido"}
                </span>
                <span>{"Destino " + c.destino}</span>
                <Entrega compra={c} />
                {c.semPrevisao && c.proxima && (
                  <span className={s.alerta}>Parcela sem previsão</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            <strong>Sem compra em aberto</strong>
            {contexto}
          </p>
        )}
        {outras > 0 && (
          <p className={s.apoio}>
            {`Mais ${outras} ${outras === 1 ? "compra" : "compras"} em aberto para outras filiais. Veja o histórico abaixo.`}
          </p>
        )}
        <p className={s.apoio}>
          {fornecedores.length
            ? (historico
                ? "Fornecedores já usados em compras (histórico, não homologados): "
                : "Fornecedores conhecidos: ") +
              fornecedores
                .map(
                  (f) =>
                    f.nome +
                    (f.prazoDias === null
                      ? " (prazo não informado)"
                      : " (" + f.prazoDias + " dias)")
                )
                .join(", ")
            : "Nenhum fornecedor conhecido para este produto."}
        </p>
      </div>
    </section>
  )
}

function Filiais({
  linhas,
  total,
  unidade,
  acoes,
}: {
  linhas: LinhaFilial[]
  total: ReturnType<typeof linhasPorFilial>["total"]
  unidade: string
  acoes: (linha: LinhaFilial) => ReactNode
}) {
  const q = (valor: number | null) =>
    valor === null ? "Sem dado" : quantidade(valor, unidade)
  const t = (valor: number | null) =>
    valor === null ? "Desconhecido" : quantidade(valor, unidade)
  return (
    <div className={s.rolagem}>
      <table className={s.tabela + " " + s.filiais}>
        <thead>
          <tr>
            <th scope="col">Filial</th>
            <th scope="col">Físico</th>
            <th scope="col">Reservado</th>
            <th scope="col">Disponível</th>
            <th scope="col">Mín. / máx.</th>
            <th scope="col">A caminho</th>
            <th scope="col">Excesso</th>
            <th scope="col">Situação</th>
            <th scope="col">Entrega e saldo</th>
            <th scope="col">
              <span className={s.oculto}>Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const p = l.posicao
            return (
              <tr key={l.filial} data-selecionada={l.selecionada || undefined}>
                <th scope="row">
                  {l.nome}
                  {l.selecionada && <small>Filial selecionada</small>}
                </th>
                <td data-label="Físico">{q(l.fisico)}</td>
                <td data-label="Reservado">{q(l.reservado)}</td>
                <td data-label="Disponível">
                  <strong
                    className={p.estoque === "baixo" ? s.vermelho : undefined}
                  >
                    {q(l.disponivel)}
                  </strong>
                </td>
                <td data-label="Mín. / máx.">
                  {l.minimo === null ? "Sem dado" : quantidade(l.minimo)} /{" "}
                  {l.maximo === null ? "sem máx." : quantidade(l.maximo)}
                </td>
                <td data-label="A caminho">{q(l.aCaminho)}</td>
                <td data-label="Excesso">
                  {p.analise.semMaximo ? "Sem máximo" : q(l.excesso)}
                </td>
                <td data-label="Situação">
                  <Chip situacao={l.situacao} />
                </td>
                <td data-label="Entrega e saldo">
                  {p.vencida ? (
                    <span className={s.vermelho}>
                      {"Vencida em " + dataBR(p.vencida)}
                    </span>
                  ) : p.proxima ? (
                    <span>{"Prevista " + dataBR(p.proxima)}</span>
                  ) : p.semData ? (
                    <span className={s.alerta}>Sem previsão</span>
                  ) : (
                    <span>Sem entrega</span>
                  )}
                  <small>
                    {momento(p.atualizado)
                      ? "Saldo de " + momento(p.atualizado)
                      : "Saldo sem horário"}
                  </small>
                </td>
                <td className={s.acoesLinha}>{acoes(l)}</td>
              </tr>
            )
          })}
        </tbody>
        {linhas.length > 1 && (
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td data-label="Físico">{t(total.fisico)}</td>
              <td data-label="Reservado">{t(total.reservado)}</td>
              <td data-label="Disponível">
                <strong>{t(total.disponivel)}</strong>
              </td>
              <td data-label="Mín. / máx.">—</td>
              <td data-label="A caminho">{t(total.aCaminho)}</td>
              <td data-label="Excesso">{t(total.excesso)}</td>
              <td colSpan={3} className={s.nota}>
                Soma só quando todas as filiais informam o valor.
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

function Precos({
  dados,
  produto,
  unidade,
}: {
  dados: Painel
  produto: string
  unidade: string
}) {
  const tabela = tabelaPrecos(dados, produto)
  if (!tabela.condicoes.length)
    return (
      <p className={s.vazioCurto}>
        Nenhum preço de venda informado para este produto.
      </p>
    )
  return (
    <div className={s.rolagem}>
      <table className={s.tabela + " " + s.precos}>
        <caption>
          Reais por {unidade.toLowerCase()}. O preço geral vale para filiais sem
          preço próprio. Preço de venda, não custo.
        </caption>
        <thead>
          <tr>
            <th scope="col">Condição</th>
            {tabela.colunas.map((c) => (
              <th scope="col" key={c.filial ?? "geral"}>
                {c.filial === null ? "Geral" : "Específico · " + c.nome}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabela.condicoes.map((condicao) => (
            <tr key={condicao}>
              <th scope="row">{condicao}</th>
              {tabela.colunas.map((c) => {
                const celula = tabela.valor(condicao, c.filial)
                return (
                  <td key={c.filial ?? "geral"}>
                    {!celula ? (
                      <span className={s.apagado}>—</span>
                    ) : celula.valor === null ? (
                      <span className={s.alerta}>Valores divergentes</span>
                    ) : (
                      moeda(celula.valor)
                    )}
                    {celula?.principal && <em className={s.tag}>principal</em>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Historico({ dados, produto }: { dados: Painel; produto: string }) {
  const ordens = historico(dados, produto)
  const fornecedores = new Map(dados.fornecedores.map((f) => [f.id, f.nome]))
  const filiais = new Map(dados.filiais.map((f) => [f.id, f.nome]))
  if (!ordens.length)
    return (
      <p className={s.vazioCurto}>Nenhuma ordem de compra para este produto.</p>
    )
  return (
    <div className={s.rolagem}>
      <table className={s.tabela + " " + s.historico}>
        <thead>
          <tr>
            <th scope="col">Ordem</th>
            <th scope="col">Fornecedor e destino</th>
            <th scope="col">Situação</th>
            <th scope="col">Pedido</th>
            <th scope="col">Recebido</th>
            <th scope="col">Pendente</th>
            <th scope="col">Parcelas</th>
          </tr>
        </thead>
        <tbody>
          {ordens.map((o) => (
            <tr key={o.id}>
              <th scope="row">
                {"OC " + o.numero}
                <small>
                  {o.comprada ? dataBR(o.comprada) : "Data não informada"}
                </small>
              </th>
              <td data-label="Fornecedor e destino">
                {fornecedores.get(o.fornecedor ?? "") ??
                  "Fornecedor não informado"}
                <small>{filiais.get(o.filial) ?? "Filial " + o.filial}</small>
              </td>
              <td data-label="Situação">
                {o.situacao ?? o.situacaoOrdem}
                {o.estado === "indeterminado" && (
                  <small className={s.alerta}>Conferir dados</small>
                )}
              </td>
              <td data-label="Pedido">
                {quantidade(o.pedida, o.unidadeCompra)}
              </td>
              <td data-label="Recebido">
                {o.recebida === null
                  ? "Sem dado"
                  : quantidade(o.recebida, o.unidadeCompra)}
              </td>
              <td data-label="Pendente">
                {o.pendente === null
                  ? "Sem dado"
                  : quantidade(o.pendente, o.unidadeCompra)}
              </td>
              <td data-label="Parcelas">
                {o.entregas.length ? (
                  <ul className={s.parcelas}>
                    {o.entregas.map((e) => {
                      const atrasada =
                        o.estado === "aberto" &&
                        e.situacao === "pendente" &&
                        !!e.data &&
                        e.data < dados.hoje
                      return (
                        <li key={e.id}>
                          {e.quantidade === null
                            ? "Quantidade não informada"
                            : quantidade(e.quantidade, o.unidadeCompra)}{" "}
                          · {dataBR(e.data)} ·{" "}
                          <span className={atrasada ? s.vermelho : undefined}>
                            {atrasada
                              ? "atrasada"
                              : (e.situacao ?? "situação desconhecida")}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <span className={s.apagado}>Sem parcelas</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={s.nota}>
        Quantidades na unidade de compra de cada ordem. Notas fiscais de
        recebimento não fazem parte desta leitura.
      </p>
    </div>
  )
}

export function ConsultaProdutos({
  dados,
  filial,
  busca,
  abrir,
  repor,
}: Props) {
  const [escolhido, setEscolhido] = useState("")
  const lista = useRef<HTMLUListElement>(null)
  const detalhe = useRef<HTMLElement>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const id = useId()
  const resultados = buscarProdutos(dados, filial, busca)
  const atual =
    resultados.find((r) => r.produto.id === escolhido) ?? resultados[0]
  const nomeFilial = dados.filiais.find((f) => f.id === filial)?.nome
  const titulo = filial
    ? "Resultados na " + (nomeFilial ?? "filial selecionada")
    : "Resultados em todas as filiais"

  function focarBusca() {
    const escopo = raiz.current?.closest("section") ?? document
    const campo =
      escopo.querySelector<HTMLInputElement>('input[type="search"]') ??
      document.querySelector<HTMLInputElement>('input[type="search"]')
    campo?.focus()
    campo?.select()
  }

  function selecionar(id: string, rolar: boolean) {
    setEscolhido(id)
    if (
      rolar &&
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 760px)").matches
    )
      detalhe.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  function teclar(evento: KeyboardEvent<HTMLUListElement>) {
    const indice = resultados.findIndex(
      (r) => r.produto.id === atual?.produto.id
    )
    const proximo = mover(Math.max(0, indice), resultados.length, evento.key)
    if (proximo === null) return
    evento.preventDefault()
    const alvo = resultados[proximo]
    setEscolhido(alvo.produto.id)
    lista.current
      ?.querySelectorAll<HTMLButtonElement>("button[data-produto]")
      [proximo]?.focus()
  }

  if (!atual)
    return (
      <div className={s.consulta} ref={raiz}>
        <div className={s.grade}>
          <div className={s.vazio} role="status">
            <PackageSearch aria-hidden />
            <strong>Nenhum produto encontrado</strong>
            <span>
              {filial
                ? "Nenhum produto com posição na " +
                  (nomeFilial ?? "filial selecionada") +
                  " corresponde à busca."
                : "Nenhum produto corresponde à busca."}
            </span>
            <Button type="button" variant="outline" onClick={focarBusca}>
              <Search />
              Focar busca
            </Button>
          </div>
        </div>
      </div>
    )

  const produto = atual.produto
  const unidade = produto.unidade
  const grupo = grupoDe(produto)
  const { linhas, total } = linhasPorFilial(dados, produto.id, filial)
  const todasCompras = comprasAbertas(dados, produto.id, "")
  const compras = filial
    ? todasCompras.filter((c) => c.filial === filial)
    : todasCompras
  const preco = precoPrincipal(dados, produto.id, filial)
  const temPrecoDeFilial = precosDe(dados).some(
    (p) => p.produto === produto.id && p.filial !== null
  )
  const alvoReposicao =
    filial && linhas.some((l) => l.filial === filial)
      ? filial
      : ([...linhas].sort(
          (a, b) =>
            (a.posicao.analise.dias ?? Number.MAX_VALUE) -
            (b.posicao.analise.dias ?? Number.MAX_VALUE)
        )[0]?.filial ?? "")

  return (
    <div className={s.consulta} ref={raiz}>
      <div className={s.grade}>
        <section className={s.resultados} aria-labelledby={id + "-resultados"}>
          <header>
            <h3 id={id + "-resultados"}>{titulo}</h3>
            <span>
              {resultados.length +
                (resultados.length === 1 ? " produto" : " produtos")}
            </span>
          </header>
          <ul
            ref={lista}
            aria-label={titulo}
            onKeyDown={teclar}
            className={s.itens}
          >
            {resultados.map((r) => {
              const ativo = r.produto.id === produto.id
              return (
                <li key={r.produto.id}>
                  <button
                    type="button"
                    data-produto={r.produto.id}
                    aria-current={ativo ? "true" : undefined}
                    tabIndex={ativo ? 0 : -1}
                    onClick={() => selecionar(r.produto.id, true)}
                  >
                    <span className={s.codigo}>{r.produto.codigo}</span>
                    <span className={s.descricao}>{r.produto.descricao}</span>
                    <span className={s.estado}>
                      <Chip situacao={r.situacao} />
                      {!filial && (
                        <small>
                          {r.filiais > 1
                            ? "Pior situação em " + r.filiais + " filiais"
                            : r.filiais === 1
                              ? "1 filial"
                              : "Sem posição"}
                        </small>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className={s.dica}>Use as setas para percorrer a lista.</p>
        </section>

        <section
          className={s.detalhe}
          ref={detalhe}
          aria-labelledby={id + "-produto"}
        >
          <header className={s.topo}>
            <div className={s.identidade}>
              <h3 id={id + "-produto"}>{produto.descricao}</h3>
              <dl className={s.atributos}>
                <div>
                  <dt>Código</dt>
                  <dd>{produto.codigo}</dd>
                </div>
                <div>
                  <dt>Referência</dt>
                  <dd>{produto.referencia ?? "Sem referência"}</dd>
                </div>
                <div>
                  <dt>Grupo</dt>
                  <dd>{grupo ?? "Sem grupo"}</dd>
                </div>
                <div>
                  <dt>Unidade</dt>
                  <dd>{unidade}</dd>
                </div>
                {produto.barras && (
                  <div>
                    <dt>Barras</dt>
                    <dd>{produto.barras}</dd>
                  </div>
                )}
              </dl>
            </div>
            <div className={s.preco}>
              <span>Preço principal</span>
              {preco ? (
                <>
                  <strong>
                    {moeda(preco.valor)}
                    <small>/{unidade.toLowerCase()}</small>
                  </strong>
                  <small>
                    {preco.condicao} ·{" "}
                    {preco.origem === "filial"
                      ? "preço da " + (nomeFilial ?? "filial")
                      : "preço geral"}
                  </small>
                </>
              ) : (
                <>
                  <strong className={s.indisponivel}>Preço indisponível</strong>
                  <small>
                    {!filial && temPrecoDeFilial
                      ? "Sem preço geral. Escolha a filial ou veja a tabela."
                      : "Sem preço principal válido"}
                  </small>
                </>
              )}
            </div>
          </header>

          <div className={s.botoes}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => abrir(produto.id, filial || undefined)}
            >
              <ArrowUpRight />
              Abrir ficha
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!alvoReposicao}
              title={
                alvoReposicao
                  ? undefined
                  : "Produto sem posição de estoque para repor"
              }
              onClick={() => alvoReposicao && repor(produto.id, alvoReposicao)}
            >
              <ClipboardList />
              Ver na reposição
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={focarBusca}
            >
              <Search />
              Focar busca
            </Button>
          </div>

          <Compras
            compras={compras}
            outras={todasCompras.length - compras.length}
            fornecedores={fornecedoresConhecidos(dados, produto.id)}
            historico={dados.fonteOfertas === "historico"}
            unidade={unidade}
            contexto={
              filial
                ? " para a " + (nomeFilial ?? "filial selecionada") + "."
                : "."
            }
          />

          <section aria-labelledby={id + "-filiais"}>
            <h4 id={id + "-filiais"} className={s.secao}>
              <CalendarClock size={16} aria-hidden />
              Comparação entre filiais
              <span>
                {filial
                  ? "Todas as filiais com posição. A selecionada está destacada."
                  : "Todas as filiais com posição deste produto."}
              </span>
            </h4>
            {linhas.length ? (
              <Filiais
                linhas={linhas}
                total={total}
                unidade={unidade}
                acoes={(l) => (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Abrir ficha nesta filial"
                      aria-label={"Abrir ficha na " + l.nome}
                      onClick={() => abrir(produto.id, l.filial)}
                    >
                      <ArrowUpRight />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Ver na reposição desta filial"
                      aria-label={"Ver reposição na " + l.nome}
                      onClick={() => repor(produto.id, l.filial)}
                    >
                      <ClipboardList />
                    </Button>
                  </>
                )}
              />
            ) : (
              <p className={s.vazioCurto}>
                Sem posição de estoque registrada para este produto.
              </p>
            )}
          </section>

          <section aria-labelledby={id + "-precos"}>
            <h4 id={id + "-precos"} className={s.secao}>
              Preços de venda por condição
            </h4>
            <Precos dados={dados} produto={produto.id} unidade={unidade} />
          </section>

          <section aria-labelledby={id + "-historico"}>
            <h4 id={id + "-historico"} className={s.secao}>
              Histórico de ordens
              <span>Todas as filiais, mais recentes primeiro.</span>
            </h4>
            <Historico dados={dados} produto={produto.id} />
          </section>
        </section>
      </div>
    </div>
  )
}
