import test from "node:test"
import assert from "node:assert/strict"
import {
  canManageTenantUsers,
  canManageEmployees,
  canAccessConfiguracoes,
  canRefreshKpis,
  isKpiRefreshRangeAllowed,
} from "./tenant-permissions.ts"

test("somente OWNER, ADMIN e MANAGER podem recalcular KPIs", () => {
  for (const role of ["OWNER", "admin", "MANAGER"]) assert.equal(canRefreshKpis(role), true)
  for (const role of ["VIEWER", undefined]) assert.equal(canRefreshKpis(role), false)
})

test("valida o mesmo limite de 93 dias da API", () => {
  assert.equal(isKpiRefreshRangeAllowed("2026-01-01", "2026-04-04"), true)
  assert.equal(isKpiRefreshRangeAllowed("2026-01-01", "2026-04-05"), false)
  assert.equal(isKpiRefreshRangeAllowed("2026-04-05", "2026-01-01"), false)
  assert.equal(isKpiRefreshRangeAllowed("inválido", "2026-01-01"), false)
})

test("canManageTenantUsers only OWNER and ADMIN", () => {
  assert.equal(canManageTenantUsers("OWNER"), true)
  assert.equal(canManageTenantUsers("ADMIN"), true)
  assert.equal(canManageTenantUsers("MANAGER"), false)
  assert.equal(canManageTenantUsers("VIEWER"), false)
  assert.equal(canManageTenantUsers(null), false)
})

test("canManageEmployees OWNER ADMIN MANAGER", () => {
  assert.equal(canManageEmployees("OWNER"), true)
  assert.equal(canManageEmployees("ADMIN"), true)
  assert.equal(canManageEmployees("MANAGER"), true)
  assert.equal(canManageEmployees("VIEWER"), false)
  assert.equal(canManageEmployees(undefined), false)
})

test("canAccessConfiguracoes is OR of the two", () => {
  assert.equal(canAccessConfiguracoes("MANAGER"), true)
  assert.equal(canAccessConfiguracoes("ADMIN"), true)
  assert.equal(canAccessConfiguracoes("VIEWER"), false)
})
