import type { Hospede, Pagamento, PagamentoMetodo, PagamentoTipo, Reserva } from "./supabase"
import { PAGAMENTO_METODO_LABEL, PAGAMENTO_TIPO_LABEL } from "./supabase"

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DateRange { start: Date; end: Date }

export interface ReportFilters {
  range: DateRange
  quartoNome?: string | null
  tipo?: PagamentoTipo | null
}

export interface ReportKpis {
  totalPago: number
  totalPendente: number
  totalCancelado: number
  totalAtrasado: number
  numPagamentos: number
  numPago: number
  numAtrasado: number
  ticketMedio: number
}

export interface GroupRow {
  key: string
  label: string
  count: number
  total: number
}

export interface FunnelStep {
  key: string
  label: string
  count: number
  pctOfLeads: number
  pctOfPrev: number
}

export interface PagamentoEnriquecido extends Pagamento {
  quarto_nome?: string | null
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function inRange(dateStr: string | null | undefined, range: DateRange): boolean {
  if (!dateStr) return false
  const t = new Date(dateStr).getTime()
  if (isNaN(t)) return false
  return t >= range.start.getTime() && t <= range.end.getTime()
}

function bumpGroup(map: Map<string, GroupRow>, key: string, label: string, valor: number, countable: boolean) {
  const row = map.get(key)
  if (row) {
    if (countable) row.count++
    row.total += valor
    return
  }
  map.set(key, { key, label, count: countable ? 1 : 0, total: valor })
}

function sortByTotalDesc(rows: GroupRow[]): GroupRow[] {
  return rows.sort((a, b) => b.total - a.total)
}

// ── Enrich pagamentos with quarto_nome via reservas join ──────────────────────

export function enrichPagamentos(pagamentos: Pagamento[], reservas: Reserva[]): PagamentoEnriquecido[] {
  const reservaMap = new Map(reservas.map((r) => [r.id, r]))
  return pagamentos.map((p) => ({
    ...p,
    quarto_nome: p.reserva_id != null ? (reservaMap.get(p.reserva_id)?.quarto_nome ?? null) : null,
  }))
}

// ── Filter ────────────────────────────────────────────────────────────────────

export function filterPagamentos(
  pagamentos: PagamentoEnriquecido[],
  filters: ReportFilters,
): PagamentoEnriquecido[] {
  return pagamentos.filter((p) => {
    if (!inRange(p.data_pagamento, filters.range)) return false
    if (filters.quartoNome && p.quarto_nome !== filters.quartoNome) return false
    if (filters.tipo && p.tipo !== filters.tipo) return false
    return true
  })
}

// ── KPIs ──────────────────────────────────────────────────────────────────────

export function computeKpis(pagamentos: PagamentoEnriquecido[]): ReportKpis {
  let totalPago = 0, totalPendente = 0, totalCancelado = 0, totalAtrasado = 0, numPago = 0, numAtrasado = 0
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  for (const p of pagamentos) {
    const v = Number(p.valor) || 0
    if (p.status === "pago") {
      totalPago += v; numPago++
    } else if (p.status === "pendente") {
      totalPendente += v
      const d = new Date(p.data_pagamento)
      d.setHours(0, 0, 0, 0)
      if (d.getTime() < today.getTime()) { totalAtrasado += v; numAtrasado++ }
    } else if (p.status === "cancelado" || p.status === "estornado") {
      totalCancelado += v
    }
  }
  return {
    totalPago, totalPendente, totalCancelado, totalAtrasado,
    numPagamentos: pagamentos.length, numPago, numAtrasado,
    ticketMedio: numPago > 0 ? totalPago / numPago : 0,
  }
}

// ── Group by ──────────────────────────────────────────────────────────────────

export function groupByQuarto(pagamentos: PagamentoEnriquecido[]): GroupRow[] {
  const map = new Map<string, GroupRow>()
  for (const p of pagamentos) {
    if (p.status !== "pago") continue
    const nome = p.quarto_nome || (p.tipo === "day_use" ? "Day Use" : "Sem quarto")
    bumpGroup(map, nome, nome, Number(p.valor) || 0, true)
  }
  return sortByTotalDesc([...map.values()])
}

export function groupByTipo(pagamentos: PagamentoEnriquecido[]): GroupRow[] {
  const map = new Map<string, GroupRow>()
  for (const p of pagamentos) {
    if (p.status !== "pago") continue
    const label = PAGAMENTO_TIPO_LABEL[p.tipo] ?? p.tipo
    bumpGroup(map, p.tipo, label, Number(p.valor) || 0, true)
  }
  return sortByTotalDesc([...map.values()])
}

export function groupByMethod(pagamentos: PagamentoEnriquecido[]): GroupRow[] {
  const map = new Map<string, GroupRow>()
  for (const p of pagamentos) {
    if (p.status !== "pago") continue
    const m = p.metodo as PagamentoMetodo | null
    const label = m ? PAGAMENTO_METODO_LABEL[m] : "Sem método"
    const key = m ?? "__outros__"
    bumpGroup(map, key, label, Number(p.valor) || 0, true)
  }
  return sortByTotalDesc([...map.values()])
}

export function groupByDay(pagamentos: PagamentoEnriquecido[]): GroupRow[] {
  const map = new Map<string, GroupRow>()
  for (const p of pagamentos) {
    if (p.status !== "pago") continue
    const d = new Date(p.data_pagamento)
    if (isNaN(d.getTime())) continue
    const key = d.toISOString().slice(0, 10)
    const label = d.toLocaleDateString("pt-BR")
    bumpGroup(map, key, label, Number(p.valor) || 0, true)
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key))
}

