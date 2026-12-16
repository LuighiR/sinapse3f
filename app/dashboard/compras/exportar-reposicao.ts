import type { Painel, Posicao } from "./modelo"

const TIPO_XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

/**
 * Gera e baixa um .xlsx real com cada posição recebida uma vez.
 * O gravador da planilha (OOXML e ZIP próprios, sem biblioteca externa) só é
 * carregado aqui, no clique, fora do pacote inicial da página. Nada sai do navegador.
 */
export async function exportarReposicao(
  dados: Painel,
  posicoes: Posicao[]
): Promise<void> {
  if (!posicoes.length) throw new Error("Nenhuma posição para exportar.")
  const { gerarXlsx, nomeArquivo } =
    await import("./exportar-reposicao-planilha")
  const conteudo = await gerarXlsx(dados, posicoes)
  const arquivo = new Blob([conteudo as BlobPart], { type: TIPO_XLSX })
  const url = URL.createObjectURL(arquivo)
  const link = document.createElement("a")
  link.href = url
  link.download = nomeArquivo(dados)
  link.rel = "noopener"
  link.style.display = "none"
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Alguns navegadores leem o blob depois do clique; libera em seguida.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
