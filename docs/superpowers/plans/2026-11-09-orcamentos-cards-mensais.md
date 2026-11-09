# Cards Mensais de Orçamentos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir os 4 cards antigos de orçamentos (Total, Fechados, Em Aberto, Perdidos) pelos 5 cards mensais novos que a API já entrega em `GET /kpis/budgets/summary`, no Dashboard principal e na Diretoria/Gerência, com drilldown que bate 1:1 com o card.

**Architecture:** Um componente compartilhado `BudgetSummaryCards` renderiza os 5 cards e a linha de conferência a partir de um `BudgetSummary`. Regras puras (rótulos, percentual, conferência, link do drilldown, detecção de mês inteiro) ficam em `lib/budget-cards.ts`, testadas com o Node test runner. O clique no card navega para `/dashboard/orcamentos?card=...`, que passa `card` para `GET /kpis/budgets/drilldown`.

**Tech Stack:** Next.js App Router, React 19, TypeScript, shadcn/ui, lucide-react, Node test runner (Node 24, `node --test` já entende `.ts`)

---

## Decisões já tomadas com o usuário

| Tema | Decisão |
| --- | --- |
| Telas | Dashboard principal (`components/section-cards.tsx`) e Diretoria/Gerência (`components/gerencia-section-cards.tsx`, Geral e por filial) |
| Clique no card | Navega para `/dashboard/orcamentos` filtrado por `card`, com o mesmo `from`, `to`, `sellerId`, `branchId` |
| Card "Fechados Fora do Mês" | Total como número grande; Ganhos e Cancelados em números menores abaixo |
| Percentual | `% sobre Criados` só em "Em Aberto" e "Fechados Fora"; "Criados", "Fechados no Mês" e "Perdidos no Mês" mostram valor em R$ no badge |
| Conferência | Linha discreta abaixo dos cards: `Em aberto + Fechados fora = Z`, com alerta se não bater ou se houver `unclassified > 0` |
| Modo "Período" | Títulos trocam "no Mês" por "no Período" |

## Mapeamento card → API

| Card | Campo do summary | `card` no drilldown |
| --- | --- | --- |
| Orçamentos Criados no Mês | `total` | `created` |
| Orçamentos Fechados no Mês | `wonInPeriod` | `wonInPeriod` |
| Orçamentos em Aberto do Mês | `open` | `open` |
| Orçamentos Perdidos no Mês | `lostInPeriod` | `lostInPeriod` |
| Orçamentos Fechados Fora do Mês | `closedOutsidePeriod` (+ `won`/`lost`) | `closedOutsidePeriod` |

Conferência garantida pela API: `total = resolvedInPeriod + open + closedOutsidePeriod + unclassified`. Portanto `open + closedOutsidePeriod = total − resolvedInPeriod − unclassified` (criados no mês que ainda estavam abertos no último dia do mês). `wonInPeriod` e `lostInPeriod` ficam fora dessa conta porque podem incluir orçamentos abertos em meses anteriores. No mês corrente, `closedOutsidePeriod` é sempre 0.

## Mapa de arquivos

- Modify: `lib/api.ts` — tipo `BudgetSummary` novo, tipo `BudgetCard`, `card` em `KpiOpts`/`kpiParams`/`BudgetDrilldown.filters`
- Modify: `lib/empty-city-kpi.ts` + `lib/empty-city-kpi.test.mjs` — zeros dos campos novos
- Modify: `lib/aggregate-city-kpis.ts` + `lib/aggregate-city-kpis.test.mjs` — soma dos campos novos (modo colaborador)
- Modify: `lib/fetch-gerencia-kpis.test.mjs` — stub do summary no formato novo
- Create: `lib/budget-cards.ts` + `lib/budget-cards.test.mjs` — regras puras dos cards
- Create: `components/budget-summary-cards.tsx` — 5 cards + skeleton + linha de conferência
- Modify: `components/section-cards.tsx` — usar o componente novo e navegar no clique
- Modify: `components/gerencia-section-cards.tsx` — idem, Geral e por filial
- Modify: `app/dashboard/orcamentos/page.tsx` — ler `card` e `branchId` da URL, chip removível do card, abrir em modo Mês quando o período for um mês inteiro
- Modify: `components/kpi-drilldown-dialog.tsx` — remover os kinds `budgets-*` (ficam sem uso)

---

### Task 1: Tipos da API e estado vazio

