import type { BudgetCard, BudgetSummary, CountValue } from "./api.ts"

export type PeriodWord = "Mês" | "Período"

const BUDGET_CARDS: readonly BudgetCard[] = [
  "created",
  "open",
  "wonInPeriod",
  "lostInPeriod",
  "closedOutsidePeriod",
  "resolvedInPeriod",
  "unclassified",
]

const LABELS: Record<BudgetCard, (p: PeriodWord) => string> = {
  created: (p) => `Orçamentos Criados no ${p}`,
  wonInPeriod: (p) => `Orçamentos Fechados no ${p}`,
  open: (p) => `Orçamentos em Aberto do ${p}`,
  lostInPeriod: (p) => `Orçamentos Perdidos no ${p}`,
  closedOutsidePeriod: (p) => `Orçamentos Fechados Fora do ${p}`,
  resolvedInPeriod: (p) => `Orçamentos Resolvidos no ${p}`,
  unclassified: () => "Orçamentos sem Classificação",
}

export function periodWordFor(filterMode: "month" | "range"): PeriodWord {
  return filterMode === "month" ? "Mês" : "Período"
}

export function budgetCardLabel(card: BudgetCard, periodWord: PeriodWord) {
  return LABELS[card](periodWord)
}

export function isBudgetCard(value: string | null): value is BudgetCard {
  return value !== null && (BUDGET_CARDS as readonly string[]).includes(value)
}

export function budgetPct(part: number, total: number): string {
  if (total === 0) return "0"
  return ((part / total) * 100).toFixed(1)
}

/** API values are decimal strings with 4 places; compare in integer units. */
function toUnits(value: string): number {
  const n = Number.parseFloat(value || "0")
  return Number.isFinite(n) ? Math.round(n * 10_000) : 0
}

function fromUnits(units: number): string {
  return (units / 10_000).toFixed(4)
}

export interface BudgetReconciliation {
  openAtPeriodEnd: CountValue
  expected: CountValue
  matches: boolean
  unclassified: CountValue
}

export function budgetReconciliation(summary: BudgetSummary): BudgetReconciliation {
  const openAtEndUnits =
    toUnits(summary.open.value) + toUnits(summary.closedOutsidePeriod.value)
  const expectedUnits =
    toUnits(summary.total.value) -
    toUnits(summary.resolvedInPeriod.value) -
    toUnits(summary.unclassified.value)
  const openAtPeriodEnd = {
    count: summary.open.count + summary.closedOutsidePeriod.count,
    value: fromUnits(openAtEndUnits),
  }
  const expected = {
    count:
      summary.total.count -
      summary.resolvedInPeriod.count -
      summary.unclassified.count,
    value: fromUnits(expectedUnits),
  }
  return {
    openAtPeriodEnd,
    expected,
    matches:
      openAtPeriodEnd.count === expected.count && openAtEndUnits === expectedUnits,
    unclassified: summary.unclassified,
  }
}

export function budgetCardHref(opts: {
  card: BudgetCard
  from: string
  to: string
  sellerId?: string
  branchId?: string
}): string {
  const params = new URLSearchParams({ from: opts.from, to: opts.to, card: opts.card })
  if (opts.sellerId) params.set("sellerId", opts.sellerId)
  if (opts.branchId) params.set("branchId", opts.branchId)
  return `/dashboard/orcamentos?${params}`
}

function localYMD(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** True when `to` is today or later: nothing can have closed after the period yet. */
export function isPeriodOngoing(to: string, today: Date = new Date()): boolean {
  return to >= localYMD(today)
}

/** Full calendar month, or current month clamped to today (as the month filter builds it). */
export function isWholeMonthRange(
  from: string,
  to: string,
  today: Date = new Date(),
): boolean {
  const [fy, fm, fd] = from.split("-").map(Number)
  const [ty, tm, td] = to.split("-").map(Number)
  if (fd !== 1 || fy !== ty || fm !== tm) return false
  const lastDay = new Date(Date.UTC(fy, fm, 0)).getUTCDate()
  return td === lastDay || to === localYMD(today)
}
