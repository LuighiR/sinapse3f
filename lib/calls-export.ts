import type { CallsDrilldownRow } from "./api"
import { toCsvLine } from "./csv.ts"

const CSV_HEADERS = [
  "Data/Hora",
  "Direção",
  "Status",
  "Outcome",
  "Origem",
  "Destino",
  "Ramal",
  "Atendente",
  "Duração(s)",
  "Filial",
]

function formatDatetime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  })
}

export function buildCallsExportCsv(rows: CallsDrilldownRow[]) {
  const lines = [
    toCsvLine(CSV_HEADERS),
    ...rows.map((row) =>
      toCsvLine([
        formatDatetime(row.startedAt),
        row.direction,
        row.status,
        row.outcome,
        row.callerNumber ?? "",
        row.destinationNumber ?? "",
        row.agentExtensionNumber ?? "",
        row.employeeName ?? "",
        row.durationSeconds,
        row.branchName ?? "",
      ]),
    ),
  ]

  return `\uFEFF${lines.join("\r\n")}`
}

export function buildCallsExportFilename(from: string, to: string) {
  return `ligacoes-${from}-a-${to}.csv`
}