**Files:**
- Modify: `lib/api.ts:277-283` (interface `BudgetSummary`), `lib/api.ts:318-377` (`KpiOpts`, `kpiParams`), `lib/api.ts:417-425` (`BudgetDrilldown`)
- Modify: `lib/empty-city-kpi.ts:9-15`
- Test: `lib/empty-city-kpi.test.mjs`

- [ ] **Step 1: Escrever o teste que falha**

Adicionar em `lib/empty-city-kpi.test.mjs`:

```js
test("emptyCityKpi zeros monthly budget card fields", () => {
  const data = emptyCityKpi("2026-07-01", "2026-07-31")
  assert.deepEqual(data.budgets.wonInPeriod, { count: 0, value: "0" })
  assert.deepEqual(data.budgets.lostInPeriod, { count: 0, value: "0" })
  assert.deepEqual(data.budgets.closedOutsidePeriod, {
    count: 0,
    value: "0",
    won: { count: 0, value: "0" },
    lost: { count: 0, value: "0" },
  })
  assert.deepEqual(data.budgets.resolvedInPeriod, { count: 0, value: "0" })
  assert.deepEqual(data.budgets.unclassified, { count: 0, value: "0" })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test lib/empty-city-kpi.test.mjs`
Expected: FAIL (`wonInPeriod` é `undefined`)

- [ ] **Step 3: Atualizar tipos em `lib/api.ts`**

Substituir a interface `BudgetSummary` por:

```ts
export interface CountValue {
  count: number
  value: string
}

export type BudgetCard =
  | "created"
  | "open"
  | "wonInPeriod"
  | "lostInPeriod"
  | "closedOutsidePeriod"
  | "resolvedInPeriod"
  | "unclassified"

export interface BudgetSummary {
  period: KpiPeriod
  total: CountValue
  open: CountValue
  /** Legado: aberto no periodo e ganho hoje. Nao usar nos cards. */
  won: CountValue
  /** Legado: aberto no periodo e cancelado hoje. Nao usar nos cards. */
  lost: CountValue
  wonInPeriod: CountValue
  lostInPeriod: CountValue
  closedOutsidePeriod: CountValue & { won: CountValue; lost: CountValue }
  resolvedInPeriod: CountValue
  unclassified: CountValue
}
```

Em `KpiOpts`, adicionar após `orderType?: string`:

```ts
  card?: BudgetCard
```

Em `kpiParams`, adicionar após a linha do `orderType`:

```ts
  if (opts.card) p.card = opts.card
```

Em `BudgetDrilldown.filters`, adicionar:

```ts
    card?: BudgetCard
```

- [ ] **Step 4: Atualizar `lib/empty-city-kpi.ts`**

Trocar o bloco `budgets` por:

```ts
    budgets: {
      period,
      total: zeroCountValue,
      open: zeroCountValue,
      won: zeroCountValue,
      lost: zeroCountValue,
      wonInPeriod: zeroCountValue,
      lostInPeriod: zeroCountValue,
      closedOutsidePeriod: {
        ...zeroCountValue,
        won: zeroCountValue,
        lost: zeroCountValue,
      },
      resolvedInPeriod: zeroCountValue,
      unclassified: zeroCountValue,
    },
```

- [ ] **Step 5: Rodar e ver passar**

Run: `node --test lib/empty-city-kpi.test.mjs`
Expected: PASS (2 testes)

- [ ] **Step 6: Commit**

```bash
git add lib/api.ts lib/empty-city-kpi.ts lib/empty-city-kpi.test.mjs
git commit -m "feat(budgets): monthly card fields in BudgetSummary"
```

---

### Task 2: Agregação no modo colaborador

**Files:**
- Modify: `lib/aggregate-city-kpis.ts:197-200`, `:238-241`, `:289-295`
- Test: `lib/aggregate-city-kpis.test.mjs`

- [ ] **Step 1: Escrever o teste que falha**

Adicionar em `lib/aggregate-city-kpis.test.mjs`:

