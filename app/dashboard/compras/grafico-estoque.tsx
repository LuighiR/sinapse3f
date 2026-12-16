"use client"

import { useEffect, useRef, useState, type PointerEvent } from "react"
import { dataBR, type Posicao } from "./modelo"
import {
  diaMes,
  entreDias,
  escala,
  linhaDoTempo,
  numero,
  porcento,
  semanas,
  trechos,
} from "./relatorios-calculos"
import s from "./relatorios.module.css"

export type Marco = { data: string; titulo: string; tom: string }

const periodos = [
  { titulo: "Período completo", antes: Infinity },
  { titulo: "30 dias e projeção", antes: 30 },
  { titulo: "Só projeção", antes: 0 },
]
const ALTURA = 218
const VENDAS = 58
const TOPO = 30
const EIXO = 22

const compacto = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
})
const semana = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  timeZone: "UTC",
})

export function GraficoEstoque({
  posicao,
  hoje,
  unidade,
  marcos,
}: {
  posicao: Posicao
  hoje: string
  unidade: string
  marcos: Marco[]
}) {
  const quadro = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(500)
  const [periodo, setPeriodo] = useState(0)
  const [dia, setDia] = useState(hoje)

  useEffect(() => {
    const alvo = quadro.current
    if (!alvo) return
    const observador = new ResizeObserver(([entrada]) =>
      setLargura(Math.max(240, Math.round(entrada.contentRect.width)))
    )
    observador.observe(alvo)
    return () => observador.disconnect()
  }, [])

  const { analise } = posicao
  const todos = linhaDoTempo(posicao, hoje)
  const doPassado = todos.some((p) => p.data < hoje)
  const pontos = todos.filter(
    (p) => entreDias(p.data, hoje) <= periodos[periodo].antes
  )
  const temSaldo = pontos.some((p) => p.data < hoje && p.saldo !== null)
  const temNormal = pontos.some((p) => p.data > hoje && p.normal !== null)
  const temRapido = pontos.some((p) => p.data > hoje && p.rapido !== null)
  const temVendas = pontos.some((p) => p.venda !== null)
  const entregas = pontos.filter((p) => p.entrada > 0)
  const picos = semanas(analise.historico, hoje).filter(
    (b) => b.pico && b.fim >= pontos[0].data
  )
  const minimo = posicao.minimo == null ? null : Number(posicao.minimo)
  const maximo = posicao.maximo == null ? null : Number(posicao.maximo)

  const valores = pontos.flatMap((p) =>
    [p.saldo, p.normal, p.rapido].filter((v) => v !== null)
  )
  const graus = escala(
    Math.min(0, ...valores),
    Math.max(1, minimo ?? 0, maximo ?? 0, ...valores)
  )
  const base = graus[0]
  const teto = graus.at(-1)!
  const rotulos = graus.map((g) =>
    teto - base >= 10000 ? compacto.format(g) : numero(g)
  )
  const esquerda = 12 + Math.max(...rotulos.map((r) => r.length)) * 6.4
  const direita = largura - 12
  const ultimo = Math.max(1, pontos.length - 1)
  const passo = (direita - esquerda) / ultimo
  const x = (i: number) => esquerda + i * passo
  const y = (v: number) => TOPO + ALTURA - ((v - base) / (teto - base)) * ALTURA
  const indiceDe = (data: string) => entreDias(pontos[0].data, data)
  const visivel = (data: string) =>
    data >= pontos[0].data && data <= pontos.at(-1)!.data
  const caminho = (serie: (number | null)[]) =>
    trechos(serie)
      .map((trecho) =>
        // Um dia isolado entre falhas vira um ponto, graças à ponta redonda.
        trecho.length === 1
          ? `M${x(trecho[0][0])} ${y(trecho[0][1])}h0.01`
          : "M" + trecho.map(([i, v]) => `${x(i)} ${y(v)}`).join("L")
      )
      .join("")

  const topoVendas = TOPO + ALTURA + 30
  const fundo = temVendas ? topoVendas + VENDAS : TOPO + ALTURA
  const maiorVenda = Math.max(
    analise.mediaBase ?? 0,
    ...pontos.map((p) => p.venda ?? 0),
    1e-9
  )
  const yVenda = (v: number) =>
    topoVendas + VENDAS - (Math.max(0, v) / maiorVenda) * VENDAS
  const barra = Math.min(14, Math.max(1.2, passo - (passo > 5 ? 2 : 0.8)))

  // Datas de sete em sete dias a partir de hoje, sem encostar os rótulos.
  const intervalo = 7 * Math.max(1, Math.ceil(50 / (passo * 7)))
  const indiceHoje = indiceDe(hoje)
  const datas = pontos
    .map((p, i) => ({ ...p, i }))
    .filter(
      ({ i }) =>
        (i - indiceHoje) % intervalo === 0 &&
        (i === indiceHoje || (x(i) > esquerda + 8 && x(i) < direita - 8))
    )
  const semEstoque = trechos(
    pontos.map((p) =>
      p.data > hoje && p.normal !== null && p.normal <= 0 ? 0 : null
    )
  )

  const ultimas: number[] = []
  const sinais = marcos
    .map((marco, i) => ({ ...marco, ordem: i + 1 }))
    .filter((m) => visivel(m.data))
    .map((m) => {
      const px = x(indiceDe(m.data))
      let linha = ultimas.findIndex((fim) => px - fim >= 18)
      if (linha < 0) linha = ultimas.length
      ultimas[linha] = px
      return { ...m, px, cy: 9 + linha * 18 }
    })

  const indice = visivel(dia) ? indiceDe(dia) : indiceHoje
  const ponto = pontos[indice]
  const passada = ponto.data < hoje
  const leitura: [string, string, string?][] = passada
    ? [
        ["Saldo registrado", numero(ponto.saldo, unidade), "saldo"],
        ["Venda no dia", numero(ponto.venda, unidade), "venda"],
      ]
    : ponto.data === hoje
      ? [["Saldo atual", numero(ponto.saldo, unidade), "saldo"]]
      : [
          ["Ritmo de 30 dias", numero(ponto.normal, unidade), "normal"],
          ["Ritmo da semana", numero(ponto.rapido, unidade), "rapido"],
          [
            "Entrega prevista",
            ponto.entrada ? numero(ponto.entrada, unidade) : "Nenhuma",
            "entrada",
          ],
        ]
  const diaTexto =
    ponto.data === hoje
      ? "Hoje, " + dataBR(hoje)
      : semana.format(new Date(ponto.data + "T00:00:00Z")).replace(".", "") +
        ", " +
        dataBR(ponto.data)

  function apontar(e: PointerEvent<SVGSVGElement>) {
    const { left } = e.currentTarget.getBoundingClientRect()
    const i = Math.round((e.clientX - left - esquerda) / passo)
    setDia(pontos[Math.min(pontos.length - 1, Math.max(0, i))].data)
  }

  const limites = [
    minimo !== null && minimo === maximo
      ? { valor: minimo, nome: "Mínimo e máximo" }
      : null,
    minimo !== null && minimo !== maximo
      ? { valor: minimo, nome: "Mínimo" }
      : null,
    maximo !== null && minimo !== maximo
      ? { valor: maximo, nome: "Máximo" }
      : null,
  ].filter((l) => l !== null)
  const juntos =
    limites.length === 2 &&
    Math.abs(y(limites[0].valor) - y(limites[1].valor)) < 15

  return (
    <figure className={s.grafico}>
      {doPassado && (
        <div className={s.filtros} role="group" aria-label="Período do gráfico">
          {periodos.map(({ titulo }, i) => (
            <button
              key={titulo}
              type="button"
              aria-pressed={periodo === i}
              onClick={() => setPeriodo(i)}
            >
              {titulo}
            </button>
          ))}
        </div>
      )}
      <ul className={s.legenda}>
        {temSaldo && <li data-serie="saldo">Saldo registrado</li>}
        {temNormal && <li data-serie="normal">Projeção no ritmo de 30 dias</li>}
        {temRapido && <li data-serie="rapido">Projeção no ritmo da semana</li>}
        {entregas.length > 0 && <li data-serie="entrada">Entrega prevista</li>}
        {semEstoque.length > 0 && <li data-serie="falta">Sem estoque</li>}
      </ul>
      <div className={s.leitura}>
        <strong>{diaTexto}</strong>
        <dl>
          {leitura.map(([nome, valor, serie]) => (
            <div key={nome}>
              <dt data-serie={serie}>{nome}</dt>
              <dd>{valor}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div ref={quadro} className={s.quadro}>
        <div className={s.zonas} aria-hidden="true">
          <span style={{ width: x(indiceHoje) }}>
            {pontos[0].data < hoje && x(indiceHoje) - esquerda > 70 && "Registrado"}
          </span>
          <span>
            {pontos.at(-1)!.data > hoje && direita - x(indiceHoje) > 60 && "Previsão"}
          </span>
        </div>
        <svg
          width={largura}
          height={fundo + EIXO}
          role="img"
          aria-label={
            `Saldo em ${unidade} de ${dataBR(pontos[0].data)} a ${dataBR(pontos.at(-1)!.data)}. ` +
            marcos.map((m) => `${m.titulo}: ${dataBR(m.data)}.`).join(" ") +
            " Os valores de cada dia estão no controle e na tabela abaixo."
          }
          onPointerMove={apontar}
          onPointerDown={apontar}
        >
          {pontos.at(-1)!.data > hoje && (
            <rect
              className={s.zonaPrevisao}
              x={x(indiceHoje)}
              y={TOPO}
              width={Math.max(0, direita - x(indiceHoje))}
              height={fundo - TOPO}
            />
          )}
          {semEstoque.map((trecho) => {
            const de = Math.max(esquerda, x(trecho[0][0]) - passo / 2)
            const ate = Math.min(direita, x(trecho.at(-1)![0]) + passo / 2)
            return (
              <rect
                key={trecho[0][0]}
                className={s.faixaFalta}
                x={de}
                y={TOPO}
                width={Math.max(1, ate - de)}
                height={ALTURA}
              />
            )
          })}
          {graus.map((g, i) => (
            <g key={g}>
              <line
                className={s.grade}
                x1={esquerda}
                x2={direita}
                y1={y(g)}
                y2={y(g)}
              />
              <text x={esquerda - 8} y={y(g) + 4} textAnchor="end">
                {rotulos[i]}
              </text>
            </g>
          ))}
          <line
            className={s.hoje}
            x1={x(indiceHoje)}
            x2={x(indiceHoje)}
            y1={TOPO}
            y2={fundo}
          />
          {limites.map(({ valor, nome }, i) => (
            <line
              key={nome}
              className={s.referencia}
              data-tipo={i}
              x1={esquerda}
              x2={direita}
              y1={y(valor)}
              y2={y(valor)}
            />
          ))}
          <path
            className={s.linhaSaldo}
            d={caminho(pontos.map((p) => p.saldo))}
          />
          <path
            className={s.linhaRapido}
            d={caminho(pontos.map((p) => p.rapido))}
          />
          <path
            className={s.linhaNormal}
            d={caminho(pontos.map((p) => p.normal))}
          />
          {limites.map(({ valor, nome }, i) => (
            <text
              key={nome}
              className={s.nomeLimite}
              x={esquerda + 5}
              y={y(valor) + (juntos && !i ? 13 : -5)}
            >
              {nome} {numero(valor)}
            </text>
          ))}
          {entregas.map((p) => {
            const px = x(indiceDe(p.data))
            return (
              <path
                key={p.data}
                className={s.entrada}
                d={`M${px} ${TOPO + ALTURA - 11}l5.5 10h-11z`}
              />
            )
          })}
          {temVendas && (
            <>
              <text x={esquerda} y={topoVendas - 8}>
                Vendas por dia
                {analise.mediaBase !== null &&
                  " · tracejado: média anterior de " +
                    numero(analise.mediaBase, unidade)}
              </text>
              <text x={esquerda - 8} y={topoVendas + 8} textAnchor="end">
                {maiorVenda >= 10000
                  ? compacto.format(maiorVenda)
                  : numero(maiorVenda, "", maiorVenda < 10 ? 1 : 0)}
              </text>
              {picos.map((b) => {
                const de = Math.max(esquerda, x(indiceDe(b.inicio)) - passo / 2)
                const ate = x(indiceDe(b.fim)) + passo / 2
                return (
                  <rect
                    key={b.inicio}
                    className={s.faixaPico}
                    x={de}
                    y={topoVendas}
                    width={Math.max(1, ate - de)}
                    height={VENDAS}
                  />
                )
              })}
              {pontos.map(
                (p, i) =>
                  p.venda !== null && (
                    <rect
                      key={p.data}
                      className={s.venda}
                      data-pico={
                        picos.some(
                          (b) => p.data >= b.inicio && p.data <= b.fim
                        ) || undefined
                      }
                      x={x(i) - barra / 2}
                      y={yVenda(p.venda)}
                      width={barra}
                      height={topoVendas + VENDAS - yVenda(p.venda)}
                    />
                  )
              )}
              {analise.mediaBase !== null && (
                <line
                  className={s.referencia}
                  x1={esquerda}
                  x2={x(Math.max(0, indiceHoje - 0.5))}
                  y1={yVenda(analise.mediaBase)}
                  y2={yVenda(analise.mediaBase)}
                />
              )}
              <line
                className={s.grade}
                x1={esquerda}
                x2={direita}
                y1={topoVendas + VENDAS}
                y2={topoVendas + VENDAS}
              />
            </>
          )}
          {datas.map(({ data, i }) => (
            <text
              key={data}
              className={data === hoje ? s.rotuloHoje : undefined}
              x={Math.min(direita - 10, Math.max(esquerda + 6, x(i)))}
              y={fundo + 16}
              textAnchor="middle"
            >
              {data === hoje ? "Hoje" : diaMes(data)}
            </text>
          ))}
          <line
            className={s.mira}
            x1={x(indice)}
            x2={x(indice)}
            y1={TOPO}
            y2={fundo}
          />
          {[
            [ponto.data > hoje ? ponto.rapido : null, "rapido"],
            [ponto.data > hoje ? ponto.normal : null, "normal"],
            [ponto.saldo, "saldo"],
          ].map(
            ([valor, serie]) =>
              valor !== null && (
                <circle
                  key={serie}
                  className={s.ponto}
                  data-serie={serie}
                  cx={x(indice)}
                  cy={y(Number(valor))}
                  r={4.5}
                />
              )
          )}
          {sinais.map((m) => (
            <g key={m.ordem} className={s.marco} data-tom={m.tom}>
              <line x1={m.px} x2={m.px} y1={m.cy + 8} y2={TOPO + ALTURA} />
              <circle cx={m.px} cy={m.cy} r={8} />
              <text x={m.px} y={m.cy + 3.8} textAnchor="middle">
                {m.ordem}
              </text>
            </g>
          ))}
        </svg>
        <input
          type="range"
          aria-label="Dia em análise"
          aria-valuetext={
            diaTexto + ". " + leitura.map(([n, v]) => n + ": " + v).join(". ")
          }
          min={0}
          max={pontos.length - 1}
          value={indice}
          onChange={(e) => setDia(pontos[Number(e.target.value)].data)}
          style={{ marginLeft: esquerda - 8, width: direita - esquerda + 16 }}
        />
      </div>
      {marcos.length > 0 && (
        <ol className={s.marcos}>
          {marcos.map((m, i) => (
            <li key={m.titulo} data-tom={m.tom}>
              <span>{i + 1}</span>
              {m.titulo}
              <time dateTime={m.data}>{dataBR(m.data)}</time>
            </li>
          ))}
        </ol>
      )}
      {picos.length > 0 && (
        <p className={s.picos}>
          <strong>Semanas de pico, destacadas nas vendas:</strong>{" "}
          {picos
            .map(
              (b) =>
                `${diaMes(b.inicio)} a ${diaMes(b.fim)} (${porcento(b.variacao!)})`
            )
            .join(", ")}
          . Comparação com a média das outras semanas completas do período.
        </p>
      )}
      <details className={s.detalhes}>
        <summary>Como ler o gráfico</summary>
        <ul>
          <li>
            À esquerda de hoje está o <strong>registrado</strong>: saldo e
            venda de cada dia. À direita, sobre o fundo sombreado, está a{" "}
            <strong>previsão</strong>, que é uma estimativa e não uma leitura
            do estoque.
          </li>
          <li>
            A linha contínua é o saldo registrado. A tracejada azul projeta o
            saldo no ritmo de 30 dias e a laranja, no ritmo da última semana.
          </li>
          <li>
            Os triângulos verdes são entregas com data. Entregas vencidas ou sem
            data não aparecem. A faixa vermelha marca os dias sem estoque.
          </li>
          <li>
            As linhas pontilhadas são o mínimo e o máximo atuais. Os números
            no topo correspondem aos marcos listados abaixo do gráfico.
          </li>
          {temVendas && (
            <li>
              As barras cinza são as vendas por dia, na unidade de estoque. O
              pontilhado é a média das 8 semanas anteriores e o fundo escuro
              destaca semanas de pico.
            </li>
          )}
        </ul>
      </details>
      <details className={s.detalhes}>
        <summary>Ver valores de cada dia</summary>
        <div
          className={s.tabela}
          tabIndex={0}
          role="region"
          aria-label="Valores de cada dia"
        >
          <table>
            <thead>
              <tr>
                {[
                  "Dia",
                  "Saldo",
                  "Venda",
                  "Ritmo 30 dias",
                  "Ritmo semana",
                  "Entrega",
                ].map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pontos.map((p) => (
                <tr key={p.data} data-hoje={p.data === hoje || undefined}>
                  <th scope="row">
                    {p.data === hoje ? "Hoje" : dataBR(p.data)}
                  </th>
                  <td>{numero(p.saldo)}</td>
                  <td>{numero(p.venda)}</td>
                  <td>{p.data > hoje ? numero(p.normal) : "—"}</td>
                  <td>{p.data > hoje ? numero(p.rapido) : "—"}</td>
                  <td>{p.entrada ? numero(p.entrada) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
