import {
  getCallsDrilldown,
  type CallsDrilldownRow,
  type KpiOpts,
} from "./api.ts"

const PAGE_SIZE = 100
const MAX_EXPORT_PAGES = 500
const MAX_EXPORT_ROWS = MAX_EXPORT_PAGES * PAGE_SIZE

export class ExportLimitError extends Error {
  constructor() {
    super(
      "A exportação é limitada a 50.000 ligações. Reduza o período ou aplique filtros."
    )
    this.name = "ExportLimitError"
  }
}

export async function fetchAllCallsDrilldown(
  opts: Omit<KpiOpts, "page" | "pageSize">,
  fetchPage = getCallsDrilldown
): Promise<CallsDrilldownRow[]> {
  const rows: CallsDrilldownRow[] = []
  let page = 1
  let totalPages = 1
  do {
    const res = await fetchPage({
      ...opts,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })
    totalPages = res.pagination.totalPages
    if (
      totalPages > MAX_EXPORT_PAGES ||
      res.pagination.total > MAX_EXPORT_ROWS ||
      rows.length + res.rows.length > MAX_EXPORT_ROWS
    ) {
      throw new ExportLimitError()
    }
    rows.push(...res.rows)
    page += 1
  } while (page <= totalPages)
  return rows
}
