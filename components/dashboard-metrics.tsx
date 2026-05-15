"use client"

import { useState, useEffect, useRef } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Hotel, CalendarCheck, DollarSign, Wallet, Users, BedDouble,
  TrendingUp, Clock, ChevronLeft, ChevronRight, X, Sun, Moon,
  LogOut, User, MoreVertical, BarChart3, Pencil, Check, GripVertical,
  Hourglass, Loader2, Settings, CalendarDays,
} from "lucide-react"
import {
  getReservas, getPagamentos, getDayUses, getQuartos, getHospedes, signOut,
  type Reserva, type Pagamento, type DayUse, type Quarto, type Hospede,
} from "@/lib/supabase"
import { formatCurrencyBRL } from "@/lib/utils"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { useToast } from "@/hooks/use-toast"
import { useUserRole } from "@/lib/user-role-context"
import { useRealtimeRefresh } from "@/hooks/use-realtime"
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area,
} from "recharts"
import {
  startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  startOfYear, endOfYear, addDays, addWeeks, addMonths, addYears,
  subDays, subWeeks, subMonths, subYears, format, eachDayOfInterval,
  eachWeekOfInterval, eachMonthOfInterval, isSameDay, isSameMonth,
} from "date-fns"
import { ptBR } from "date-fns/locale"

type MetricKey =
  | "totalClientes" | "totalReservas" | "reservasAtivas" | "checkInHoje" | "checkOutHoje"
  | "faturamentoTotal" | "faturamentoPix" | "pendentePix" | "dayUseTotal"
  | "ocupacao" | "quartosDisponiveis"

type PeriodType = "diario" | "semanal" | "mensal" | "anual"

const CURRENCY_METRICS: MetricKey[] = ["faturamentoTotal", "faturamentoPix", "pendentePix", "dayUseTotal"]
const PERCENT_METRICS: MetricKey[] = ["ocupacao"]
// Snapshot metrics: current-state values with no meaningful time-series
const SNAPSHOT_METRICS: MetricKey[] = ["ocupacao", "quartosDisponiveis", "totalClientes"]

function isCurrencyMetric(metric: MetricKey): boolean {
  return CURRENCY_METRICS.includes(metric)
}

function isSnapshotMetric(metric: MetricKey): boolean {
  return SNAPSHOT_METRICS.includes(metric)
}

function formatCurrencyCompact(v: number): string {
  if (!Number.isFinite(v)) return "R$ 0"
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
  if (v >= 10_000) return `R$ ${(v / 1000).toFixed(1).replace(/\.0$/, "")}k`
  return formatCurrencyBRL(v)
}

function navigateDate(date: Date, period: PeriodType, dir: number): Date {
  switch (period) {
    case "diario": return dir > 0 ? addDays(date, 1) : subDays(date, 1)
    case "semanal": return dir > 0 ? addWeeks(date, 1) : subWeeks(date, 1)
    case "mensal": return dir > 0 ? addMonths(date, 1) : subMonths(date, 1)
    case "anual": return dir > 0 ? addYears(date, 1) : subYears(date, 1)
  }
}

function getPeriodLabel(date: Date, period: PeriodType): string {
  switch (period) {
    case "diario": return format(date, "EEEE, dd MMMM yyyy", { locale: ptBR })
    case "semanal": {
      const ws = startOfWeek(date, { weekStartsOn: 1 })
      const we = endOfWeek(date, { weekStartsOn: 1 })
      return `${format(ws, "dd/MM")} - ${format(we, "dd/MM/yyyy")}`
    }
    case "mensal": return format(date, "MMMM yyyy", { locale: ptBR })
    case "anual": return format(date, "yyyy")
  }
}

const CARD_ORDER_KEY = "resort:cardOrder:v1"

function loadSavedOrder(): MetricKey[] | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(CARD_ORDER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((k): k is MetricKey => typeof k === "string") : null
  } catch { return null }
}

function saveOrder(order: MetricKey[]) {
  if (typeof window === "undefined") return
  try { window.localStorage.setItem(CARD_ORDER_KEY, JSON.stringify(order)) } catch {}
}

function reconcileOrder(saved: MetricKey[] | null, canonical: MetricKey[]): MetricKey[] {
  const allowed = new Set(canonical)
  const seen = new Set<MetricKey>()
  const out: MetricKey[] = []
  for (const k of saved ?? []) {
    if (allowed.has(k) && !seen.has(k)) { out.push(k); seen.add(k) }
  }
  for (const k of canonical) {
    if (!seen.has(k)) { out.push(k); seen.add(k) }
  }
  return out
}

