export type Analise = {
  consumo30: number | null
  mediaDia: number | null
  cobertura: number | null
  dias: number | null
  dataRuptura: string | null
  risco:
    | "zerado"
    | "urgente"
    | "mes"
    | "estavel"
    | "sem_giro"
    | "sem_historico"
    | "sem_saldo"
    | "encomenda"
  aCaminho: number | null
  sugestao: number | null
  excesso: number | null
  semMaximo: boolean
  incompleta: boolean
  chegaTarde: boolean
  evitada: boolean
  media7: number | null
  mediaBase: number | null
  variacao: number | null
  acelerado: boolean
  diasSemana: number | null
  giroLento: boolean
  novaFalta: boolean | null
  prazoMedio: number | null
  pedirAte: string | null
  historico: { data: string; saldo: number | null; venda: number | null }[]
  projecao: {
    data: string
    saldo: number | null
    rapido: number | null
    entrada: number
  }[]
}
