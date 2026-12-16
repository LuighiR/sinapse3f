"use client"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { dataBR, quantidade } from "./modelo"
import type { OrdemEmAberto } from "./reposicao"

export function textoOrdemEmAberto(
  oc: OrdemEmAberto,
  nomeFornecedor: (id: string | null) => string,
  hoje: string
): string {
  const fornecedor = nomeFornecedor(oc.fornecedor) || "Fornecedor não informado"
  const partes = ["OC " + oc.numero, fornecedor]
  if (oc.aConferir) partes.push("situação a conferir")
  if (oc.pendentes.length > 0) {
    const prefixo =
      oc.pendentes.length === 1 && oc.pendentes[0].quantidade === 1
        ? "falta "
        : "faltam "
    partes.push(
      prefixo +
        oc.pendentes.map((p) => quantidade(p.quantidade, p.unidade)).join(", ")
    )
  }
  if (oc.data) {
    if (oc.data < hoje) partes.push("atrasada desde " + dataBR(oc.data))
    else if (oc.data === hoje) partes.push("chega hoje")
    else partes.push("chega em " + dataBR(oc.data))
  } else {
    partes.push("sem previsão de chegada")
  }
  return partes.join(" · ")
}

export type AlvoAvisoOrdem =
  | {
      modo: "item"
      produto: string
      descricao: string
      filialNome: string
      ordens: OrdemEmAberto[]
    }
  | {
      modo: "lote"
      total: number
      filialNome: string
      comOrdem: {
        produto: string
        codigo: string
        descricao: string
        ordens: OrdemEmAberto[]
      }[]
      semOrdemTotal: number
    }

export function tituloAvisoOrdem(alvo: AlvoAvisoOrdem): string {
  if (alvo.modo === "item")
    return `${alvo.descricao} já tem ordem de compra em aberto`
  return alvo.comOrdem.length === 1
    ? `1 de ${alvo.total} itens já tem OC em aberto`
    : `${alvo.comOrdem.length} de ${alvo.total} itens já têm OC em aberto`
}

export function AvisoOrdemConteudo({
  alvo,
  hoje,
  nomeFornecedor,
  cabecalho = true,
  onCancelar,
  onContinuar,
  onSemOrdem,
  onAbrirOrdem,
}: {
  alvo: AlvoAvisoOrdem
  hoje: string
  nomeFornecedor: (id: string | null) => string
  cabecalho?: boolean
  onCancelar: () => void
  onContinuar: () => void
  onSemOrdem?: () => void
  onAbrirOrdem: (ordem: string) => void
}) {
  const titulo = tituloAvisoOrdem(alvo)
  return (
    <div className="grid gap-4">
      {cabecalho && (
        <div className="grid gap-1">
          <h3 className="text-base font-medium leading-snug">{titulo}</h3>
          <p className="text-sm text-muted-foreground">{alvo.filialNome}</p>
        </div>
      )}

      {alvo.modo === "item" ? (
        alvo.ordens.length === 1 ? (
          <p className="rounded-xl border border-amber-600/40 bg-amber-500/10 px-3 py-2.5 text-sm">
            {textoOrdemEmAberto(alvo.ordens[0], nomeFornecedor, hoje)}
          </p>
        ) : (
          <ul className="grid max-h-72 gap-2 overflow-y-auto">
            {alvo.ordens.map((oc) => (
              <li
                key={oc.ordem}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-600/40 bg-amber-500/10 px-3 py-2 text-sm"
              >
                <span>{textoOrdemEmAberto(oc, nomeFornecedor, hoje)}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAbrirOrdem(oc.ordem)}
                >
                  Abrir OC {oc.numero}
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <ul className="grid max-h-72 gap-2 overflow-y-auto pr-1">
          {alvo.comOrdem.map((item) => (
            <li
              key={item.produto}
              className="grid gap-1.5 rounded-xl border border-amber-600/40 bg-amber-500/10 px-3 py-2 text-sm"
            >
              <div>
                <strong>{item.descricao}</strong>{" "}
                <span className="text-xs text-muted-foreground">
                  Cód. {item.codigo}
                </span>
              </div>
              <ul className="grid gap-1.5">
                {item.ordens.map((oc) => (
                  <li
                    key={oc.ordem}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span>{textoOrdemEmAberto(oc, nomeFornecedor, hoje)}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onAbrirOrdem(oc.ordem)}
                    >
                      Abrir OC {oc.numero}
                    </Button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        {alvo.modo === "item" && alvo.ordens.length === 1 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => onAbrirOrdem(alvo.ordens[0].ordem)}
          >
            Abrir OC {alvo.ordens[0].numero}
          </Button>
        )}
        {alvo.modo === "lote" && alvo.semOrdemTotal > 0 && onSemOrdem && (
          <Button type="button" variant="outline" onClick={onSemOrdem}>
            {alvo.semOrdemTotal === 1
              ? "Marcar só 1 sem OC"
              : `Marcar só os ${alvo.semOrdemTotal} sem OC`}
          </Button>
        )}
        <Button type="button" onClick={onContinuar}>
          {alvo.modo === "item" ? "Continuar mesmo assim" : "Marcar todos"}
        </Button>
      </DialogFooter>
    </div>
  )
}

export function AvisoOrdem({
  alvo,
  hoje,
  nomeFornecedor,
  onCancelar,
  onContinuar,
  onSemOrdem,
  onAbrirOrdem,
}: {
  alvo: AlvoAvisoOrdem
  hoje: string
  nomeFornecedor: (id: string | null) => string
  onCancelar: () => void
  onContinuar: () => void
  onSemOrdem?: () => void
  onAbrirOrdem: (ordem: string) => void
}) {
  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto) onCancelar()
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tituloAvisoOrdem(alvo)}</DialogTitle>
          <DialogDescription>{alvo.filialNome}</DialogDescription>
        </DialogHeader>
        <AvisoOrdemConteudo
          alvo={alvo}
          hoje={hoje}
          nomeFornecedor={nomeFornecedor}
          cabecalho={false}
          onCancelar={onCancelar}
          onContinuar={onContinuar}
          onSemOrdem={onSemOrdem}
          onAbrirOrdem={onAbrirOrdem}
        />
      </DialogContent>
    </Dialog>
  )
}
