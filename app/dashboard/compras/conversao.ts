// Contrato compartilhado entre Propostas e Ordens para converter uma proposta
// aprovada em ordens de compra simuladas na demonstração.
export type PropostaConversao = {
  id: string
  revisao: number
  filial: string
  fornecedor: string | null
  previsao: string | null
  itens: {
    produto: string
    quantidade: number
    fornecedor?: string | null
    precoCompra?: number | null
  }[]
}