```js
test("sums monthly budget cards across branches", () => {
  const a = emptyCityKpi("2026-07-01", "2026-07-31")
  a.budgets.total = { count: 6, value: "600" }
  a.budgets.open = { count: 1, value: "100" }
  a.budgets.wonInPeriod = { count: 3, value: "300" }
  a.budgets.lostInPeriod = { count: 1, value: "50" }
  a.budgets.closedOutsidePeriod = {
    count: 2,
    value: "200",
    won: { count: 1, value: "120" },
    lost: { count: 1, value: "80" },
  }
  a.budgets.resolvedInPeriod = { count: 2, value: "250" }
  a.budgets.unclassified = { count: 1, value: "50" }

  const b = emptyCityKpi("2026-07-01", "2026-07-31")
  b.budgets.total = { count: 2, value: "20.5" }
  b.budgets.open = { count: 1, value: "10.25" }
  b.budgets.wonInPeriod = { count: 1, value: "5" }
  b.budgets.closedOutsidePeriod = {
    count: 1,
    value: "10.25",
    won: { count: 0, value: "0" },
    lost: { count: 1, value: "10.25" },
  }

  const g = aggregateCityKpis([a, b], "2026-07-01", "2026-07-31")
  assert.deepEqual(g.budgets.wonInPeriod, { count: 4, value: "305" })
  assert.deepEqual(g.budgets.lostInPeriod, { count: 1, value: "50" })
  assert.deepEqual(g.budgets.closedOutsidePeriod, {
    count: 3,
    value: "210.25",
    won: { count: 1, value: "120" },
    lost: { count: 2, value: "90.25" },
  })
  assert.deepEqual(g.budgets.resolvedInPeriod, { count: 2, value: "250" })
  assert.deepEqual(g.budgets.unclassified, { count: 1, value: "50" })
  assert.equal(
    g.budgets.total.count,
    g.budgets.resolvedInPeriod.count +
      g.budgets.open.count +
      g.budgets.closedOutsidePeriod.count +
      g.budgets.unclassified.count,
  )
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test lib/aggregate-city-kpis.test.mjs`
Expected: FAIL (campos novos não somados)

- [ ] **Step 3: Implementar**

Em `aggregateCityKpis`, após `let budgetsLost = ...`:

```ts
  let budgetsWonInPeriod = { count: 0, value: "0" }
  let budgetsLostInPeriod = { count: 0, value: "0" }
  let budgetsClosedOutside = { count: 0, value: "0" }
  let budgetsClosedOutsideWon = { count: 0, value: "0" }
  let budgetsClosedOutsideLost = { count: 0, value: "0" }
  let budgetsResolvedInPeriod = { count: 0, value: "0" }
  let budgetsUnclassified = { count: 0, value: "0" }
```

No loop, após `budgetsLost = sumCountValue(...)`:

```ts
    budgetsWonInPeriod = sumCountValue(budgetsWonInPeriod, city.budgets.wonInPeriod)
    budgetsLostInPeriod = sumCountValue(budgetsLostInPeriod, city.budgets.lostInPeriod)
    budgetsClosedOutside = sumCountValue(budgetsClosedOutside, city.budgets.closedOutsidePeriod)
    budgetsClosedOutsideWon = sumCountValue(
      budgetsClosedOutsideWon,
      city.budgets.closedOutsidePeriod.won,
    )
    budgetsClosedOutsideLost = sumCountValue(
      budgetsClosedOutsideLost,
      city.budgets.closedOutsidePeriod.lost,
    )
    budgetsResolvedInPeriod = sumCountValue(
      budgetsResolvedInPeriod,
      city.budgets.resolvedInPeriod,
    )
    budgetsUnclassified = sumCountValue(budgetsUnclassified, city.budgets.unclassified)
```

No retorno, bloco `budgets`:

```ts
    budgets: {
      period,
      total: budgetsTotal,
      open: budgetsOpen,
      won: budgetsWon,
      lost: budgetsLost,
      wonInPeriod: budgetsWonInPeriod,
      lostInPeriod: budgetsLostInPeriod,
      closedOutsidePeriod: {
        ...budgetsClosedOutside,
        won: budgetsClosedOutsideWon,
        lost: budgetsClosedOutsideLost,
      },
      resolvedInPeriod: budgetsResolvedInPeriod,
      unclassified: budgetsUnclassified,
    },
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test lib/aggregate-city-kpis.test.mjs`
Expected: PASS (todos)

- [ ] **Step 5: Commit**

```bash
git add lib/aggregate-city-kpis.ts lib/aggregate-city-kpis.test.mjs
git commit -m "feat(budgets): aggregate monthly card fields across branches"
```

---

### Task 3: Stub do `fetch-gerencia-kpis` no formato novo

**Files:**
- Modify: `lib/fetch-gerencia-kpis.test.mjs:52-60`, `:198-207`, asserts após `:234`

- [ ] **Step 1: Atualizar o stub**

No `stubKpiJson`, o retorno de `/kpis/budgets/summary` vira:

