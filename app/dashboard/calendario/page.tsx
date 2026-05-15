"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { useRouter } from "next/navigation"
import {
  getReservas, getQuartos,
  type Reserva, type Quarto, type StatusReserva,
  STATUS_RESERVA_LABEL,
} from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import {
  ArrowLeft, ChevronLeft, ChevronRight, X, CalendarDays,
  User, BedDouble, Clock, Phone, Plus,
} from "lucide-react"
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval,
  addMonths, subMonths, isSameDay, parseISO, isWithinInterval,
} from "date-fns"
import { ptBR } from "date-fns/locale"
import { ReservaModal } from "@/components/reservas-table"

// ─── Color config per status ─────────────────────────────────────────────────

const STATUS_BG: Record<StatusReserva, string> = {
  confirmada: "bg-[var(--whatsapp-green)]/80 text-white",
  check_in: "bg-[var(--accent-blue)]/80 text-white",
  pendente: "bg-[var(--accent-orange)]/80 text-white",
  check_out: "bg-muted text-muted-foreground",
  cancelada: "bg-[var(--accent-red)]/20 text-[var(--accent-red)] line-through opacity-60",
}

const STATUS_DOT: Record<StatusReserva, string> = {
  confirmada: "bg-[var(--whatsapp-green)]",
  check_in: "bg-[var(--accent-blue)]",
  pendente: "bg-[var(--accent-orange)]",
  check_out: "bg-muted-foreground",
  cancelada: "bg-[var(--accent-red)]",
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function reservaOverlapsDay(reserva: Reserva, day: Date): boolean {
  try {
    const checkIn = parseISO(reserva.check_in)
    // check_out is the departure day — room is occupied up to (but not including) checkout day
    const checkOut = parseISO(reserva.check_out)
    const dayStr = format(day, "yyyy-MM-dd")
    return reserva.check_in <= dayStr && reserva.check_out > dayStr
  } catch {
    return false
  }
}

function isCheckInDay(reserva: Reserva, day: Date): boolean {
  return reserva.check_in === format(day, "yyyy-MM-dd")
}

function isCheckOutDay(reserva: Reserva, day: Date): boolean {
  return reserva.check_out === format(day, "yyyy-MM-dd")
}

// ─── Reserva detail popup ─────────────────────────────────────────────────────

function ReservaPopup({
  reserva,
  onClose,
  anchor,
}: {
  reserva: Reserva
  onClose: () => void
  anchor?: { x: number; y: number }
}) {
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="relative z-10 lg-glass-panel rounded-2xl overflow-hidden p-5 w-80 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Status badge */}
        <div className="flex items-start justify-between mb-4">
          <div>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold mb-1 ${STATUS_BG[reserva.status]}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[reserva.status]}`} />
              {STATUS_RESERVA_LABEL[reserva.status]}
            </span>
            <p className="text-xs text-muted-foreground font-mono">{reserva.num_reserva}</p>
          </div>
          <button
            className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide flex items-center gap-1">
              <User className="h-3 w-3" /> Hóspede
            </p>
            <p className="text-sm font-medium mt-0.5">{reserva.nome_hospede || "—"}</p>
            {reserva.telefone_hospede && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                <Phone className="h-3 w-3" /> {reserva.telefone_hospede}
              </p>
            )}
          </div>
          <div>
            <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide flex items-center gap-1">
              <BedDouble className="h-3 w-3" /> Quarto
            </p>
            <p className="text-sm font-medium mt-0.5">{reserva.quarto_nome || "—"}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide flex items-center gap-1">
                <CalendarDays className="h-3 w-3" /> Check-in
              </p>
              <p className="text-sm font-medium mt-0.5">
                {format(parseISO(reserva.check_in), "dd/MM/yyyy")}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide flex items-center gap-1">
                <Clock className="h-3 w-3" /> Check-out
              </p>
              <p className="text-sm font-medium mt-0.5">
                {format(parseISO(reserva.check_out), "dd/MM/yyyy")}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide">Noites</p>
              <p className="text-sm font-medium mt-0.5">{reserva.num_noites}</p>
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide">Pessoas</p>
              <p className="text-sm font-medium mt-0.5">{reserva.num_pessoas}</p>
            </div>
          </div>
          <div>
            <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide">Valor total</p>
            <p className="text-sm font-semibold mt-0.5 text-[var(--whatsapp-green)]">
              R$ {Number(reserva.valor_total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
            </p>
          </div>
          {reserva.observacoes && (
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wide">Obs</p>
              <p className="text-xs text-muted-foreground mt-0.5">{reserva.observacoes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CalendarioPage() {
  const router = useRouter()
  const [quartos, setQuartos] = useState<Quarto[]>([])
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [loading, setLoading] = useState(true)
  const [refMonth, setRefMonth] = useState(new Date())
  const [selectedReserva, setSelectedReserva] = useState<Reserva | null>(null)
  const [newReservaData, setNewReservaData] = useState<{ quartoId: number; checkIn: string } | null>(null)

  const load = useCallback(async () => {
    const [q, r] = await Promise.all([getQuartos(), getReservas()])
    setQuartos(q.filter((q) => q.ativo))
    setReservas(r)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const monthStart = startOfMonth(refMonth)
  const monthEnd = endOfMonth(refMonth)
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd })

  // Group reservas by quarto_id for quick lookup
  const reservasByQuarto = useMemo(() => {
    const map = new Map<number, Reserva[]>()
    for (const r of reservas) {
      if (r.quarto_id == null) continue
      if (!map.has(r.quarto_id)) map.set(r.quarto_id, [])
      map.get(r.quarto_id)!.push(r)
    }
    return map
  }, [reservas])

  const today = format(new Date(), "yyyy-MM-dd")

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-8 max-w-7xl">

        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Button
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            onClick={() => router.push("/dashboard")}
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Voltar
          </Button>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-muted-foreground" />
            <h1 className="text-xl font-bold">Disponibilidade de Quartos</h1>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 cursor-pointer"
              onClick={() => setRefMonth(subMonths(refMonth, 1))}
              aria-label="Mês anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm font-semibold capitalize min-w-[140px] text-center">
              {format(refMonth, "MMMM yyyy", { locale: ptBR })}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 cursor-pointer"
              onClick={() => setRefMonth(addMonths(refMonth, 1))}
              aria-label="Próximo mês"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="ml-2 cursor-pointer text-xs"
              onClick={() => setRefMonth(new Date())}
            >
              Hoje
            </Button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 mb-4 text-xs text-muted-foreground">
          {(Object.entries(STATUS_RESERVA_LABEL) as [StatusReserva, string][]).map(([status, label]) => (
            <div key={status} className="flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-sm ${STATUS_DOT[status]}`} />
              {label}
            </div>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          </div>
        ) : quartos.length === 0 ? (
          <div className="text-center py-20 text-muted-foreground">
            Nenhum quarto ativo cadastrado.
          </div>
        ) : (
          <div className="lg-glass-panel rounded-2xl overflow-hidden">
            {/* Scrollable table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: `${60 + days.length * 44}px` }}>
                <thead>
                  <tr className="border-b border-border">
                    {/* Room column header */}
                    <th className="sticky left-0 z-10 bg-card text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[140px] border-r border-border">
                      Quarto
                    </th>
                    {/* Day headers */}
                    {days.map((day) => {
                      const dayStr = format(day, "yyyy-MM-dd")
                      const isToday = dayStr === today
                      const dow = format(day, "EEE", { locale: ptBR }).slice(0, 3)
                      const isSun = day.getDay() === 0
                      const isSat = day.getDay() === 6
                      return (
                        <th
                          key={dayStr}
                          className={`text-center px-1 py-2 text-[11px] font-medium min-w-[40px] ${
                            isToday
                              ? "bg-[var(--whatsapp-green)]/10 text-[var(--whatsapp-green)]"
                              : isSun || isSat
                                ? "text-muted-foreground/60"
                                : "text-muted-foreground"
                          }`}
                        >
                          <div className={`leading-none ${isToday ? "font-bold" : ""}`}>
                            {format(day, "d")}
                          </div>
                          <div className="text-[10px] capitalize opacity-70 mt-0.5">{dow}</div>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {quartos.map((quarto, qi) => {
                    const quartoReservas = reservasByQuarto.get(quarto.id) ?? []
                    return (
                      <tr
                        key={quarto.id}
                        className={`border-b border-border last:border-0 ${qi % 2 === 0 ? "" : "bg-muted/10"}`}
                      >
                        {/* Room label */}
                        <td className="sticky left-0 z-10 bg-card px-4 py-2 border-r border-border">
                          {qi % 2 === 1 && <div className="absolute inset-0 bg-muted/10 pointer-events-none" />}
                          <p className="text-sm font-medium truncate">{quarto.nome}</p>
                          <p className="text-[10px] text-muted-foreground capitalize">{quarto.tipo}</p>
                        </td>
                        {/* Day cells */}
                        {days.map((day) => {
                          const dayStr = format(day, "yyyy-MM-dd")
                          const isToday = dayStr === today

                          // Find reservas that cover this day
                          const activeReservas = quartoReservas.filter(
                            (r) => r.status !== "cancelada" && reservaOverlapsDay(r, day)
                          )
                          const cancelledReservas = quartoReservas.filter(
                            (r) => r.status === "cancelada" && reservaOverlapsDay(r, day)
                          )
                          const displayed = activeReservas.length > 0 ? activeReservas : cancelledReservas
                          const reserva = displayed[0] ?? null

                          const checkIn = reserva && isCheckInDay(reserva, day)
                          const checkOut = reserva && isCheckOutDay(reserva, day)

                          return (
                            <td
                              key={dayStr}
                              className={`text-center px-0.5 py-1 relative ${
                                isToday ? "bg-[var(--whatsapp-green)]/5" : ""
                              }`}
                            >
                              {reserva ? (
                                <button
                                  type="button"
                                  title={`${reserva.nome_hospede || "Reserva"} — ${STATUS_RESERVA_LABEL[reserva.status]}`}
                                  className={`w-full h-7 rounded text-[10px] font-medium cursor-pointer transition-opacity hover:opacity-80 ${STATUS_BG[reserva.status]} ${
                                    checkIn ? "rounded-l-full" : ""
                                  } ${checkOut ? "rounded-r-full" : ""}`}
                                  onClick={() => setSelectedReserva(reserva)}
                                >
                                  {checkIn ? (
                                    <span className="px-1 truncate block text-center leading-7">
                                      {(reserva.nome_hospede || "").split(" ")[0]}
                                    </span>
                                  ) : (
                                    <span className="opacity-0 select-none">·</span>
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  title="Nova reserva"
                                  className="w-full h-7 rounded hover:bg-muted/60 transition-colors cursor-pointer group flex items-center justify-center"
                                  onClick={() => setNewReservaData({ quartoId: quarto.id, checkIn: dayStr })}
                                >
                                  <Plus className="h-3 w-3 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
                                </button>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Ocupacao summary for month */}
        {!loading && quartos.length > 0 && (
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <SummaryCard
              label="Reservas no mês"
              value={reservas.filter((r) => {
                const m = format(refMonth, "yyyy-MM")
                return r.check_in.startsWith(m) || r.check_out.startsWith(m)
              }).length.toString()}
            />
            <SummaryCard
              label="Check-ins no mês"
              value={reservas.filter((r) => r.check_in.startsWith(format(refMonth, "yyyy-MM")) && r.status !== "cancelada").length.toString()}
            />
            <SummaryCard
              label="Check-outs no mês"
              value={reservas.filter((r) => r.check_out.startsWith(format(refMonth, "yyyy-MM")) && r.status !== "cancelada").length.toString()}
            />
            <SummaryCard
              label="Quartos ativos"
              value={quartos.length.toString()}
            />
          </div>
        )}
      </div>

      {selectedReserva && (
        <ReservaPopup
          reserva={selectedReserva}
          onClose={() => setSelectedReserva(null)}
        />
      )}

      {newReservaData && (
        <ReservaModal
          quartos={quartos}
          prefilledQuartoId={newReservaData.quartoId}
          prefilledCheckIn={newReservaData.checkIn}
          onClose={() => setNewReservaData(null)}
          onSaved={() => { setNewReservaData(null); load() }}
        />
      )}
    </div>
  )
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="lg-glass-panel rounded-xl px-4 py-3">
      <p className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wide">{label}</p>
      <p className="text-2xl font-bold mt-0.5">{value}</p>
    </div>
  )
}
