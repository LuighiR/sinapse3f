"use client"

import { TriangleAlertIcon } from "lucide-react"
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
import type { ReturnSummary } from "@/lib/api"
import { cn } from "@/lib/utils"

function formatCurrency(value: string) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  }).format(Number(value))
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value)
}

function formatShare(part: number, total: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(total === 0 ? 0 : part / total)
}

const GRID_CLASS =
  "grid grid-cols-1 gap-4 *:data-[slot=card]:shadow-xs @3xl/main:grid-cols-3"

export function ReturnsSummaryCardsSkeleton() {
  return (
    <div className={GRID_CLASS}>
      {Array.from({ length: 3 }).map((_, i) => (
        <Card key={i} className="@container/card">
          <CardHeader>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-1 h-8 w-24" />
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

function ReturnCard({
  title,
  card,
  detail,
  hint,
  className,
}: {
  title: string
  card: ReturnSummary["overall"]
  detail: string
  hint: string
  className: string
}) {
  return (
    <Card className={cn("@container/card", className)}>
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
          {formatNumber(card.count)}
        </CardTitle>
        <CardAction>
          <Badge variant="outline" className="tabular-nums">
            {formatCurrency(card.value)}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardFooter className="flex-col items-start gap-1.5 text-sm">
        <div className="font-medium">{detail}</div>
        <div className="text-muted-foreground">{hint}</div>
      </CardFooter>
    </Card>
  )
}

/** `data` null means the request failed; an empty period arrives as zeros. */
export function ReturnsSummaryCards({ data }: { data: ReturnSummary | null }) {
  if (!data) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <TriangleAlertIcon className="size-4" />
        Não foi possível carregar as devoluções.
      </p>
    )
  }

  const { overall, partial, full, unclassified, canceled } = data

  function shareOfOverall(card: ReturnSummary["overall"]) {
    const count = formatShare(card.count, overall.count)
    const value = formatShare(Number(card.value), Number(overall.value))
    return `${count} da quantidade · ${value} do valor`
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={GRID_CLASS}>
        <ReturnCard
          title="Devoluções Geral"
          card={overall}
          detail="Quantidade e valor devolvido"
          hint="Pela data da devolução, sem canceladas"
          className="border-sky-200/60 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/30"
        />
        <ReturnCard
          title="Devoluções Parciais"
          card={partial}
          detail={shareOfOverall(partial)}
          hint="Só parte da venda foi devolvida"
          className="border-amber-200/60 bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/30"
        />
        <ReturnCard
          title="Devoluções Totais"
          card={full}
          detail={shareOfOverall(full)}
          hint="A venda inteira foi devolvida"
          className="border-rose-200/60 bg-rose-50 dark:border-rose-800/60 dark:bg-rose-950/30"
        />
      </div>

      {unclassified.count > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-amber-700 tabular-nums dark:text-amber-300">
          <TriangleAlertIcon className="size-3.5 shrink-0" />
          {formatNumber(unclassified.count)} sem venda de origem (
          {formatCurrency(unclassified.value)}): só no geral, nem parcial nem total.
        </p>
      )}

      {canceled.count > 0 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Fora do geral: {formatNumber(canceled.count)}{" "}
          {canceled.count === 1 ? "devolução cancelada" : "devoluções canceladas"} (
          {formatCurrency(canceled.value)}).
        </p>
      )}
    </div>
  )
}
