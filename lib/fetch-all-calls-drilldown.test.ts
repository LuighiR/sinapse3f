import assert from "node:assert/strict"
import { test } from "node:test"
import type { CallsDrilldown } from "./api.ts"
import {
  ExportLimitError,
  fetchAllCallsDrilldown,
} from "./fetch-all-calls-drilldown.ts"

const opts = {
  token: "token",
  tenantId: "tenant",
  from: "2026-01-01",
  to: "2026-01-02",
}

function page(total: number, totalPages: number): CallsDrilldown {
  return {
    period: { from: opts.from, to: opts.to, key: "" },
    filters: {},
    rows: [],
    pagination: { page: 1, pageSize: 100, total, totalPages },
  }
}

test("interrompe a exportação na primeira página quando excede o limite", async () => {
  let requests = 0
  await assert.rejects(
    fetchAllCallsDrilldown(opts, async () => {
      requests += 1
      return page(1_000_000, 10_000)
    }),
    ExportLimitError
  )
  assert.equal(requests, 1)
})

test("verifica novamente se o número de páginas mudar", async () => {
  const pages: string[] = []
  await assert.rejects(
    fetchAllCallsDrilldown(opts, async (request) => {
      pages.push(request.page!)
      return request.page === "1" ? page(200, 2) : page(50_001, 501)
    }),
    ExportLimitError
  )
  assert.deepEqual(pages, ["1", "2"])
})
