"use client"

import { AlertTriangle, Info } from "lucide-react"
import { GraficoEstoque, type Marco } from "./grafico-estoque"
import { dataBR, type Painel, type Posicao } from "./modelo"
import {
  dataEm,
  entreDias,
  entregaAposFalta,
  numero,
  plural,
  porcento,
  prazoEmDias,
  somarDias,
} from "./relatorios-calculos"
import s from "./relatorios.module.css"

const vereditos = {
  zerado: { titulo: "Sem estoque hoje", tom: "falta" },
  urgente: { titulo: "Acaba em até 1 dia", tom: "falta" },
  mes: { titulo: "Acaba em menos de 30 dias", tom: "atraso" },
  estavel: { titulo: "Sem falta prevista em 30 dias", tom: "normal" },
  sem_giro: { titulo: "Sem vendas nos últimos 30 dias", tom: "neutro" },
  sem_historico: { titulo: "Sem histórico de vendas", tom: "neutro" },
  sem_saldo: { titulo: "Saldo não informado", tom: "neutro" },
  encomenda: { titulo: "Sob encomenda", tom: "neutro" },
}

export function AnaliseItem({
  posicao,
  dados,
}: {
  posicao: Posicao
  dados: Painel
}) {
  const { analise: a } = posicao
  const { hoje, demo } = dados
  const unidade =
    dados.produtos.find((p) => p.id === posicao.produto)?.unidade ?? ""
  const filial = dados.filiais.find((f) => f.id === posicao.filial)?.nome
  const veredito = vereditos[a.risco]
  const proxima = entregaAposFalta(posicao, dados)
  const chegada = dataEm(
    hoje,
    a.prazoMedio === null ? null : Math.ceil(a.prazoMedio)
  )
  // Pedir depois da data limite faz a compra chegar depois da falta.
  const atraso = a.pedirAte
    ? Math.max(0, entreDias(a.pedirAte, hoje))
    : a.risco === "zerado" && chegada
      ? entreDias(hoje, chegada)
      : null
  const faltaSemana =
    a.acelerado && a.diasSemana !== null && a.diasSemana > 0
      ? dataEm(hoje, Math.floor(a.diasSemana))
      : null

  const marcos: Marco[] = []
  if (a.pedirAte)
    marcos.push({
      data: a.pedirAte,
      titulo: a.pedirAte < hoje ? "Pedir até (já passou)" : "Pedir até",
      tom: "pedido",
    })
  if (faltaSemana && faltaSemana !== a.dataRuptura)
    marcos.push({
      data: faltaSemana,
      titulo: "Falta no ritmo da semana",
      tom: "atraso",
    })
  if (a.dataRuptura)
    marcos.push({ data: a.dataRuptura, titulo: "Falta prevista", tom: "falta" })
  if (chegada)
    marcos.push({
      data: chegada,
      titulo: "Chegada se comprar hoje",
      tom: "comprado",
    })
  marcos.sort((m, n) => m.data.localeCompare(n.data))

  const avisos: string[] = []
  if (a.chegaTarde)
    avisos.push(
      proxima
        ? `A OC ${proxima.numero} chega em ${dataBR(proxima.data)}, ` +
            (proxima.atraso
              ? plural(proxima.atraso, "dia", "dias") + " depois da falta."
              : "no mesmo dia da falta. Confirme o horário da entrega.")
        : "Há entrega prevista para o dia da falta ou depois."
    )
  if (posicao.proxima === hoje && a.projecao.some((p) => p.saldo !== null))
    avisos.push("A projeção já conta com a entrega prevista para hoje.")
  if (posicao.vencida)
    avisos.push(
      `A entrega vencida em ${dataBR(posicao.vencida)} fica fora da projeção até ter nova data.`
    )
  if (posicao.semData)
    avisos.push("O pedido sem data de entrega fica fora da projeção.")
  if (a.incompleta && !posicao.vencida && !posicao.semData)
    avisos.push("Projeção parcial. Há dados de compra a conferir.")
  if (a.semMaximo && a.risco !== "encomenda")
    avisos.push("Sem máximo válido, não há como medir excesso.")

  const temGrafico =
    a.historico.some((h) => h.saldo !== null || h.venda !== null) ||
    a.projecao.some((p) => p.saldo !== null || p.rapido !== null)

  const duracao = [
    {
      nome: "Saldo de hoje",
      valor:
        a.risco === "encomenda" ? "Sob encomenda" : prazoEmDias(a.cobertura),
      nota: "Sem contar pedidos",
    },
    {
      nome: "Com os pedidos",
      valor: prazoEmDias(a.dias),
      nota:
        a.aCaminho === null
          ? "Quantidade a confirmar"
          : a.aCaminho
            ? numero(a.aCaminho, unidade) + " a caminho"
            : "Nada a caminho",
    },
    {
      nome: "No ritmo da semana",
      valor: prazoEmDias(a.diasSemana),
      nota:
        a.variacao === null
          ? "Sem comparação"
          : porcento(a.variacao) + " sobre 8 semanas",
    },
  ]
  const reposicao = [
    {
      nome: "Vendas em 30 dias",
      valor: numero(a.consumo30, unidade),
      nota:
        a.mediaDia === null
          ? "Sem histórico"
          : numero(a.mediaDia, unidade) + " por dia",
    },
    {
      nome: "Prazo médio",
      valor:
        a.prazoMedio === null
          ? "Não informado"
          : numero(a.prazoMedio, a.prazoMedio === 1 ? "dia" : "dias", 1),
      nota:
        a.prazoMedio === null
          ? "Sem entregas medidas"
          : demo
            ? "Valor simulado, editável"
            : "Realizado pelo fornecedor",
    },
    {
      nome: "Se comprar hoje",
      valor:
        atraso === null
          ? "Sem estimativa"
          : atraso
            ? plural(atraso, "dia após a falta", "dias após a falta")
            : a.pedirAte === hoje || a.risco === "zerado"
              ? "Chega no dia da falta"
              : "Chega a tempo",
      nota: chegada ? "Chegada em " + dataBR(chegada) : "Falta o prazo médio",
    },
  ]
  const grupos = [
    { titulo: "Quanto o estoque dura", medidas: duracao },
    { titulo: "Para repor", medidas: reposicao },
  ]

  return (
    <section
      className={s.analise}
      aria-label={"Análise do item" + (filial ? " em " + filial : "")}
    >
      <div className={s.veredito} data-tom={veredito.tom}>
        <div>
          <h3>Análise do item</h3>
          <span>
            {[filial, unidade && "unidade " + unidade.toLowerCase()]
              .filter(Boolean)
              .join(", ")}
          </span>
        </div>
        <strong>{veredito.titulo}</strong>
        {a.risco !== "zerado" && a.dataRuptura && (
          <p>
            Falta prevista para {dataBR(a.dataRuptura)}.
            {a.evitada && " Os pedidos evitam a falta nos próximos 30 dias."}
          </p>
        )}
        {a.pedirAte && (
          <p>
            {a.pedirAte < hoje
              ? `A data para pedir passou em ${dataBR(a.pedirAte)}`
              : `Pedir até ${dataBR(a.pedirAte)}`}
            . É uma estimativa sem margem.
            {a.risco !== "zerado" &&
              " Se a entrega cair no dia da falta, o item ainda pode faltar."}
          </p>
        )}
      </div>
      <div className={s.grupoMedidas}>
        {grupos.map((g) => (
          <section key={g.titulo} aria-label={g.titulo}>
            <h4>{g.titulo}</h4>
            <dl className={s.medidas}>
              {g.medidas.map((m) => (
                <div key={m.nome}>
                  <dt>{m.nome}</dt>
                  <dd>
                    {m.valor}
                    <small>{m.nota}</small>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {avisos.length > 0 && (
        <ul className={s.avisos}>
          {avisos.map((aviso) => (
            <li key={aviso}>
              <AlertTriangle size={15} aria-hidden="true" />
              {aviso}
            </li>
          ))}
        </ul>
      )}
      {temGrafico ? (
        <GraficoEstoque
          key={posicao.produto + "/" + posicao.filial}
          posicao={posicao}
          hoje={hoje}
          unidade={unidade}
          marcos={marcos}
        />
      ) : (
        <div className={s.semDados}>
          <Info size={18} aria-hidden="true" />
          <p>
            <strong>Sem histórico diário.</strong> Faltam vendas ou saldo, então
            não há curva para desenhar.
            {dados.editavel &&
              a.risco !== "encomenda" &&
              " Informe esses valores em Ajustar estoque para ver a projeção."}
          </p>
        </div>
      )}
      <details className={s.detalhes}>
        <summary>Como a análise é feita</summary>
        <ul>
          {demo && (
            <li>
              <strong>Demonstração.</strong> Vendas, saldos passados e prazo
              médio são simulados. Alterar as vendas muda as vendas simuladas e
              a projeção, mas mantém os saldos passados.
            </li>
          )}
          <li>
            O ritmo de 30 dias é a venda média diária dos 30 dias completos até{" "}
            {dataBR(somarDias(hoje, -1))}.
          </li>
          <li>
            O ritmo da semana usa os últimos 7 dias completos, comparados com as
            8 semanas anteriores.
          </li>
          <li>
            A projeção vai até 45 dias e soma cada entrega na data prevista.
            Entregas vencidas ou sem data não entram.
          </li>
          <li>
            A data para pedir é uma estimativa sem margem: falta prevista menos
            o prazo médio. Quando a venda acelera mais de 20%, vale o ritmo da
            semana. Se a entrega cair no dia da falta, ainda pode faltar, porque
            o horário é incerto.
          </li>
          <li>
            Mínimo e máximo são os limites atuais. Falhas na linha são dias sem
            registro e nunca viram zero.
          </li>
        </ul>
      </details>
    </section>
  )
}
