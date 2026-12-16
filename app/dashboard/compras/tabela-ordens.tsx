"use client"

import { ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { dataBR, porId, type Ordem, type Painel } from "./modelo"
import { agruparOrdens, resumoPendente } from "./ordens-calculo"
import s from "./compras.module.css"

// Lista da aba Ordens de compra. Agrupa por OC para que uma ordem com vários
// itens apareça uma vez só, com pendente resumido por unidade de compra.
export function TabelaOrdens({
  dados,
  ordens,
  abrirOrdem,
}: {
  dados: Painel
  ordens: Ordem[]
  abrirOrdem: (ordem: string) => void
}) {
  const produtos = porId(dados.produtos)
  const fornecedores = porId(dados.fornecedores)
  const filiais = porId(dados.filiais)
  const grupos = agruparOrdens(ordens)
  return (
    <table>
      <thead>
        <tr>
          <th>Ordem</th>
          <th>Produto e fornecedor</th>
          <th>Destino</th>
          <th>Pendente</th>
          <th>Situação</th>
          <th>Entrega</th>
          <th>
            <span className="sr-only">Ações</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {grupos.map((grupo) => {
          const o = grupo.base
          const itens = grupo.itens
          const pendentes = itens.flatMap((i) =>
            i.entregas.filter((e) => e.situacao === "pendente")
          )
          const datas = pendentes
            .map((e) => e.data)
            .filter((d): d is string => !!d)
            .sort()
          const prazo = datas[0] ?? null
          const atraso = o.estado === "aberto" && prazo && prazo < dados.hoje
          const dataOrdem = o.emissao ?? o.comprada
          const nomeFornecedor =
            fornecedores.get(o.fornecedor ?? "")?.nome ?? "Sem fornecedor"
          const descricao =
            itens.length === 1
              ? (produtos.get(o.produto)?.descricao ?? "Produto não encontrado")
              : itens.length + " itens"
          const proposta = o.propostaId
            ? "#" + o.propostaId.slice(0, 8)
            : null
          return (
            <tr key={grupo.id}>
              <td>
                <button
                  type="button"
                  className={s.link}
                  onClick={() => abrirOrdem(o.ordem)}
                >
                  OC {o.numero}
                </button>
                <small>{dataOrdem ? dataBR(dataOrdem) : "—"}</small>
                {proposta && <small>Proposta {proposta}</small>}
              </td>
              <td>
                {descricao}
                <small>{nomeFornecedor}</small>
              </td>
              <td data-label="Destino">{filiais.get(o.filial)?.nome}</td>
              <td data-label="Pendente">{resumoPendente(grupo)}</td>
              <td>
                <span
                  className={s.situacao}
                  data-tom={
                    atraso
                      ? "atraso"
                      : o.estado === "aberto"
                        ? "comprado"
                        : "pendencia"
                  }
                >
                  {atraso
                    ? "Em atraso"
                    : itens.length > 1
                      ? (o.situacaoOrdem || o.situacao)
                      : (o.situacao ?? o.situacaoOrdem)}
                </span>
              </td>
              <td data-label="Entrega">
                {o.estado === "aberto" ? dataBR(prazo) : "—"}
              </td>
              <td>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={"Abrir OC " + o.numero}
                  onClick={() => abrirOrdem(o.ordem)}
                >
                  <ChevronRight />
                </Button>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