```js
    return {
      period,
      total: zeroCountValue(),
      open: zeroCountValue(),
      won: zeroCountValue(),
      lost: zeroCountValue(),
      wonInPeriod: zeroCountValue(),
      lostInPeriod: zeroCountValue(),
      closedOutsidePeriod: {
        ...zeroCountValue(),
        won: zeroCountValue(),
        lost: zeroCountValue(),
      },
      resolvedInPeriod: zeroCountValue(),
      unclassified: zeroCountValue(),
    }
```

No teste "aggregates Geral across internal branch ids", acrescentar `body.wonInPeriod = { count: 3, value: "30" }` para `branchId=1` e `body.wonInPeriod = { count: 1, value: "10" }` para `branchId=2`, e o assert:

```js
  assert.equal(result.geral.budgets.wonInPeriod.count, 4)
```

- [ ] **Step 2: Rodar**

Run: `node --test lib/fetch-gerencia-kpis.test.mjs`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add lib/fetch-gerencia-kpis.test.mjs
git commit -m "test(gerencia): budget summary stub with monthly card fields"
```

---

### Task 4: Regras puras dos cards (`lib/budget-cards.ts`)

**Files:**
- Create: `lib/budget-cards.ts`
- Test: `lib/budget-cards.test.mjs`

- [ ] **Step 1: Escrever os testes que falham**

Criar `lib/budget-cards.test.mjs`:

```js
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
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test lib/budget-cards.test.mjs`
Expected: FAIL (módulo não existe)

- [ ] **Step 3: Implementar `lib/budget-cards.ts`**

```ts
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
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test lib/budget-cards.test.mjs`
Expected: PASS (9 testes)

- [ ] **Step 5: Commit**

```bash
git add lib/budget-cards.ts lib/budget-cards.test.mjs
git commit -m "feat(budgets): pure helpers for monthly budget cards"
```

---

### Task 5: Componente compartilhado `BudgetSummaryCards`

**Files:**
- Create: `components/budget-summary-cards.tsx`

- [ ] **Step 1: Criar o componente**

```tsx
"use client"

import {
  TrendingDownIcon,
  TrendingUpIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { BudgetCard, BudgetSummary } from "@/lib/api"
import {
  budgetCardLabel,
  budgetPct,
  budgetReconciliation,
  type PeriodWord,
} from "@/lib/budget-cards"
import { cn } from "@/lib/utils"

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  }).format(value)
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value)
}

const GRID_CLASS =
  "grid grid-cols-1 gap-4 *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-3 @7xl/main:grid-cols-5"

const TONE = {
  sky: "bg-sky-50 dark:bg-sky-950/30 border-sky-200/60 dark:border-sky-800/60",
  emerald:
    "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200/60 dark:border-emerald-800/60",
  amber:
    "bg-amber-50 dark:bg-amber-950/30 border-amber-200/60 dark:border-amber-800/60",
  rose: "bg-rose-50 dark:bg-rose-950/30 border-rose-200/60 dark:border-rose-800/60",
  violet:
    "bg-violet-50 dark:bg-violet-950/30 border-violet-200/60 dark:border-violet-800/60",
} as const

const TITLE_CLASS =
  "text-2xl font-semibold tabular-nums @[250px]/card:text-3xl"

export function BudgetSummaryCardsSkeleton() {
  return (
    <div className={GRID_CLASS}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Card key={i} className="@container/card">
          <CardHeader>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-8 w-24 mt-1" />
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-28" />
          </CardFooter>
        </Card>
      ))}
    </div>
  )
}

interface BudgetSummaryCardsProps {
  data: BudgetSummary
  periodWord: PeriodWord
  /** `to` is today or later, so closedOutsidePeriod is always 0. */
  periodOngoing: boolean
  onCardClick?: (card: BudgetCard) => void
}

