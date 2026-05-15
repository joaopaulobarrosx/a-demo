"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Download, BarChart3, BedDouble, CreditCard, Tag, TrendingUp, Filter } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { useUserRole } from "@/lib/user-role-context"
import {
  getPagamentos,
  getReservas,
  getHospedes,
  type Hospede,
  type Reserva,
  type PagamentoTipo,
  PAGAMENTO_TIPO_LABEL,
} from "@/lib/supabase"
import {
  enrichPagamentos,
  filterPagamentos,
  computeKpis,
  groupByQuarto,
  groupByTipo,
  groupByMethod,
  groupByDay,
  computeFunnel,
  formatCurrencyBRL,
  buildCsv,
  downloadCsv,
  DATE_PRESETS,
  type DateRange,
  type GroupRow,
  type FunnelStep,
  type PagamentoEnriquecido,
} from "@/lib/reports-utils"

export default function RelatoriosPage() {
  const router = useRouter()
  const { isAdmin, loading: roleLoading } = useUserRole()

  const [pagamentos, setPagamentos] = useState<PagamentoEnriquecido[]>([])
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [hospedes, setHospedes] = useState<Hospede[]>([])
  const [loading, setLoading] = useState(true)

  const [presetKey, setPresetKey] = useState("30d")
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date(); d.setDate(d.getDate() - 29); return d.toISOString().slice(0, 10)
  })
  const [customEnd, setCustomEnd] = useState<string>(() => new Date().toISOString().slice(0, 10))
  const [quartoFilter, setQuartoFilter] = useState<string>("")
  const [tipoFilter, setTipoFilter] = useState<string>("")

  useEffect(() => {
    if (roleLoading) return
    if (!isAdmin) { router.replace("/dashboard"); return }
    const load = async () => {
      setLoading(true)
      const [rawPag, res, hosp] = await Promise.all([getPagamentos(), getReservas(), getHospedes()])
      setReservas(res)
      setHospedes(hosp)
      setPagamentos(enrichPagamentos(rawPag, res))
      setLoading(false)
    }
    load()
  }, [isAdmin, roleLoading, router])

  const range: DateRange = useMemo(() => {
    if (presetKey === "custom") {
      const [sy, sm, sd] = customStart.split("-").map(Number)
      const [ey, em, ed] = customEnd.split("-").map(Number)
      const start = new Date(Date.UTC(sy, (sm || 1) - 1, sd || 1, 3, 0, 0, 0))
      const end = new Date(Date.UTC(ey, (em || 1) - 1, ed || 1, 26, 59, 59, 999))
      if (end.getTime() < start.getTime()) return { start: end, end: start }
      return { start, end }
    }
    const now = new Date()
    const preset = DATE_PRESETS.find((p) => p.key === presetKey) ?? DATE_PRESETS[2]
    return preset.build(now)
  }, [presetKey, customStart, customEnd])

  const filters = useMemo(() => ({
    range,
    quartoNome: quartoFilter || null,
    tipo: (tipoFilter as PagamentoTipo) || null,
  }), [range, quartoFilter, tipoFilter])

  const filtered = useMemo(() => filterPagamentos(pagamentos, filters), [pagamentos, filters])

  const kpis = useMemo(() => computeKpis(filtered), [filtered])
  const byQuarto = useMemo(() => groupByQuarto(filtered), [filtered])
  const byTipo = useMemo(() => groupByTipo(filtered), [filtered])
  const byMethod = useMemo(() => groupByMethod(filtered), [filtered])
  const byDay = useMemo(() => groupByDay(filtered), [filtered])
  const funnel = useMemo(() => computeFunnel(hospedes, reservas, pagamentos, range), [hospedes, reservas, pagamentos, range])

  const quartoNames = useMemo(() => {
    const set = new Set<string>()
    for (const p of pagamentos) if (p.quarto_nome) set.add(p.quarto_nome)
    return [...set].sort((a, b) => a.localeCompare(b, "pt-BR"))
  }, [pagamentos])

  const handleExportCsv = () => {
    const csv = buildCsv(filtered)
    const stamp = new Date().toISOString().slice(0, 10)
    downloadCsv(`relatorio-financeiro-${stamp}.csv`, csv)
  }

  if (roleLoading || !isAdmin) {
    return (
      <div className="min-h-screen bg-background p-6 text-muted-foreground text-sm">
        Carregando...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="lg-glass-row bg-card/40">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => router.push("/dashboard")}
                className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground"
                aria-label="Voltar"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-[var(--whatsapp-green)]" />
                  <h1 className="text-lg sm:text-xl font-bold truncate">Relatórios financeiros</h1>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {range.start.toLocaleDateString("pt-BR")} — {range.end.toLocaleDateString("pt-BR")}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="flex items-center gap-1.5"
            >
              <Download className="h-4 w-4" />
              Exportar CSV
            </Button>
          </div>
        </div>
      </header>
      <div className="lg-glass-divider" />

      <main className="container mx-auto px-4 py-6 space-y-6 max-w-7xl">

        {/* Filters */}
        <Card>
          <CardContent className="p-4 space-y-3">
            <div>
              <p className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wide mb-2">
                Período
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DATE_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => setPresetKey(p.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      presetKey === p.key
                        ? "bg-[var(--whatsapp-green)] text-white"
                        : "bg-secondary text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  onClick={() => setPresetKey("custom")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    presetKey === "custom"
                      ? "bg-[var(--whatsapp-green)] text-white"
                      : "bg-secondary text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Personalizado
                </button>
              </div>
              {presetKey === "custom" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                  <div>
                    <p className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wide mb-1.5">De</p>
                    <DatePicker value={customStart} onChange={setCustomStart} max={customEnd || undefined} />
                  </div>
                  <div>
                    <p className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wide mb-1.5">Até</p>
                    <DatePicker value={customEnd} onChange={setCustomEnd} min={customStart || undefined} />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FilterSelect
                label="Quarto"
                value={quartoFilter}
                onChange={setQuartoFilter}
                placeholder="Todos os quartos"
                options={quartoNames.map((q) => ({ value: q, label: q }))}
              />
              <FilterSelect
                label="Tipo de pagamento"
                value={tipoFilter}
                onChange={setTipoFilter}
                placeholder="Todos os tipos"
                options={Object.entries(PAGAMENTO_TIPO_LABEL).map(([k, v]) => ({ value: k, label: v }))}
              />
            </div>
          </CardContent>
        </Card>

        {/* KPI cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <KpiCard
            label="Total recebido"
            value={formatCurrencyBRL(kpis.totalPago)}
            accent="bg-[var(--whatsapp-green)]/10 text-[var(--whatsapp-green)] border-[var(--whatsapp-green)]/30"
          />
          <KpiCard
            label="Pendente"
            value={formatCurrencyBRL(kpis.totalPendente)}
            accent="bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/30"
          />
          <KpiCard
            label={`Vencidos${kpis.numAtrasado > 0 ? ` · ${kpis.numAtrasado}` : ""}`}
            value={formatCurrencyBRL(kpis.totalAtrasado)}
            accent="bg-red-500/10 text-red-500 border-red-500/30"
          />
          <KpiCard
            label="Pagamentos"
            value={`${kpis.numPago} pagos · ${kpis.numPagamentos} total`}
            accent="bg-blue-500/10 text-blue-500 border-blue-500/30"
          />
          <KpiCard
            label="Ticket médio"
            value={formatCurrencyBRL(kpis.ticketMedio)}
            accent="bg-[var(--accent-purple)]/10 text-[var(--accent-purple)] border-[var(--accent-purple)]/30"
          />
        </div>

        {loading ? (
          <div className="text-center text-sm text-muted-foreground py-10">Carregando dados...</div>
        ) : (
          <>
            {/* Conversion funnel */}
            <FunnelCard steps={funnel} />

            {filtered.length === 0 ? (
              <Card>
                <CardContent className="p-10 text-center text-sm text-muted-foreground">
                  Nenhum pagamento encontrado no período selecionado.
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <BreakdownCard
                  title="Por quarto"
                  icon={<BedDouble className="h-4 w-4 text-[var(--whatsapp-green)]" />}
                  rows={byQuarto}
                  total={kpis.totalPago}
                />
                <BreakdownCard
                  title="Por tipo"
                  icon={<Tag className="h-4 w-4 text-[var(--accent-purple)]" />}
                  rows={byTipo}
                  total={kpis.totalPago}
                />
                <BreakdownCard
                  title="Por forma de pagamento"
                  icon={<CreditCard className="h-4 w-4 text-yellow-500" />}
                  rows={byMethod}
                  total={kpis.totalPago}
                />
                <BreakdownCard
                  title="Faturamento por dia"
                  icon={<TrendingUp className="h-4 w-4 text-blue-500" />}
                  rows={byDay.slice(-30)}
                  total={kpis.totalPago}
                />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function KpiCard({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className={`rounded-lg border px-4 py-3 ${accent}`}>
      <p className="text-xs font-medium opacity-80">{label}</p>
      <p className="text-lg sm:text-xl font-bold mt-1 truncate">{value}</p>
    </div>
  )
}

function FunnelCard({ steps }: { steps: FunnelStep[] }) {
  const max = steps[0]?.count || 0
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Filter className="h-4 w-4 text-blue-500" />
          Funil de conversão
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Clientes criados no período e suas etapas de conversão.
        </p>
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
        {steps.map((s, i) => {
          const widthPct = max > 0 ? (s.count / max) * 100 : 0
          return (
            <div key={s.key}>
              <div className="flex items-baseline justify-between text-xs mb-1">
                <span className="font-medium">{s.label}</span>
                <span className="text-muted-foreground">
                  {s.count}
                  {i > 0 && (
                    <>
                      {" · "}
                      <span className="font-medium text-foreground">{s.pctOfLeads.toFixed(0)}%</span>
                      <span className="opacity-60"> dos leads</span>
                      {" · "}
                      <span className="font-medium text-foreground">{s.pctOfPrev.toFixed(0)}%</span>
                      <span className="opacity-60"> da etapa anterior</span>
                    </>
                  )}
                </span>
              </div>
              <div className="h-2 rounded-full bg-secondary overflow-hidden">
                <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, widthPct)}%` }} />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

function BreakdownCard({ title, icon, rows, total }: { title: string; icon: React.ReactNode; rows: GroupRow[]; total: number }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">Nenhum dado.</p>
        ) : (
          <div className="space-y-2">
            {rows.slice(0, 10).map((r) => {
              const pct = total > 0 ? (r.total / total) * 100 : 0
              return (
                <div key={r.key}>
                  <div className="flex items-baseline justify-between text-xs mb-1">
                    <span className="truncate pr-2 font-medium">{r.label}</span>
                    <span className="text-muted-foreground flex-shrink-0">
                      {r.count}× · {formatCurrencyBRL(r.total)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full bg-[var(--whatsapp-green)]"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              )
            })}
            {rows.length > 10 && (
              <p className="text-[11px] text-muted-foreground pt-1">+ {rows.length - 10} outros</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function FilterSelect({
  label, value, onChange, placeholder, options,
}: {
  label: string; value: string; onChange: (v: string) => void; placeholder: string; options: { value: string; label: string }[]
}) {
  return (
    <div>
      <p className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wide mb-1.5">{label}</p>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm cursor-pointer"
      >
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}
