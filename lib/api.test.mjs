import test from "node:test"
import assert from "node:assert/strict"

test("refresh usa o cookie na mesma origem sem enviar tokens no corpo", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({}) }))
  const { refreshTokens } = await import("./api.ts")
  await refreshTokens()
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url, "/auth/refresh")
  assert.equal(options.credentials, "include")
  assert.equal(options.method, "POST")
  assert.equal(options.body, undefined)
})

test("logout usa o cookie e aceita uma resposta sem corpo", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }))
  const { logoutRequest } = await import("./api.ts")
  await logoutRequest()
  assert.equal(fetch.mock.calls[0].arguments[0], "/auth/logout")
  assert.equal(fetch.mock.calls[0].arguments[1].credentials, "include")
})
test("updateTenantUser codifica o identificador em um segmento de rota", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({}) }))
  const { updateTenantUser } = await import("./api.ts")
  await updateTenantUser({ token: "token", tenantId: "tenant", userId: "../x?y", name: "Ana" })
  assert.match(fetch.mock.calls[0].arguments[0], /\/tenant-users\/\.\.%2Fx%3Fy$/)
})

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