export function BudgetSummaryCards({
  data,
  periodWord,
  periodOngoing,
  onCardClick,
}: BudgetSummaryCardsProps) {
  const period = periodWord.toLowerCase()
  const outside = data.closedOutsidePeriod
  const rec = budgetReconciliation(data)

  function cardProps(card: BudgetCard, tone: keyof typeof TONE) {
    return {
      className: cn(
        "@container/card",
        TONE[tone],
        onCardClick && "cursor-pointer transition-shadow hover:shadow-md",
      ),
      onClick: onCardClick ? () => onCardClick(card) : undefined,
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={GRID_CLASS}>
        <Card {...cardProps("created", "sky")}>
          <CardHeader>
            <CardDescription>{budgetCardLabel("created", periodWord)}</CardDescription>
            <CardTitle className={TITLE_CLASS}>{formatNumber(data.total.count)}</CardTitle>
            <CardAction>
              <Badge variant="outline">
                <TrendingUpIcon />
                {formatCurrency(Number(data.total.value))}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5 text-sm">
            <div className="line-clamp-1 flex gap-2 font-medium">Abertos no {period}</div>
            <div className="text-muted-foreground">Quantidade e valor bruto</div>
          </CardFooter>
        </Card>

        <Card {...cardProps("wonInPeriod", "emerald")}>
          <CardHeader>
            <CardDescription>{budgetCardLabel("wonInPeriod", periodWord)}</CardDescription>
            <CardTitle className={TITLE_CLASS}>{formatNumber(data.wonInPeriod.count)}</CardTitle>
            <CardAction>
              <Badge variant="outline">
                <TrendingUpIcon />
                {formatCurrency(Number(data.wonInPeriod.value))}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5 text-sm">
            <div className="line-clamp-1 flex gap-2 font-medium">Ganhos com fechamento no {period}</div>
            <div className="text-muted-foreground">Inclui orçamentos abertos antes</div>
          </CardFooter>
        </Card>

        <Card {...cardProps("open", "amber")}>
          <CardHeader>
            <CardDescription>{budgetCardLabel("open", periodWord)}</CardDescription>
            <CardTitle className={TITLE_CLASS}>{formatNumber(data.open.count)}</CardTitle>
            <CardAction>
              <Badge variant="outline">
                <TrendingDownIcon />
                {budgetPct(data.open.count, data.total.count)}%
              </Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5 text-sm">
            <div className="line-clamp-1 flex gap-2 font-medium">
              {formatCurrency(Number(data.open.value))}
            </div>
            <div className="text-muted-foreground">Criados no {period} e ainda pendentes</div>
          </CardFooter>
        </Card>

        <Card {...cardProps("lostInPeriod", "rose")}>
          <CardHeader>
            <CardDescription>{budgetCardLabel("lostInPeriod", periodWord)}</CardDescription>
            <CardTitle className={TITLE_CLASS}>{formatNumber(data.lostInPeriod.count)}</CardTitle>
            <CardAction>
              <Badge variant="outline">
                <TrendingDownIcon />
                {formatCurrency(Number(data.lostInPeriod.value))}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5 text-sm">
            <div className="line-clamp-1 flex gap-2 font-medium">Cancelados no {period}</div>
            <div className="text-muted-foreground">Inclui orçamentos abertos antes</div>
          </CardFooter>
        </Card>

        <Card {...cardProps("closedOutsidePeriod", "violet")}>
          <CardHeader>
            <CardDescription>{budgetCardLabel("closedOutsidePeriod", periodWord)}</CardDescription>
            <CardTitle className={TITLE_CLASS}>{formatNumber(outside.count)}</CardTitle>
            <CardAction>
              <Badge variant="outline">{budgetPct(outside.count, data.total.count)}%</Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5 text-sm">
            <div className="line-clamp-1 flex gap-2 font-medium">
              {formatCurrency(Number(outside.value))}
            </div>
            <div className="flex w-full flex-col gap-0.5 text-xs text-muted-foreground tabular-nums">
              <span>
                Ganhos:{" "}
                <strong className="text-emerald-700 dark:text-emerald-300">
                  {formatNumber(outside.won.count)}
                </strong>{" "}
                · {formatCurrency(Number(outside.won.value))}
              </span>
              <span>
                Cancelados:{" "}
                <strong className="text-rose-700 dark:text-rose-300">
                  {formatNumber(outside.lost.count)}
                </strong>{" "}
                · {formatCurrency(Number(outside.lost.value))}
              </span>
            </div>
            {periodOngoing && (
              <div className="text-xs italic text-muted-foreground">
                Fica em 0 até o {period} terminar
              </div>
            )}
          </CardFooter>
        </Card>
      </div>

      <p className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted-foreground tabular-nums">
        <span>Criados no {period} ainda abertos no fim do {period}:</span>
        <strong className="text-foreground">{formatNumber(data.open.count)}</strong>
        <span>em aberto +</span>
        <strong className="text-foreground">{formatNumber(outside.count)}</strong>
        <span>fechados fora =</span>
        <strong className="text-foreground">{formatNumber(rec.openAtPeriodEnd.count)}</strong>
        <span>({formatCurrency(Number(rec.openAtPeriodEnd.value))})</span>
      </p>

      {!rec.matches && (
        <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
          <TriangleAlertIcon className="size-3.5" />
          Conferência não bate: esperado {formatNumber(rec.expected.count)} (
          {formatCurrency(Number(rec.expected.value))}).
        </p>
      )}

      {rec.unclassified.count > 0 && (
        <button
          type="button"
          disabled={!onCardClick}
          onClick={() => onCardClick?.("unclassified")}
          className="flex w-fit items-center gap-1.5 text-xs text-amber-700 enabled:hover:underline dark:text-amber-300"
        >
          <TriangleAlertIcon className="size-3.5" />
          {formatNumber(rec.unclassified.count)}{" "}
          {rec.unclassified.count === 1 ? "orçamento" : "orçamentos"} sem classificação (
          {formatCurrency(Number(rec.unclassified.value))}) fora da conta acima
        </button>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: erros apenas nos consumidores antigos ainda não migrados (se houver); nenhum erro dentro de `components/budget-summary-cards.tsx`

- [ ] **Step 3: Commit**

```bash
git add components/budget-summary-cards.tsx
git commit -m "feat(budgets): shared BudgetSummaryCards component"
```

---

### Task 6: Dashboard principal

**Files:**
- Modify: `components/section-cards.tsx`

- [ ] **Step 1: Imports**

Adicionar:

```tsx
import { useRouter } from "next/navigation"
import {
  BudgetSummaryCards,
  BudgetSummaryCardsSkeleton,
} from "@/components/budget-summary-cards"
import type { BudgetCard } from "@/lib/api"
import {
  budgetCardHref,
  isPeriodOngoing,
  periodWordFor,
} from "@/lib/budget-cards"
```

- [ ] **Step 2: Handler e remoção dos percentuais antigos**

Dentro de `SectionCards`, após `const { session } = useAuth()`:

```tsx
  const router = useRouter()
```

Após `openDrilldown`:

```tsx
  function openBudgetCard(card: BudgetCard) {
    router.push(budgetCardHref({ card, from, to, sellerId, branchId }))
  }
```

Remover as constantes `wonPct` e `openPct` (linhas 254-261).

- [ ] **Step 3: Trocar o grid de orçamentos**

Substituir todo o `<div className="grid ...">` dentro de `id="orcamentos"` (linhas 432-544) por:

```tsx
          {loading ? (
            <BudgetSummaryCardsSkeleton />
          ) : budgets ? (
            <BudgetSummaryCards
              data={budgets}
              periodWord={periodWordFor(filterMode)}
              periodOngoing={isPeriodOngoing(to)}
              onCardClick={openBudgetCard}
            />
          ) : null}
```

- [ ] **Step 4: Typecheck e lint**

Run: `npm run typecheck`
Expected: sem erros em `components/section-cards.tsx`

Run: `npx eslint components/section-cards.tsx components/budget-summary-cards.tsx`
Expected: sem erros (sem imports órfãos)

- [ ] **Step 5: Commit**

```bash
git add components/section-cards.tsx
git commit -m "feat(dashboard): monthly budget cards with card drilldown"
```

---

### Task 7: Diretoria/Gerência

**Files:**
- Modify: `components/gerencia-section-cards.tsx`

- [ ] **Step 1: Imports**

Trocar `import type { BudgetSummary, Employee, FollowUpSummary, SalesSummary } from "@/lib/api"` por:

```tsx
import type { BudgetCard, Employee, FollowUpSummary, SalesSummary } from "@/lib/api"
```

Adicionar:

```tsx
import { useRouter } from "next/navigation"
import {
  BudgetSummaryCards,
  BudgetSummaryCardsSkeleton,
} from "@/components/budget-summary-cards"
import {
  budgetCardHref,
  isPeriodOngoing,
  periodWordFor,
  type PeriodWord,
} from "@/lib/budget-cards"
```

- [ ] **Step 2: Remover código antigo**

Remover `BudgetCardsSkeleton` (linhas 92-100), `BudgetCardsProps` e `BudgetCards` (linhas 281-388). Se `formatPct` continuar usado por `SalesCards`, manter.

- [ ] **Step 3: `CityBlock` com props novas**

```tsx
function CityBlock({
  title,
  data,
  periodWord,
  periodOngoing,
  onCardClick,
}: {
  title: string
  data: CityKpiData
  periodWord: PeriodWord
  periodOngoing: boolean
  onCardClick?: (card: BudgetCard) => void
}) {
  return (
    <GerenciaSubsection title={title} variant="cidade">
      <BudgetSummaryCards
        data={data.budgets}
        periodWord={periodWord}
        periodOngoing={periodOngoing}
        onCardClick={onCardClick}
      />
    </GerenciaSubsection>
  )
}
```

- [ ] **Step 4: Handler de clique**

Dentro de `GerenciaSectionCards`, após `const { session } = useAuth()`:

```tsx
  const router = useRouter()
```

Após `const showEmptyEmployeeState = ...`:

```tsx
  const periodWord = periodWordFor(filterMode)
  const periodOngoing = isPeriodOngoing(to)
  // erpId 0 = colaborador sem vinculo ERP: cards zerados e sem drilldown.
  const budgetSellerId =
    mode === "employee" && selectedEmployee?.erpId
      ? String(selectedEmployee.erpId)
      : undefined
  const budgetLinksEnabled = mode !== "employee" || budgetSellerId !== undefined

  function budgetCardClick(branchId?: number) {
    if (!budgetLinksEnabled) return undefined
    return (card: BudgetCard) =>
      router.push(
        budgetCardHref({
          card,
          from,
          to,
          sellerId: budgetSellerId,
          branchId: branchId !== undefined ? String(branchId) : undefined,
        }),
      )
  }
```

O comentário fica porque a regra do `erpId 0` não aparece no código local.

- [ ] **Step 5: Seção de orçamentos**

No bloco `id="orcamentos"`, trocar `<BudgetCardsSkeleton />` por `<BudgetSummaryCardsSkeleton />` (Geral e filiais) e o bloco carregado por:

```tsx
          <>
            <GerenciaSubsection title="Geral">
              <BudgetSummaryCards
                data={data.geral.budgets}
                periodWord={periodWord}
                periodOngoing={periodOngoing}
                onCardClick={budgetCardClick()}
              />
            </GerenciaSubsection>
            {data.branches.map(({ branch, data: branchData }) => (
              <CityBlock
                key={`budget-${branch.id}`}
                title={branch.name}
                data={branchData}
                periodWord={periodWord}
                periodOngoing={periodOngoing}
                onCardClick={budgetCardClick(branch.id)}
              />
            ))}
          </>
```

Comportamento resultante dos links:

| Escopo | Filtros enviados |
| --- | --- |
| Diretoria, Geral | `from`, `to`, `card` |
| Diretoria, filial | + `branchId` |
| Gerência (colaborador), Geral | + `sellerId` (erpId), sem `branchId` |
| Gerência (colaborador), filial | + `sellerId` + `branchId` |

- [ ] **Step 6: Typecheck e lint**

Run: `npm run typecheck`
Expected: sem erros

Run: `npx eslint components/gerencia-section-cards.tsx`
Expected: sem erros

- [ ] **Step 7: Commit**

```bash
git add components/gerencia-section-cards.tsx
git commit -m "feat(gerencia): monthly budget cards with card drilldown"
```

---

### Task 8: Página `/dashboard/orcamentos` com filtro `card`

**Files:**
- Modify: `app/dashboard/orcamentos/page.tsx`

- [ ] **Step 1: Imports**

Adicionar `XIcon` ao import de `lucide-react`, `type BudgetCard` ao import de `@/lib/api`, e:

```tsx
import {
  budgetCardLabel,
  isBudgetCard,
  isWholeMonthRange,
} from "@/lib/budget-cards"
```

- [ ] **Step 2: Ler `card` e `branchId` da URL e abrir em modo Mês quando couber**

Após `const queryStatus = searchParams.get("status")`:

```tsx
  const queryBranchId = searchParams.get("branchId")
  const queryCard = searchParams.get("card")
  const queryIsWholeMonth = Boolean(
    queryFrom && queryTo && isWholeMonthRange(queryFrom, queryTo),
  )
```

Trocar o estado inicial do `filterMode` por:

```tsx
  const [filterMode, setFilterMode] = React.useState<"month" | "range">(
    queryFrom && queryTo && !queryIsWholeMonth ? "range" : "month",
  )
```

Trocar `React.useState<string>("all")` do `selectedBranchId` por:

```tsx
  const [selectedBranchId, setSelectedBranchId] = React.useState<string>(
    queryBranchId ?? "all",
  )
```

Após o estado `status`:

```tsx
  const [card, setCard] = React.useState<BudgetCard | null>(
    isBudgetCard(queryCard) ? queryCard : null,
  )
```

- [ ] **Step 3: Enviar `card` no drilldown**

Na chamada `getBudgetDrilldown`, adicionar `card: card ?? undefined,` e incluir `card` nas dependências do `useEffect`:

```tsx
  }, [session, from, to, sellerId, branchId, status, card])
```

- [ ] **Step 4: Chip removível do card**

Na barra de filtros, logo antes do `<div className="relative ml-auto">` da busca:

```tsx
                {card && (
                  <Badge variant="secondary" className="h-8 gap-1 pl-3 pr-1 text-xs">
                    {budgetCardLabel(card, filterMode === "month" ? "Mês" : "Período")}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      onClick={() => setCard(null)}
                    >
                      <XIcon className="size-3" />
                      <span className="sr-only">Remover filtro do card</span>
                    </Button>
                  </Badge>
                )}
```

- [ ] **Step 5: Typecheck e lint**

Run: `npm run typecheck`
Expected: sem erros

Run: `npx eslint app/dashboard/orcamentos/page.tsx`
Expected: sem erros

- [ ] **Step 6: Commit**

```bash
git add app/dashboard/orcamentos/page.tsx
git commit -m "feat(orcamentos): filter drilldown list by summary card"
```

---

### Task 9: Limpar kinds de orçamento do diálogo de série diária

**Files:**
- Modify: `components/kpi-drilldown-dialog.tsx`

- [ ] **Step 1: Remover kinds sem uso**

- Remover `"budgets-total" | "budgets-won" | "budgets-open" | "budgets-lost"` de `DrilldownKind`
- Remover as 4 entradas `budgets-*` de `DRILLDOWN_CONFIG`
- Remover `isBudgetKind` e o ramo `if (isBudgetKind) router.push("/dashboard/orcamentos...")`, deixando `else if (isSalesKind)` como `if (isSalesKind)`
- `isClickable` passa a ser `isSalesKind || isFollowUpKind`
- Remover `getBudgetDaily` do import (a função continua exportada em `lib/api.ts`)

- [ ] **Step 2: Conferir que nada mais referencia os kinds**

Run: `rg "budgets-(total|won|open|lost)" app components lib`
Expected: nenhum resultado

- [ ] **Step 3: Typecheck e lint**

Run: `npm run typecheck` e `npx eslint components/kpi-drilldown-dialog.tsx`
Expected: sem erros

- [ ] **Step 4: Commit**

```bash
git add components/kpi-drilldown-dialog.tsx
git commit -m "refactor(drilldown): drop unused budget daily kinds"
```

---

### Task 10: Verificação final

- [ ] **Step 1: Testes**

Run: `node --test lib/*.test.mjs`
Expected: todos PASS (17 da base + os novos)

- [ ] **Step 2: Typecheck e lint completos**

Run: `npm run typecheck` e `npm run lint`
Expected: sem erros novos

- [ ] **Step 3: Conferência manual no navegador (`npm run dev`)**

Dashboard principal:
- Mês anterior fechado: 5 cards aparecem; a linha "em aberto + fechados fora = Z" mostra Z e não exibe alerta de "não bate"
- Clicar em cada card: a listagem em `/dashboard/orcamentos` abre em modo MÊS, com o chip do card, e o total de registros é igual ao número do card
- Repetir com vendedor e filial selecionados: o número continua batendo
- Mês corrente: "Fechados Fora do Mês" = 0 com o aviso "Fica em 0 até o mês terminar"
- Modo "Período": títulos dizem "no Período" / "do Período"; ao clicar, a listagem abre em RANGE

Diretoria (`/dashboard/diretoria` ou rota equivalente) e Gerência por colaborador:
- Geral e cada filial mostram os 5 cards
- Clique em card de filial leva `branchId`; no modo colaborador leva também `sellerId`
- Colaborador com `erpId` 0: cards zerados e não clicáveis

Listagem:
- Remover o chip do card volta para a lista completa do período
- Exportar CSV com card ativo exporta só os registros do card

- [ ] **Step 4: Commit final (se houver ajustes da verificação)**

```bash
git add -A
git commit -m "fix(budgets): adjustments from manual verification"
```

---

## Riscos e observações

- O drilldown não aceita `orderType`. Hoje nenhuma das telas envia `orderType` para o summary, então os números batem. Se um dia o filtro de canal for adicionado aos cards, o drilldown deixa de bater.
- No modo colaborador, o card Geral é a soma das filiais vinculadas; o link do Geral envia só `sellerId`. Como o mesmo `erpId` é usado em todas as filiais (`sellerIdForBranch`), a listagem deve bater com a soma, mas falhas parciais de uma filial (que fica zerada e entra em `failedBranchIds`) podem gerar diferença naquele momento.
- O grid passa de 4 para 5 colunas em telas largas (`@7xl/main`); em larguras médias fica 3 + 2.
- Os campos legados `won` e `lost` continuam no tipo, mas deixam de ser exibidos.