// ─── Metric Cards Rail ────────────────────────────────────────────────────────

function MetricCardsRail({
  cardKeys,
  metricConfig,
  textColorMap,
  activeChart,
  setActiveChart,
  metricValues,
  formatCardValue,
  loading,
}: {
  cardKeys: MetricKey[]
  metricConfig: Record<MetricKey, { title: string; color: string; icon: any; subtitle: string }>
  textColorMap: Record<MetricKey, string>
  activeChart: MetricKey | null
  setActiveChart: (k: MetricKey | null) => void
  metricValues: Record<MetricKey, number>
  formatCardValue: (key: MetricKey, v: number) => string
  loading: boolean
}) {
  const railRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const [editing, setEditing] = useState(false)
  const [order, setOrder] = useState<MetricKey[]>(() => reconcileOrder(loadSavedOrder(), cardKeys))
  const [dragKey, setDragKey] = useState<MetricKey | null>(null)
  const [overKey, setOverKey] = useState<MetricKey | null>(null)
  // Customize button: only visible on hover; auto-dismisses 2.5s after the
  // pointer last moved over the rail. Stays pinned while editing is active so
  // the user can click "Concluir" without chasing the button.
  const [showCustomize, setShowCustomize] = useState(false)
  const customizeTimerRef = useRef<number | null>(null)
  const pingCustomize = () => {
    setShowCustomize(true)
    if (customizeTimerRef.current != null) window.clearTimeout(customizeTimerRef.current)
    customizeTimerRef.current = window.setTimeout(() => setShowCustomize(false), 3000)
  }
  const cancelCustomize = () => {
    if (customizeTimerRef.current != null) window.clearTimeout(customizeTimerRef.current)
    setShowCustomize(false)
  }
  useEffect(() => () => {
    if (customizeTimerRef.current != null) window.clearTimeout(customizeTimerRef.current)
  }, [])

  // Reconcile when canonical list changes.
  useEffect(() => {
    setOrder((prev) => reconcileOrder(prev, cardKeys))
  }, [cardKeys])

  const recompute = () => {
    const el = railRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 4)
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }

  useEffect(() => {
    recompute()
    const el = railRef.current
    if (!el) return
    const ro = new ResizeObserver(recompute)
    ro.observe(el)
    const onScroll = () => { recompute(); pingCustomize() }
    el.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", recompute)
    return () => {
      ro.disconnect()
      el.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", recompute)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const scrollBy = (dir: -1 | 1) => {
    const el = railRef.current
    if (!el) return
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.7), behavior: "smooth" })
  }

  const handleDragStart = (key: MetricKey) => (e: React.DragEvent) => {
    if (!editing) return
    setDragKey(key)
    e.dataTransfer.effectAllowed = "move"
    e.dataTransfer.setData("text/plain", key)
  }

  const handleDragOver = (key: MetricKey) => (e: React.DragEvent) => {
    if (!editing || !dragKey) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    if (overKey !== key) setOverKey(key)
  }

  const handleDrop = (key: MetricKey) => (e: React.DragEvent) => {
    if (!editing || !dragKey) return
    e.preventDefault()
    if (dragKey === key) { setDragKey(null); setOverKey(null); return }
    const next = order.slice()
    const fromIdx = next.indexOf(dragKey)
    const toIdx = next.indexOf(key)
    if (fromIdx < 0 || toIdx < 0) return
    next.splice(fromIdx, 1)
    next.splice(toIdx, 0, dragKey)
    setOrder(next)
    saveOrder(next)
    setDragKey(null)
    setOverKey(null)
  }

  const handleDragEnd = () => {
    setDragKey(null)
    setOverKey(null)
  }

  return (
    <div
      className="relative"
      onMouseEnter={pingCustomize}
      onMouseMove={pingCustomize}
      onMouseLeave={() => { if (!editing) cancelCustomize() }}
    >
      <div className="lg-glass-divider" />
      <div className="relative py-3">
      {canScrollLeft && !editing && (
        <button
          type="button"
          onClick={() => scrollBy(-1)}
          aria-label="Rolar pra esquerda"
          className={`hidden md:flex absolute left-1 top-1/2 -translate-y-1/2 z-10 h-9 w-9 items-center justify-center rounded-full bg-card/95 border border-border shadow-md hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground transition-opacity duration-200 ${
            showCustomize ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}
      {canScrollRight && !editing && (
        <button
          type="button"
          onClick={() => scrollBy(1)}
          aria-label="Rolar pra direita"
          className={`hidden md:flex absolute right-1 top-1/2 -translate-y-1/2 z-10 h-9 w-9 items-center justify-center rounded-full bg-card/95 border border-border shadow-md hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground transition-opacity duration-200 ${
            showCustomize ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      <div
        ref={railRef}
        className="flex gap-2 sm:gap-3 overflow-x-auto overscroll-x-contain snap-x scroll-smooth scrollbar-hide"
      >
        {order.map((key) => {
          const cfg = metricConfig[key]
          if (!cfg) return null
          const Icon = cfg.icon
          const isActive = activeChart === key
          const isDragging = dragKey === key
          const isOver = overKey === key && dragKey !== key
          const snapshot = isSnapshotMetric(key)
          return (
            <Card
              key={key}
              draggable={editing}
              onDragStart={handleDragStart(key)}
              onDragOver={handleDragOver(key)}
              onDrop={handleDrop(key)}
              onDragEnd={handleDragEnd}
              className={`relative flex-shrink-0 w-[180px] sm:w-[220px] snap-start border-l-4 transition-all py-3 ${
                editing ? "cursor-grab active:cursor-grabbing" : snapshot ? "cursor-default" : "cursor-pointer"
              } ${isActive && !editing ? "bg-popover" : !editing && !snapshot ? "hover:bg-muted/30" : ""} ${
                isDragging ? "opacity-40" : ""
              } ${isOver ? "ring-2 ring-[var(--whatsapp-green)]/60" : ""}`}
              style={{ borderLeftColor: cfg.color }}
              onClick={() => {
                if (editing || snapshot) return
                setActiveChart(isActive ? null : key)
              }}
            >
              {editing && (
                <div className="absolute top-1.5 right-1.5 text-muted-foreground/70 pointer-events-none">
                  <GripVertical className="h-3.5 w-3.5" />
                </div>
              )}
              <CardHeader className="flex flex-row items-start justify-between space-y-0 px-4 pb-1">
                <div>
                  <CardTitle className="text-xs font-medium leading-tight">{cfg.title}</CardTitle>
                  <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{cfg.subtitle}</p>
                </div>
                <Icon className="h-4 w-4 flex-shrink-0 mt-0.5" style={{ color: cfg.color }} />
              </CardHeader>
              <CardContent className="px-4 pt-0">
                <div
                  className={`font-bold ${isCurrencyMetric(key) ? "text-xl" : "text-2xl"}`}
                  style={{ color: textColorMap[key] }}
                >
                  {loading ? "..." : formatCardValue(key, metricValues[key])}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
      </div>
      <div className="lg-glass-divider" />
      <button
        type="button"
        onClick={() => setEditing((v) => !v)}
        aria-label={editing ? "Concluir reordenação" : "Personalizar ordem dos cards"}
        title={editing ? "Concluir reordenação" : "Personalizar ordem dos cards"}
        className={`absolute right-2 -bottom-3 z-30 h-7 w-7 flex items-center justify-center rounded-full border shadow-md transition-opacity duration-200 cursor-pointer ${
          editing
            ? "opacity-100 border-[var(--whatsapp-green)]/60 bg-[var(--whatsapp-green)]/15 text-[var(--whatsapp-green)]"
            : showCustomize
              ? "opacity-100 border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
              : "opacity-0 pointer-events-none border-border bg-card text-muted-foreground"
        }`}
      >
        {editing ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
      </button>
    </div>
  )
}

// ─── Metric Chart (drilldown) ─────────────────────────────────────────────────

const metricColorMap: Record<MetricKey, string> = {
  totalClientes: "var(--accent-teal)",
  totalReservas: "var(--whatsapp-green)",
  reservasAtivas: "var(--accent-blue)",
  checkInHoje: "var(--accent-purple)",
  checkOutHoje: "var(--accent-orange)",
  faturamentoTotal: "var(--whatsapp-green)",
  faturamentoPix: "var(--accent-green)",
  pendentePix: "var(--accent-orange)",
  dayUseTotal: "var(--accent-teal)",
  ocupacao: "var(--accent-blue)",
  quartosDisponiveis: "var(--accent-purple)",
}

const metricTitleMap: Record<MetricKey, string> = {
  totalClientes: "Clientes WhatsApp",
  totalReservas: "Total de Reservas",
  reservasAtivas: "Reservas Ativas",
  checkInHoje: "Check-in Hoje",
  checkOutHoje: "Check-out Hoje",
  faturamentoTotal: "Faturamento Total",
  faturamentoPix: "Recebido (PIX/Dinheiro)",
  pendentePix: "Pendente de Pagamento",
  dayUseTotal: "Day Use",
  ocupacao: "Taxa de Ocupação",
  quartosDisponiveis: "Quartos Disponíveis",
}

function buildChartData(
  reservas: Reserva[],
  pagamentos: Pagamento[],
  dayUses: DayUse[],
  metric: MetricKey,
  period: PeriodType,
  refDate: Date,
): { label: string; value: number }[] {
  const isRevenue = CURRENCY_METRICS.includes(metric)

  let buckets: { start: Date; end: Date; label: string }[] = []

  if (period === "diario") {
    const dayStart = startOfDay(refDate)
    buckets = Array.from({ length: 24 }, (_, h) => {
      const start = new Date(dayStart)
      start.setHours(h)
      const end = new Date(start)
      end.setHours(h, 59, 59, 999)
      return { start, end, label: `${String(h).padStart(2, "0")}h` }
    })
  } else if (period === "semanal") {
    const weekStart = startOfWeek(refDate, { weekStartsOn: 1 })
    const weekEnd = endOfWeek(refDate, { weekStartsOn: 1 })
    buckets = eachDayOfInterval({ start: weekStart, end: weekEnd }).map((d) => ({
      start: startOfDay(d), end: endOfDay(d), label: format(d, "EEE dd", { locale: ptBR }),
    }))
  } else if (period === "mensal") {
    const monthStart = startOfMonth(refDate)
    const monthEnd = endOfMonth(refDate)
    buckets = eachWeekOfInterval({ start: monthStart, end: monthEnd }, { weekStartsOn: 1 }).map((ws, i) => ({
      start: ws, end: endOfWeek(ws, { weekStartsOn: 1 }), label: `Sem ${i + 1}`,
    }))
  } else {
    const yearStart = startOfYear(refDate)
    const yearEnd = endOfYear(refDate)
    buckets = eachMonthOfInterval({ start: yearStart, end: yearEnd }).map((m) => ({
      start: startOfMonth(m), end: endOfMonth(m), label: format(m, "MMM", { locale: ptBR }),
    }))
  }

  return buckets.map(({ start, end, label }) => {
    let value = 0
    if (metric === "faturamentoTotal") {
      value = pagamentos.filter((p) => p.status === "pago" && new Date(p.data_pagamento) >= start && new Date(p.data_pagamento) <= end)
        .reduce((s, p) => s + Number(p.valor), 0)
    } else if (metric === "faturamentoPix") {
      value = pagamentos.filter((p) => p.status === "pago" && (p.metodo === "pix" || p.metodo === "dinheiro") && new Date(p.data_pagamento) >= start && new Date(p.data_pagamento) <= end)
        .reduce((s, p) => s + Number(p.valor), 0)
    } else if (metric === "pendentePix") {
      value = pagamentos.filter((p) => p.status === "pendente" && new Date(p.data_pagamento) >= start && new Date(p.data_pagamento) <= end)
        .reduce((s, p) => s + Number(p.valor), 0)
    } else if (metric === "dayUseTotal") {
      value = dayUses.filter((d) => d.status === "pago" && new Date(d.data) >= start && new Date(d.data) <= end)
        .reduce((s, d) => s + Number(d.valor_total), 0)
    } else if (metric === "totalReservas" || metric === "reservasAtivas") {
      value = reservas.filter((r) => new Date(r.created_at) >= start && new Date(r.created_at) <= end).length
    } else if (metric === "checkInHoje") {
      value = reservas.filter((r) => new Date(r.check_in) >= start && new Date(r.check_in) <= end).length
    } else if (metric === "checkOutHoje") {
      value = reservas.filter((r) => new Date(r.check_out) >= start && new Date(r.check_out) <= end).length
    }
    return { label, value }
  })
}

function MetricChart({
  reservas, pagamentos, dayUses, metric, onClose,
}: {
  reservas: Reserva[]
  pagamentos: Pagamento[]
  dayUses: DayUse[]
  metric: MetricKey
  onClose: () => void
}) {
  const [period, setPeriod] = useState<PeriodType>("semanal")
  const [refDate, setRefDate] = useState(new Date())

  const isRevenue = CURRENCY_METRICS.includes(metric)
  const color = metricColorMap[metric] ?? "var(--whatsapp-green)"

  const data = buildChartData(reservas, pagamentos, dayUses, metric, period, refDate)
  const total = data.reduce((s, d) => s + d.value, 0)

  const periodLabels: { key: PeriodType; label: string }[] = [
    { key: "diario", label: "Dia" },
    { key: "semanal", label: "Semana" },
    { key: "mensal", label: "Mês" },
    { key: "anual", label: "Ano" },
  ]

  return (
    <Card className="mt-4 border-t-2 relative" style={{ borderTopColor: color }}>
      {/* Close button */}
      <button
        className="absolute top-3 right-3 z-10 flex items-center justify-center w-9 h-9 rounded-full bg-popover border border-border shadow-sm cursor-pointer text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        onClick={onClose}
        title="Fechar gráfico"
      >
        <X className="h-5 w-5" />
      </button>

      <CardHeader className="pb-2 pr-14">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <CardTitle className="text-base flex-shrink-0">{metricTitleMap[metric]}</CardTitle>

          <div className="flex items-center gap-1 flex-wrap">
            {periodLabels.map((p) => (
              <Button
                key={p.key}
                variant={period === p.key ? "default" : "outline"}
                size="sm"
                className="text-xs h-7 px-2.5 cursor-pointer"
                onClick={() => { setPeriod(p.key); setRefDate(new Date()) }}
              >
                {p.label}
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-1 ml-auto">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 cursor-pointer"
              onClick={() => setRefDate(navigateDate(refDate, period, -1))}
              aria-label="Período anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-xs sm:text-sm text-muted-foreground capitalize whitespace-nowrap min-w-[120px] text-center">
              {getPeriodLabel(refDate, period)}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 cursor-pointer"
              onClick={() => setRefDate(navigateDate(refDate, period, 1))}
              aria-label="Próximo período"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-xs text-muted-foreground mb-2">
          Total no período:{" "}
          <span className="font-semibold text-foreground">
            {isRevenue ? formatCurrencyBRL(total) : total}
          </span>
        </div>
        <div className="h-[150px] sm:h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {period === "diario" ? (
              <AreaChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={isRevenue}
                  tick={{ fontSize: 11 }}
                  stroke="var(--muted-foreground)"
                  tickFormatter={isRevenue ? (v: number) => formatCurrencyCompact(v) : undefined}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    color: "var(--foreground)",
                  }}
                  cursor={{ fill: "var(--popover)", opacity: 0.5 }}
                  isAnimationActive={false}
                  wrapperStyle={{ pointerEvents: "none", outline: "none" }}
                  allowEscapeViewBox={{ x: false, y: true }}
                  formatter={isRevenue ? (v: number) => [formatCurrencyBRL(v), "Valor"] : undefined}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={color}
                  fill={color}
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
              </AreaChart>
            ) : (
              <BarChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={isRevenue}
                  tick={{ fontSize: 11 }}
                  stroke="var(--muted-foreground)"
                  tickFormatter={isRevenue ? (v: number) => formatCurrencyCompact(v) : undefined}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    color: "var(--foreground)",
                  }}
                  cursor={{ fill: "var(--popover)", opacity: 0.5 }}
                  isAnimationActive={false}
                  wrapperStyle={{ pointerEvents: "none", outline: "none" }}
                  allowEscapeViewBox={{ x: false, y: true }}
                  formatter={isRevenue ? (v: number) => [formatCurrencyBRL(v), "Valor"] : undefined}
                />
                <Bar
                  dataKey="value"
                  fill={color}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}

// ─────────────────────────────────────────────────────────────────────────────

export function DashboardMetrics({ refreshSignal = 0, user }: { refreshSignal?: number; user?: any }) {
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([])
  const [dayUses, setDayUses] = useState<DayUse[]>([])
  const [quartos, setQuartos] = useState<Quarto[]>([])
  const [hospedes, setHospedes] = useState<Hospede[]>([])
  const [loading, setLoading] = useState(false)
  const [activeChart, setActiveChart] = useState<MetricKey | null>(null)
  const [showMenu, setShowMenu] = useState(false)
  const { theme, setTheme } = useTheme()
  const router = useRouter()
  const { toast } = useToast()
  const { isAdmin } = useUserRole()

  const loadData = async () => {
    setLoading(true)
    try {
      const [r, p, d, q, h] = await Promise.all([getReservas(), getPagamentos(), getDayUses(), getQuartos(), getHospedes()])
      setReservas(r)
      setPagamentos(p)
      setDayUses(d)
      setQuartos(q)
      setHospedes(h)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadData() }, [refreshSignal])

  useRealtimeRefresh("reservas", loadData, { debounceMs: 500 })
  useRealtimeRefresh("pagamentos", loadData, { debounceMs: 500 })
  useRealtimeRefresh("day_use", loadData, { debounceMs: 500 })
  useRealtimeRefresh("hospedes", loadData, { debounceMs: 500 })

  const handleLogout = async () => {
    setShowMenu(false)
    const { error } = await signOut()
    if (error) {
      toast({ title: "Erro ao sair", description: error.message, variant: "destructive" })
    } else {
      router.push("/")
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10)
  const reservasAtivas = reservas.filter((r) => r.status === "confirmada" || r.status === "check_in")
  const checkInHoje = reservas.filter((r) => r.check_in === todayStr).length
  const checkOutHoje = reservas.filter((r) => r.check_out === todayStr).length
  const faturamentoTotal = pagamentos.filter((p) => p.status === "pago").reduce((s, p) => s + Number(p.valor), 0)
  const faturamentoPix = pagamentos.filter((p) => p.status === "pago" && (p.metodo === "pix" || p.metodo === "dinheiro")).reduce((s, p) => s + Number(p.valor), 0)
  const pendentePix = pagamentos.filter((p) => p.status === "pendente").reduce((s, p) => s + Number(p.valor), 0)
  const dayUseTotal = dayUses.filter((d) => d.status === "pago").reduce((s, d) => s + Number(d.valor_total), 0)
  const quartosAtivos = quartos.filter((q) => q.ativo).length
  const quartosOcupados = new Set(reservasAtivas.map((r) => r.quarto_id)).size
  const ocupacao = quartosAtivos === 0 ? 0 : Math.round((quartosOcupados / quartosAtivos) * 100)
  const quartosDisponiveis = quartosAtivos - quartosOcupados

  const clientesAtivos = hospedes.length
  const clientesTravados = hospedes.filter((h) => h.trava).length

  const metricValues: Record<MetricKey, number> = {
    totalClientes: clientesAtivos,
    totalReservas: reservas.length,
    reservasAtivas: reservasAtivas.length,
    checkInHoje,
    checkOutHoje,
    faturamentoTotal,
    faturamentoPix,
    pendentePix,
    dayUseTotal,
    ocupacao,
    quartosDisponiveis,
  }

  const metricConfig: Record<MetricKey, { title: string; color: string; icon: any; subtitle: string }> = {
    totalClientes: { title: "Clientes WhatsApp", color: "var(--accent-teal)", icon: Users, subtitle: `${clientesTravados} travado${clientesTravados !== 1 ? "s" : ""}` },
    totalReservas: { title: "Total de Reservas", color: "var(--whatsapp-green)", icon: Hotel, subtitle: "Todas as reservas" },
    reservasAtivas: { title: "Reservas Ativas", color: "var(--accent-blue)", icon: CalendarCheck, subtitle: "Confirmadas + check-in" },
    checkInHoje: { title: "Check-in Hoje", color: "var(--accent-purple)", icon: BedDouble, subtitle: "Chegadas de hoje" },
    checkOutHoje: { title: "Check-out Hoje", color: "var(--accent-orange)", icon: Clock, subtitle: "Saídas de hoje" },
    faturamentoTotal: { title: "Faturamento Total", color: "var(--whatsapp-green)", icon: Wallet, subtitle: "Pagamentos recebidos" },
    faturamentoPix: { title: "Recebido PIX/Dinheiro", color: "var(--accent-green)", icon: DollarSign, subtitle: "PIX + Dinheiro pagos" },
    pendentePix: { title: "Pendente", color: "var(--accent-orange)", icon: Hourglass, subtitle: "Aguardando confirmação" },
    dayUseTotal: { title: "Day Use", color: "var(--accent-teal)", icon: Users, subtitle: "Receita day use" },
    ocupacao: { title: "Ocupação", color: "var(--accent-blue)", icon: BarChart3, subtitle: "% de quartos ocupados" },
    quartosDisponiveis: { title: "Quartos Disponíveis", color: "var(--accent-purple)", icon: BedDouble, subtitle: "Livres agora" },
  }

  const textColorMap: Record<MetricKey, string> = {
    totalClientes: "var(--accent-teal)",
    totalReservas: "var(--whatsapp-green)",
    reservasAtivas: "var(--accent-blue)",
    checkInHoje: "var(--accent-purple)",
    checkOutHoje: "var(--accent-orange)",
    faturamentoTotal: "var(--whatsapp-green)",
    faturamentoPix: "var(--accent-green)",
    pendentePix: "var(--accent-orange)",
    dayUseTotal: "var(--accent-teal)",
    ocupacao: "var(--accent-blue)",
    quartosDisponiveis: "var(--accent-purple)",
  }

  const cardKeys: MetricKey[] = isAdmin
    ? ["totalClientes", "totalReservas", "reservasAtivas", "checkInHoje", "checkOutHoje", "faturamentoTotal", "faturamentoPix", "pendentePix", "dayUseTotal", "ocupacao", "quartosDisponiveis"]
    : ["totalClientes", "totalReservas", "reservasAtivas", "checkInHoje", "checkOutHoje", "ocupacao", "quartosDisponiveis"]

  const formatCardValue = (key: MetricKey, v: number): string => {
    if (CURRENCY_METRICS.includes(key)) return formatCurrencyBRL(v)
    if (PERCENT_METRICS.includes(key)) return `${v}%`
    return v.toLocaleString()
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold">Resort Demo</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Painel Administrativo</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
            onClick={() => router.push("/dashboard/calendario")}
            title="Calendário de disponibilidade"
            aria-label="Calendário"
          >
            <CalendarDays className="h-5 w-5" />
          </button>
          <button
            className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
            onClick={() => router.push("/dashboard/configuracoes")}
            title="Configurações"
            aria-label="Configurações"
          >
            <Settings className="h-5 w-5" />
          </button>
          {isAdmin && (
            <button
              className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
              onClick={() => router.push("/dashboard/quartos")}
              title="Gestão de quartos"
              aria-label="Quartos"
            >
              <BedDouble className="h-5 w-5" />
            </button>
          )}
          {isAdmin && (
            <button
              className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
              onClick={() => router.push("/dashboard/relatorios")}
              title="Relatórios financeiros"
              aria-label="Relatórios"
            >
              <BarChart3 className="h-5 w-5" />
            </button>
          )}
          <div className="relative">
            <button
              className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
              onClick={() => setShowMenu(!showMenu)}
            >
              <MoreVertical className="h-5 w-5" />
            </button>
            {showMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 top-full mt-1 z-50 lg-glass-panel rounded-xl overflow-hidden py-1 min-w-[220px]">
                  {/* User info */}
                  <div className="px-4 py-2.5 border-b border-border">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center flex-shrink-0">
                        <User className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <span className="text-sm truncate">{user?.email || "Admin"}</span>
                    </div>
                  </div>

                  {/* Theme toggle */}
                  <button
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer"
                    onClick={() => { setTheme(theme === "dark" ? "light" : "dark"); setShowMenu(false) }}
                  >
                    {theme === "dark" ? <Sun className="h-4 w-4 text-yellow-500" /> : <Moon className="h-4 w-4 text-blue-400" />}
                    {theme === "dark" ? "Modo claro" : "Modo escuro"}
                  </button>

                  {/* Separator */}
                  <div className="border-t border-border" />

                  {/* Logout */}
                  <button
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer text-red-500"
                    onClick={handleLogout}
                  >
                    <LogOut className="h-4 w-4" />
                    Sair
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Metric cards rail — horizontally scrollable row inside a bordered
          container so it doesn't float untethered. Chevron buttons on the
          edges scroll the rail when there's overflow; they hide when the
          rail is fully visible or already at the end. Active card gets a
          clean 2px border in its own color. */}
      <MetricCardsRail
        cardKeys={cardKeys}
        metricConfig={metricConfig}
        textColorMap={textColorMap}
        activeChart={activeChart}
        setActiveChart={setActiveChart}
        metricValues={metricValues}
        formatCardValue={formatCardValue}
        loading={loading}
      />

      {activeChart && (
        <MetricChart
          reservas={reservas}
          pagamentos={pagamentos}
          dayUses={dayUses}
          metric={activeChart}
          onClose={() => setActiveChart(null)}
        />
      )}
    </div>
  )
}