// ── Conversion funnel ─────────────────────────────────────────────────────────

export function computeFunnel(
  hospedes: Hospede[],
  reservas: Reserva[],
  pagamentos: Pagamento[],
  range: DateRange,
): FunnelStep[] {
  const leadIds = new Set<number>()
  for (const h of hospedes) if (inRange(h.created_at, range)) leadIds.add(h.id)

  const interessadoIds = new Set<number>()
  for (const h of hospedes) if (leadIds.has(h.id) && h.interessado) interessadoIds.add(h.id)

  const reservaIds = new Set<number>()
  for (const r of reservas) {
    if (r.hospede_id != null && leadIds.has(r.hospede_id) && inRange(r.created_at, range)) {
      reservaIds.add(r.hospede_id)
    }
  }

  const pagouIds = new Set<number>()
  for (const p of pagamentos) {
    if (p.status !== "pago") continue
    if (!inRange(p.data_pagamento, range)) continue
    if (p.hospede_id != null && leadIds.has(p.hospede_id)) pagouIds.add(p.hospede_id)
  }

  const total = leadIds.size
  const build = (label: string, key: string, count: number, prev: number): FunnelStep => ({
    key, label, count,
    pctOfLeads: total > 0 ? (count / total) * 100 : 0,
    pctOfPrev: prev > 0 ? (count / prev) * 100 : 0,
  })
  return [
    build("Novos clientes (leads)", "leads", total, total),
    build("Interessados (⭐)", "interessados", interessadoIds.size, total),
    build("Fizeram reserva", "reservas", reservaIds.size, interessadoIds.size || total),
    build("Concluíram pagamento", "pagaram", pagouIds.size, reservaIds.size || total),
  ]
}

// ── Date presets ──────────────────────────────────────────────────────────────

export interface DateRangePreset { key: string; label: string; build: (now: Date) => DateRange }

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)

export const DATE_PRESETS: DateRangePreset[] = [
  { key: "today", label: "Hoje", build: (n) => ({ start: startOfDay(n), end: endOfDay(n) }) },
  {
    key: "7d", label: "7 dias",
    build: (n) => ({ start: startOfDay(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 6)), end: endOfDay(n) }),
  },
  {
    key: "30d", label: "30 dias",
    build: (n) => ({ start: startOfDay(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 29)), end: endOfDay(n) }),
  },
  {
    key: "month", label: "Este mês",
    build: (n) => ({
      start: new Date(n.getFullYear(), n.getMonth(), 1, 0, 0, 0, 0),
      end: new Date(n.getFullYear(), n.getMonth() + 1, 0, 23, 59, 59, 999),
    }),
  },
  {
    key: "year", label: "Este ano",
    build: (n) => ({
      start: new Date(n.getFullYear(), 0, 1, 0, 0, 0, 0),
      end: new Date(n.getFullYear(), 11, 31, 23, 59, 59, 999),
    }),
  },
]

// ── Currency + CSV ────────────────────────────────────────────────────────────

export function formatCurrencyBRL(value: number): string {
  const num = new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0)
  return `R$ ${num}`
}

export function buildCsv(filtered: PagamentoEnriquecido[]): string {
  const header = ["id", "data", "hospede", "telefone", "num_reserva", "quarto", "tipo", "metodo", "valor", "status"]
  const rows = filtered.map((p) => [
    p.id,
    new Date(p.data_pagamento).toLocaleDateString("pt-BR"),
    p.nome ?? "",
    p.telefone ?? "",
    p.num_reserva ?? "",
    p.quarto_nome ?? "",
    PAGAMENTO_TIPO_LABEL[p.tipo] ?? p.tipo,
    p.metodo ? PAGAMENTO_METODO_LABEL[p.metodo] : "",
    (Number(p.valor) || 0).toFixed(2).replace(".", ","),
    p.status,
  ])
  const csvEscape = (v: unknown) => {
    const s = String(v ?? "")
    if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  return [header, ...rows].map((r) => r.map(csvEscape).join(";")).join("\n")
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob(["﻿" + content], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
