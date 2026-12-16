// Leitura comercial do painel: grupo, físico, preços e fornecedores conhecidos.
// Os campos novos do contrato são lidos de forma defensiva para o módulo funcionar
// antes e depois da atualização de modelo.ts, sem nunca supor zero para ausência.
import type { Analise } from "./analise"
import {
  precoPrincipal as principal,
  type Painel,
  type Posicao,
  type Produto,
} from "./modelo"

export type Preco = {
  produto: string
  filial: string | null
  condicao: string
  valor: number
  principal: boolean
}

export type Oferta = {
  produto: string
  fornecedor: string
  prazoDias: number | null
}

export type PainelComercial = Painel & {
  precos?: Preco[]
  ofertas?: Oferta[]
  podePlanejar?: boolean
  podeAprovar?: boolean
}

export type Situacao =
  | "falta"
  | "atraso"
  | "comprado"
  | "normal"
  | "encomenda"
  | "pendencia"

export const rotulos: Record<Situacao, string> = {
  falta: "Sem compra",
  atraso: "Em atraso",
  comprado: "Comprado",
  normal: "Normal",
  encomenda: "Sob encomenda",
  pendencia: "Conferir dados",
}

// Mesma precedência da Reposição: o pior estado aparece primeiro.
export const prioridade: Situacao[] = [
  "falta",
  "atraso",
  "comprado",
  "pendencia",
  "normal",
  "encomenda",
]

export const riscos: Record<Analise["risco"], string> = {
  zerado: "Zerado",
  urgente: "Até 1 dia",
  mes: "Menos de 30 dias",
  estavel: "30 dias ou mais",
  sem_giro: "Sem giro",
  sem_historico: "Sem histórico",
  sem_saldo: "Sem saldo",
  encomenda: "Sob encomenda",
}

export const situacoesCompra: Record<Posicao["compra"], string> = {
  comprado: "Comprado",
  sem_compra: "Sem compra",
  indeterminado: "Conferir dados",
}

/** Converte NUMERIC em texto para número; vazio, nulo ou inválido viram null. */
export function numero(valor: string | number | null | undefined) {
  if (valor === null || valor === undefined || valor === "") return null
  const convertido = typeof valor === "number" ? valor : Number(valor)
  return Number.isFinite(convertido) ? convertido : null
}

export function grupoDe(produto: Produto | undefined) {
  const grupo = (produto as (Produto & { grupo?: string | null }) | undefined)
    ?.grupo
  return typeof grupo === "string" && grupo.trim() ? grupo : null
}

export function fisicoDe(posicao: Posicao) {
  return numero((posicao as Posicao & { fisico?: string | null }).fisico)
}

function valido(preco: Preco) {
  return (
    typeof preco?.produto === "string" &&
    typeof preco.condicao === "string" &&
    typeof preco.valor === "number" &&
    Number.isFinite(preco.valor) &&
    preco.valor >= 0
  )
}

export function precosDe(dados: Painel): Preco[] {
  const lista = (dados as PainelComercial).precos
  return Array.isArray(lista) ? lista.filter(valido) : []
}

export function ofertasDe(dados: Painel): Oferta[] {
  const lista = (dados as PainelComercial).ofertas
  return Array.isArray(lista)
    ? lista.filter(
        (o) =>
          typeof o?.produto === "string" && typeof o.fornecedor === "string"
      )
    : []
}

export type PrecoEscolhido = {
  valor: number
  condicao: string
  origem: "filial" | "geral"
  filial: string | null
}

/**
 * Mesma regra de modelo.precoPrincipal (e do snapshot da API): só principal
 * positivo e finito; o da filial prevalece sobre o geral (filial null); sem
 * filial escolhida, só o geral. Ausente ou ambíguo: null, nunca zero.
 */
export function precoPrincipal(
  dados: Painel,
  produto: string,
  filial?: string | null
): PrecoEscolhido | null {
  const escolhido = principal(precosDe(dados), produto, filial)
  if (!escolhido) return null
  return {
    valor: escolhido.valor,
    condicao: escolhido.condicao,
    origem: escolhido.filial === null ? "geral" : "filial",
    filial: escolhido.filial,
  }
}

const reais = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
})
export function moeda(valor: number) {
  return reais.format(valor)
}
