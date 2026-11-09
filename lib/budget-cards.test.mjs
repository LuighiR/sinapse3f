import test from "node:test"
import assert from "node:assert/strict"
import {
  budgetCardHref,
  budgetCardLabel,
  budgetPct,
  budgetReconciliation,
  isBudgetCard,
  isPeriodOngoing,
  isWholeMonthRange,
  periodWordFor,
} from "./budget-cards.ts"

const summary = {
  period: { from: "2026-01-01", to: "2026-01-31", key: "2026-01-01_2026-01-31" },
  total: { count: 6, value: "2900.0000" },
  open: { count: 1, value: "600.0000" },
  won: { count: 2, value: "400.0000" },
  lost: { count: 2, value: "1100.0000" },
  wonInPeriod: { count: 2, value: "300.0000" },
  lostInPeriod: { count: 2, value: "1200.0000" },
  closedOutsidePeriod: {
    count: 2,
    value: "700.0000",
    won: { count: 1, value: "300.0000" },
    lost: { count: 1, value: "400.0000" },
  },
  resolvedInPeriod: { count: 2, value: "800.0000" },
  unclassified: { count: 1, value: "800.0000" },
}

test("periodWordFor maps filter mode", () => {
  assert.equal(periodWordFor("month"), "Mês")
  assert.equal(periodWordFor("range"), "Período")
})

test("budgetCardLabel adapts to period word", () => {
  assert.equal(budgetCardLabel("created", "Mês"), "Orçamentos Criados no Mês")
  assert.equal(budgetCardLabel("open", "Mês"), "Orçamentos em Aberto do Mês")
  assert.equal(
    budgetCardLabel("closedOutsidePeriod", "Período"),
    "Orçamentos Fechados Fora do Período",
  )
})

test("isBudgetCard validates query values", () => {
  assert.equal(isBudgetCard("wonInPeriod"), true)
  assert.equal(isBudgetCard("won"), false)
  assert.equal(isBudgetCard(null), false)
})

test("budgetPct uses one decimal and guards zero", () => {
  assert.equal(budgetPct(1, 6), "16.7")
  assert.equal(budgetPct(3, 0), "0")
})

test("budgetReconciliation sums open + closedOutside and checks API identity", () => {
  const rec = budgetReconciliation(summary)
  assert.deepEqual(rec.openAtPeriodEnd, { count: 3, value: "1300.0000" })
  assert.deepEqual(rec.expected, { count: 3, value: "1300.0000" })
  assert.equal(rec.matches, true)
  assert.deepEqual(rec.unclassified, { count: 1, value: "800.0000" })
})

test("budgetReconciliation flags mismatch", () => {
  const rec = budgetReconciliation({ ...summary, open: { count: 2, value: "600.0000" } })
  assert.equal(rec.matches, false)
})

test("budgetCardHref builds drilldown url with optional filters", () => {
  assert.equal(
    budgetCardHref({ card: "open", from: "2026-01-01", to: "2026-01-31" }),
    "/dashboard/orcamentos?from=2026-01-01&to=2026-01-31&card=open",
  )
  assert.equal(
    budgetCardHref({
      card: "closedOutsidePeriod",
      from: "2026-01-01",
      to: "2026-01-31",
      sellerId: "35747",
      branchId: "5",
    }),
    "/dashboard/orcamentos?from=2026-01-01&to=2026-01-31&card=closedOutsidePeriod&sellerId=35747&branchId=5",
  )
})

test("isPeriodOngoing compares with local today", () => {
  const today = new Date(2026, 10, 9, 15, 0)
  assert.equal(isPeriodOngoing("2026-11-09", today), true)
  assert.equal(isPeriodOngoing("2026-10-31", today), false)
})

test("isWholeMonthRange detects full or month-to-date ranges", () => {
  const today = new Date(2026, 10, 9, 15, 0)
  assert.equal(isWholeMonthRange("2026-02-01", "2026-02-28", today), true)
  assert.equal(isWholeMonthRange("2026-11-01", "2026-11-09", today), true)
  assert.equal(isWholeMonthRange("2026-02-01", "2026-02-27", today), false)
  assert.equal(isWholeMonthRange("2026-02-02", "2026-02-28", today), false)
  assert.equal(isWholeMonthRange("2026-01-01", "2026-02-28", today), false)
})
