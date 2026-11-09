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
