import test from "node:test"
import assert from "node:assert/strict"

test("getCallsAgentsRanking sends registeredEmployeesOnly true by default", async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    return {
      ok: true,
      json: async () => ({ period: {}, rows: [] }),
    }
  }

  const { getCallsAgentsRanking } = await import("./api.ts")

  await getCallsAgentsRanking({
    token: "token",
    tenantId: "tenant",
    from: "2026-04-01",
    to: "2026-04-28",
  })

  assert.equal(calls.length, 1)
  assert.match(calls[0].url, /\/kpis\/calls\/agents\/ranking\?/)
  assert.match(calls[0].url, /registeredEmployeesOnly=true/)
})

test("getCallsAgentsRanking can request ranking without registered employee filter", async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    return {
      ok: true,
      json: async () => ({ period: {}, rows: [] }),
    }
  }

  const { getCallsAgentsRanking } = await import("./api.ts")

  await getCallsAgentsRanking({
    token: "token",
    tenantId: "tenant",
    from: "2026-04-01",
    to: "2026-04-28",
    registeredEmployeesOnly: false,
  })

  assert.equal(calls.length, 1)
  assert.match(calls[0].url, /\/kpis\/calls\/agents\/ranking\?/)
  assert.match(calls[0].url, /registeredEmployeesOnly=false/)
})

test("returns summary filters by branch and seller; refresh sends only the period", async () => {
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: new URL(String(url)), init })
    return { ok: true, status: 200, json: async () => ({}) }
  }

  const { getReturnSummary, refreshReturns } = await import("./api.ts")
  const opts = {
    token: "tok",
    tenantId: "ten",
    from: "2026-12-01",
    to: "2026-12-31",
    branchId: "2",
    sellerId: "7",
  }
  await getReturnSummary(opts)
  await refreshReturns(opts)

  assert.equal(calls[0].url.pathname, "/kpis/returns/summary")
  assert.deepEqual(Object.fromEntries(calls[0].url.searchParams), {
    from: "2026-12-01",
    to: "2026-12-31",
    sellerId: "7",
    branchId: "2",
  })
  assert.equal(calls[1].url.pathname, "/kpis/returns/refresh")
  assert.equal(calls[1].init.method, "POST")
  assert.deepEqual(Object.fromEntries(calls[1].url.searchParams), {
    from: "2026-12-01",
    to: "2026-12-31",
  })
})
