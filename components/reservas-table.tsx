"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Plus, Search, X, ChevronDown, ChevronUp, BedDouble, Phone, Calendar,
  Users, DollarSign, CheckCircle, XCircle, Clock, Pencil, Trash2,
  MessageSquare, Filter, Hotel, Sun, RefreshCw, Lock, Unlock, PlusCircle,
  LogIn, CreditCard,
} from "lucide-react"
import {
  getReservas, getQuartos, addReserva, updateReserva, deleteReserva, addPagamento,
  getPagamentosByReserva, updatePagamento,
  getDayUses, addDayUse, updateDayUse, deleteDayUse,
  searchHospedes, getTarifaVigente,
  type Reserva, type Quarto, type DayUse, type Hospede, type Pagamento, type PagamentoInput,
  STATUS_RESERVA_LABEL, STATUS_RESERVA_COLOR, PAGAMENTO_METODO_LABEL,
  PAGAMENTO_TIPO_LABEL, PAGAMENTO_STATUS_LABEL,
  type StatusReserva, type PagamentoMetodo, type PagamentoStatus, type PagamentoTipo,
} from "@/lib/supabase"
import { formatCurrencyBRL, generateNumReserva } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { useRealtimeRefresh } from "@/hooks/use-realtime"
import { useUserRole } from "@/lib/user-role-context"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"

// ─── Helpers ─────────────────────────────────────────────────────────────────

function calcNumNoites(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0
  const a = new Date(checkIn + "T00:00:00")
  const b = new Date(checkOut + "T00:00:00")
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000))
}

function statusBadgeClass(status: StatusReserva): string {
  const map: Record<StatusReserva, string> = {
    pendente: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
    confirmada: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    check_in: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    check_out: "bg-gray-100 text-gray-600 dark:bg-gray-800/50 dark:text-gray-400",
    cancelada: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  }
  return map[status] ?? ""
}

// ─── Hospede Search Autocomplete ──────────────────────────────────────────────

function HospedeSearchInput({
  value,
  onChange,
  onSelect,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  onSelect: (h: Hospede) => void
  placeholder?: string
}) {
  const [results, setResults] = useState<Hospede[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (!value.trim() || value.length < 2) {
      setResults([])
      setOpen(false)
      return
    }
    setLoading(true)
    timerRef.current = setTimeout(async () => {
      const hits = await searchHospedes(value)
      setResults(hits)
      setOpen(hits.length > 0)
      setLoading(false)
    }, 250)
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [value])

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  return (
    <div ref={wrapRef} className="relative">
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "Nome ou telefone do hóspede..."}
        autoComplete="off"
      />
      {open && results.length > 0 && (
        <div className="absolute z-50 mt-1 w-full lg-glass-panel rounded-xl overflow-hidden py-1 shadow-xl">
          {results.map((h) => (
            <button
              key={h.id}
              type="button"
              className="w-full text-left px-4 py-2.5 hover:bg-muted/60 transition-colors cursor-pointer"
              onMouseDown={() => {
                onSelect(h)
                setOpen(false)
                setResults([])
              }}
            >
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-[var(--whatsapp-green)]/15 flex items-center justify-center flex-shrink-0">
                  <span className="text-[var(--whatsapp-green)] font-bold text-[10px]">
                    {(h.nome ?? "?").slice(0, 1).toUpperCase()}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{h.nome ?? "—"}</p>
                  {h.telefone && (
                    <p className="text-xs text-muted-foreground truncate">{h.telefone}</p>
                  )}
                </div>
                {h.trava && (
                  <Lock className="h-3 w-3 text-[var(--accent-orange)] flex-shrink-0 ml-auto" />
                )}
              </div>
            </button>
          ))}
        </div>
      )}
      {loading && (
        <div className="absolute right-3 top-1/2 -translate-y-1/2">
          <div className="h-3.5 w-3.5 animate-spin rounded-full border-b-2 border-muted-foreground" />
        </div>
      )}
    </div>
  )
}

// ─── Pagamento Row (inline edit inside ReservaModal) ─────────────────────────

function PagamentoRow({
  pagamento,
  onSaved,
}: {
  pagamento: Pagamento
  onSaved: (updated: Pagamento) => void
}) {
  const [status, setStatus] = useState<PagamentoStatus>(pagamento.status)
  const [metodo, setMetodo] = useState<PagamentoMetodo | "">(pagamento.metodo ?? "pix")
  const [dataPag, setDataPag] = useState(pagamento.data_pagamento)
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  const isDirty =
    status !== pagamento.status ||
    metodo !== (pagamento.metodo ?? "") ||
    dataPag !== pagamento.data_pagamento

  const handleSave = async () => {
    setSaving(true)
    const updates: Partial<PagamentoInput> = {
      status,
      metodo: (metodo || null) as PagamentoMetodo | null,
      data_pagamento: dataPag,
    }
    const { success, error } = await updatePagamento(pagamento.id, updates)
    setSaving(false)
    if (success) {
      toast({ title: "Pagamento atualizado" })
      onSaved({ ...pagamento, ...updates })
    } else {
      toast({ title: "Erro", description: error, variant: "destructive" })
    }
  }

  const markPago = async () => {
    const today = new Date().toISOString().slice(0, 10)
    setSaving(true)
    const updates: Partial<PagamentoInput> = {
      status: "pago",
      metodo: (metodo || "pix") as PagamentoMetodo,
      data_pagamento: today,
    }
    const { success, error } = await updatePagamento(pagamento.id, updates)
    setSaving(false)
    if (success) {
      setStatus("pago")
      setDataPag(today)
      toast({ title: "Pagamento confirmado!" })
      onSaved({ ...pagamento, ...updates })
    } else {
      toast({ title: "Erro", description: error, variant: "destructive" })
    }
  }

  const statusColors: Record<PagamentoStatus, string> = {
    pendente: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
    pago: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    cancelado: "bg-gray-100 text-gray-600 dark:bg-gray-800/50 dark:text-gray-400",
    estornado: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  }

  return (
    <div className="rounded-xl border border-border p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate">{PAGAMENTO_TIPO_LABEL[pagamento.tipo as PagamentoTipo] ?? pagamento.tipo}</p>
          <p className="text-base font-bold">{formatCurrencyBRL(pagamento.valor)}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[status]}`}>
            {PAGAMENTO_STATUS_LABEL[status]}
          </span>
          {status === "pendente" && (
            <button
              type="button"
              onClick={markPago}
              disabled={saving}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--whatsapp-green)]/10 hover:bg-[var(--whatsapp-green)]/20 text-[var(--whatsapp-green)] text-xs font-semibold transition-colors cursor-pointer"
            >
              <CheckCircle className="h-3.5 w-3.5" />
              Pago
            </button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-1">
          <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as PagamentoStatus)}
            className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {(Object.entries(PAGAMENTO_STATUS_LABEL) as [PagamentoStatus, string][]).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Data</label>
          <Input type="date" value={dataPag} onChange={(e) => setDataPag(e.target.value)} className="h-8 text-xs" />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Método</label>
          <select
            value={metodo}
            onChange={(e) => setMetodo(e.target.value as PagamentoMetodo)}
            className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">—</option>
            {(Object.entries(PAGAMENTO_METODO_LABEL) as [PagamentoMetodo, string][]).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
      </div>
      {isDirty && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-3 py-1 rounded-lg bg-muted hover:bg-muted/80 text-xs font-semibold cursor-pointer transition-colors"
          >
            {saving ? "Salvando..." : "Salvar alterações"}
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Add/Edit Reserva Modal ───────────────────────────────────────────────────

export function ReservaModal({
  reserva, quartos, onClose, onSaved, prefilledHospede,
  prefilledQuartoId, prefilledCheckIn, prefilledValorDiaria,
}: {
  reserva?: Reserva | null
  quartos: Quarto[]
  onClose: () => void
  onSaved: () => void
  prefilledHospede?: Hospede | null
  prefilledQuartoId?: number
  prefilledCheckIn?: string
  prefilledValorDiaria?: number
}) {
  const [hospedeQuery, setHospedeQuery] = useState(reserva?.nome_hospede ?? prefilledHospede?.nome ?? "")
  const [hospedeId, setHospedeId] = useState<number | null>(reserva?.hospede_id ?? prefilledHospede?.id ?? null)
  const [nomeHospede, setNomeHospede] = useState(reserva?.nome_hospede ?? prefilledHospede?.nome ?? "")
  const [telefone, setTelefone] = useState(reserva?.telefone_hospede ?? prefilledHospede?.telefone ?? "")
  const [quartoId, setQuartoId] = useState<number | "">(reserva?.quarto_id ?? prefilledQuartoId ?? "")
  const [checkIn, setCheckIn] = useState(reserva?.check_in ?? prefilledCheckIn ?? new Date().toISOString().slice(0, 10))
  const [checkOut, setCheckOut] = useState(reserva?.check_out ?? "")
  const [numPessoas, setNumPessoas] = useState(reserva?.num_pessoas ?? 1)
  const [valorDiaria, setValorDiaria] = useState(reserva?.valor_diaria ?? prefilledValorDiaria ?? 0)
  const [status, setStatus] = useState<StatusReserva>(reserva?.status ?? "pendente")
  const [pixConfirmado, setPixConfirmado] = useState(reserva?.pix_confirmado ?? false)
  const [observacoes, setObservacoes] = useState(reserva?.observacoes ?? "")
  const [saving, setSaving] = useState(false)
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([])
  const { toast } = useToast()

  // Load linked payments when editing
  useEffect(() => {
    if (!reserva) return
    getPagamentosByReserva(reserva.id).then(setPagamentos)
  }, [reserva])

  const noites = checkIn && checkOut ? calcNumNoites(checkIn, checkOut) : 0
  const valorTotal = valorDiaria * noites
  const valorEntrada = Math.ceil(valorTotal * 0.5)
  const valorRestante = valorTotal - valorEntrada

  // Auto-fill daily rate from active tariff when room or check-in date changes (new reservations only)
  useEffect(() => {
    if (reserva) return
    if (!quartoId || !checkIn) return
    getTarifaVigente(quartoId as number, checkIn).then((tarifa) => {
      if (tarifa) setValorDiaria(tarifa.valor_diaria)
    })
  }, [quartoId, checkIn, reserva])

  // Auto-adjust checkOut to at least 1 day after checkIn
  useEffect(() => {
    if (!checkIn) return
    if (!checkOut || checkOut <= checkIn) {
      const next = new Date(checkIn + "T00:00:00")
      next.setDate(next.getDate() + 1)
      setCheckOut(next.toISOString().slice(0, 10))
    }
  }, [checkIn])

  const handleSelectHospede = (h: Hospede) => {
    setHospedeId(h.id)
    setNomeHospede(h.nome ?? "")
    setHospedeQuery(h.nome ?? "")
    setTelefone(h.telefone ?? "")
  }

  const handleSave = async () => {
    const name = nomeHospede.trim() || hospedeQuery.trim()
    if (!name) return toast({ title: "Nome obrigatório", variant: "destructive" })
    if (!quartoId) return toast({ title: "Selecione o quarto", variant: "destructive" })
    if (!checkIn || !checkOut) return toast({ title: "Datas obrigatórias", variant: "destructive" })
    if (noites < 1) return toast({ title: "Check-out deve ser após check-in", variant: "destructive" })
    setSaving(true)

    const quarto = quartos.find((q) => q.id === quartoId)
    const payload = {
      nome_hospede: name,
      telefone_hospede: telefone.trim() || null,
      hospede_id: hospedeId,
      quarto_id: quartoId as number,
      quarto_nome: quarto?.nome ?? null,
      check_in: checkIn,
      check_out: checkOut,
      num_noites: noites,
      num_pessoas: numPessoas,
      valor_diaria: valorDiaria,
      valor_total: valorTotal,
      valor_entrada: valorEntrada,
      valor_restante: valorRestante,
      status,
      pix_confirmado: pixConfirmado,
      observacoes: observacoes.trim() || null,
      trava: false,
    }

    try {
      if (reserva) {
        const { success, error } = await updateReserva(reserva.id, payload)
        if (!success) throw new Error(error)
        toast({ title: "Reserva atualizada" })
      } else {
        const num_reserva = generateNumReserva()
        const { success, error, reserva: newReserva } = await addReserva({ ...payload, num_reserva })
        if (!success) throw new Error(error)
        if (newReserva && valorTotal > 0) {
          const today = new Date().toISOString().slice(0, 10)
          await Promise.all([
            addPagamento({
              hospede_id: hospedeId,
              reserva_id: newReserva.id,
              nome: name,
              telefone: telefone.trim() || null,
              tipo: "entrada_reserva",
              valor: valorEntrada,
              status: "pendente",
              data_pagamento: today,
              num_reserva,
            }),
            addPagamento({
              hospede_id: hospedeId,
              reserva_id: newReserva.id,
              nome: name,
              telefone: telefone.trim() || null,
              tipo: "saldo_reserva",
              valor: valorRestante,
              status: "pendente",
              data_pagamento: checkIn,
              num_reserva,
              observacoes: "Pagar no check-in",
            }),
          ])
        }
        toast({ title: "Reserva criada!", description: `Nº ${num_reserva}` })
      }
      onSaved()
      onClose()
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  // Lock body scroll while modal is open
  useEffect(() => {
    document.body.style.overflow = "hidden"
    return () => { document.body.style.overflow = "" }
  }, [])

  // Keyboard: Esc closes
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && !saving) onClose() }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [onClose, saving])

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div className="relative z-10 w-full max-w-lg lg-glass-panel rounded-2xl flex flex-col max-h-[calc(100vh-2rem)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <Hotel className="h-5 w-5 text-[var(--whatsapp-green)]" />
            <h3 className="text-lg font-semibold">{reserva ? "Editar Reserva" : "Nova Reserva"}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Hospede search (key UX: WhatsApp guests come first) */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Hóspede *
              <span className="ml-1.5 font-normal normal-case text-muted-foreground/70">— buscar pelo nome ou WhatsApp</span>
            </label>
            <HospedeSearchInput
              value={hospedeQuery}
              onChange={(v) => {
                setHospedeQuery(v)
                setNomeHospede(v)
                // Reset link if user types something different
                setHospedeId(null)
              }}
              onSelect={handleSelectHospede}
            />
            {hospedeId && (
              <p className="text-xs text-[var(--whatsapp-green)] flex items-center gap-1">
                <CheckCircle className="h-3 w-3" />
                Hóspede vinculado · WhatsApp: {telefone || "—"}
              </p>
            )}
          </div>

          {/* Phone — editable even when linked */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">WhatsApp</label>
            <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="+55 31..." />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Quarto *</label>
            <select
              value={quartoId}
              onChange={(e) => {
                const id = Number(e.target.value)
                setQuartoId(id || "")
              }}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Selecione o quarto...</option>
              {quartos.filter((q) => q.ativo).map((q) => (
                <option key={q.id} value={q.id}>{q.nome} ({q.tipo} · {q.capacidade} pessoas)</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Check-in *</label>
              <Input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Check-out *</label>
              <Input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} min={checkIn} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nº de Pessoas</label>
              <Input type="number" min={1} value={numPessoas} onChange={(e) => setNumPessoas(Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Valor da Diária (R$)</label>
              <Input type="number" min={0} step="0.01" value={valorDiaria} onChange={(e) => setValorDiaria(Number(e.target.value))} />
            </div>
          </div>

          {noites > 0 && (
            <div className="rounded-xl overflow-hidden border border-border text-sm">
              <div className="bg-muted/40 px-3 py-2 flex justify-between items-center border-b border-border">
                <span className="text-muted-foreground">{noites} noite{noites > 1 ? "s" : ""} × {formatCurrencyBRL(valorDiaria)}</span>
                <span className="font-bold text-base">{formatCurrencyBRL(valorTotal)}</span>
              </div>
              <div className="divide-y divide-border">
                <div className="flex items-center justify-between px-3 py-2.5 bg-orange-500/5">
                  <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400">
                    <CreditCard className="h-3.5 w-3.5" />
                    <span className="font-medium">Sinal 50% — pagar agora via PIX</span>
                  </div>
                  <span className="font-semibold text-orange-600 dark:text-orange-400">{formatCurrencyBRL(valorEntrada)}</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 bg-blue-500/5">
                  <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
                    <LogIn className="h-3.5 w-3.5" />
                    <span className="font-medium">Saldo 50% — pagar no check-in</span>
                  </div>
                  <span className="font-semibold text-blue-600 dark:text-blue-400">{formatCurrencyBRL(valorRestante)}</span>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as StatusReserva)} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
                {(Object.entries(STATUS_RESERVA_LABEL) as [StatusReserva, string][]).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">PIX Confirmado</label>
              <div className="flex items-center gap-2 h-9">
                <button
                  type="button"
                  onClick={() => setPixConfirmado(!pixConfirmado)}
                  className={`w-10 h-6 rounded-full transition-colors ${pixConfirmado ? "bg-[var(--whatsapp-green)]" : "bg-muted-foreground/30"} relative cursor-pointer`}
                >
                  <div className={`absolute top-0.5 ${pixConfirmado ? "left-[18px]" : "left-0.5"} w-5 h-5 rounded-full bg-white shadow transition-all`} />
                </button>
                <span className="text-sm">{pixConfirmado ? "Confirmado" : "Pendente"}</span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Observações</label>
            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="w-full min-h-[72px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring"
              placeholder="Pedidos especiais, anotações..."
            />
          </div>

          {reserva && pagamentos.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Pagamentos</label>
              </div>
              {pagamentos.map((pag) => (
                <PagamentoRow
                  key={pag.id}
                  pagamento={pag}
                  onSaved={(updated) => setPagamentos((prev) => prev.map((p) => p.id === updated.id ? updated : p))}
                />
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            className="text-white hover:opacity-90"
            style={{ backgroundColor: "var(--whatsapp-green)" }}
          >
            {saving ? "Salvando..." : reserva ? "Salvar" : "Criar Reserva"}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─── Day Use Modal ────────────────────────────────────────────────────────────

function DayUseModal({ dayUse, onClose, onSaved }: { dayUse?: DayUse | null; onClose: () => void; onSaved: () => void }) {
  const [nome, setNome] = useState(dayUse?.nome ?? "")
  const [telefone, setTelefone] = useState(dayUse?.telefone ?? "")
  const [data, setData] = useState(dayUse?.data ?? new Date().toISOString().slice(0, 10))
  const [numPessoas, setNumPessoas] = useState(dayUse?.num_pessoas ?? 1)
  const [valorTotal, setValorTotal] = useState(dayUse?.valor_total ?? 0)
  const [metodo, setMetodo] = useState<PagamentoMetodo | "">(dayUse?.metodo ?? "pix")
  const [status, setStatus] = useState(dayUse?.status ?? "pago")
  const [observacoes, setObservacoes] = useState(dayUse?.observacoes ?? "")
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  const handleSave = async () => {
    if (!nome.trim()) return toast({ title: "Nome obrigatório", variant: "destructive" })
    setSaving(true)
    const payload = {
      hospede_id: null,
      nome: nome.trim(),
      telefone: telefone.trim() || null,
      data,
      num_pessoas: numPessoas,
      valor_total: valorTotal,
      metodo: metodo as PagamentoMetodo || null,
      status: status as any,
      observacoes: observacoes.trim() || null,
    }
    try {
      if (dayUse) {
        const { success, error } = await updateDayUse(dayUse.id, payload)
        if (!success) throw new Error(error)
        toast({ title: "Day use atualizado" })
      } else {
        const { success, error } = await addDayUse(payload as any)
        if (!success) throw new Error(error)
        toast({ title: "Day use registrado!" })
      }
      onSaved()
      onClose()
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div className="relative z-10 w-full max-w-md lg-glass-panel rounded-2xl flex flex-col max-h-[calc(100vh-2rem)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <Sun className="h-5 w-5 text-[var(--accent-teal)]" />
            <h3 className="text-lg font-semibold">{dayUse ? "Editar Day Use" : "Novo Day Use"}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2 sm:col-span-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nome *</label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">WhatsApp</label>
              <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="+55..." />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Data</label>
              <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nº Pessoas</label>
              <Input type="number" min={1} value={numPessoas} onChange={(e) => setNumPessoas(Number(e.target.value))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Valor Total (R$)</label>
              <Input type="number" min={0} step="0.01" value={valorTotal} onChange={(e) => setValorTotal(Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Pagamento</label>
              <select value={metodo} onChange={(e) => setMetodo(e.target.value as PagamentoMetodo)} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
                {(Object.entries(PAGAMENTO_METODO_LABEL) as [PagamentoMetodo, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as any)} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="pago">Pago</option>
              <option value="pendente">Pendente</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Observações</label>
            <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} className="w-full min-h-[56px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? "Salvando..." : dayUse ? "Salvar" : "Registrar"}</Button>
        </div>
      </div>
    </div>
  )
}

// ─── Check-in Modal ──────────────────────────────────────────────────────────

function CheckInModal({
  reserva,
  onClose,
  onSaved,
}: {
  reserva: Reserva
  onClose: () => void
  onSaved: () => void
}) {
  const [metodo, setMetodo] = useState<PagamentoMetodo>("pix")
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  const handleConfirm = async () => {
    setSaving(true)
    try {
      const { success, error } = await updateReserva(reserva.id, { status: "check_in" })
      if (!success) throw new Error(error)

      const pagamentos = await getPagamentosByReserva(reserva.id)
      const saldo = pagamentos.find((p) => p.tipo === "saldo_reserva")
      const today = new Date().toISOString().slice(0, 10)
      if (saldo) {
        await updatePagamento(saldo.id, { status: "pago", metodo, data_pagamento: today })
      } else {
        await addPagamento({
          hospede_id: reserva.hospede_id,
          reserva_id: reserva.id,
          nome: reserva.nome_hospede,
          telefone: reserva.telefone_hospede,
          tipo: "saldo_reserva",
          metodo,
          valor: reserva.valor_restante,
          status: "pago",
          data_pagamento: today,
          num_reserva: reserva.num_reserva,
        })
      }

      toast({ title: "Check-in realizado!", description: `${reserva.nome_hospede} · ${reserva.quarto_nome}` })
      onSaved()
      onClose()
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && !saving) onClose() }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [onClose, saving])

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div className="relative z-10 w-full max-w-sm lg-glass-panel rounded-2xl flex flex-col max-h-[calc(100vh-2rem)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <LogIn className="h-5 w-5 text-blue-500" />
            <h3 className="text-lg font-semibold">Fazer Check-in</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="bg-muted/40 rounded-xl p-4 space-y-1">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold">{reserva.nome_hospede}</p>
                <p className="text-sm text-muted-foreground">{reserva.quarto_nome}</p>
              </div>
              <span className="text-xs text-muted-foreground">{reserva.num_reserva}</span>
            </div>
            <p className="text-xs text-muted-foreground">{reserva.check_in} → {reserva.check_out} · {reserva.num_noites} noite{reserva.num_noites !== 1 ? "s" : ""}</p>
          </div>

          <div className="rounded-xl overflow-hidden border border-blue-500/20 text-sm">
            <div className="bg-blue-500/8 px-4 py-2 border-b border-blue-500/20">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Pagamento no check-in</p>
            </div>
            <div className="px-4 py-3 space-y-1.5">
              <div className="flex justify-between text-muted-foreground">
                <span>Total da estadia</span>
                <span className="font-medium">{formatCurrencyBRL(reserva.valor_total)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Sinal já pago (50%)</span>
                <span className="text-green-600 dark:text-green-400">− {formatCurrencyBRL(reserva.valor_entrada)}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-1 border-t border-border">
                <span>Saldo a cobrar</span>
                <span className="text-blue-600 dark:text-blue-400">{formatCurrencyBRL(reserva.valor_restante)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Forma de pagamento</label>
            <select
              value={metodo}
              onChange={(e) => setMetodo(e.target.value as PagamentoMetodo)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {(Object.entries(PAGAMENTO_METODO_LABEL) as [PagamentoMetodo, string][]).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button
            onClick={handleConfirm}
            disabled={saving}
            className="text-white hover:opacity-90"
            style={{ backgroundColor: "var(--accent-teal, #0d9488)" }}
          >
            {saving ? "Processando..." : "Confirmar Check-in"}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─── Reserva Row ─────────────────────────────────────────────────────────────

function ReservaRow({
  reserva, quartos, onEdit, onDelete, onChat, onCheckin, isAdmin,
}: {
  reserva: Reserva
  quartos: Quarto[]
  onEdit: (r: Reserva) => void
  onDelete: (r: Reserva) => void
  onChat: (telefone: string) => void
  onCheckin: (r: Reserva) => void
  isAdmin: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const statusClass = statusBadgeClass(reserva.status)

  return (
    <>
      <tr
        className={`border-b border-border hover:bg-muted/30 transition-colors cursor-pointer ${expanded ? "bg-muted/20" : ""}`}
        onClick={() => setExpanded(!expanded)}
      >
        {/* Hóspede */}
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-[var(--whatsapp-green)]/15 flex items-center justify-center flex-shrink-0">
              <span className="text-[var(--whatsapp-green)] font-bold text-xs">
                {(reserva.nome_hospede ?? "?").slice(0, 1).toUpperCase()}
              </span>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <p className="font-medium text-sm leading-tight">{reserva.nome_hospede ?? "Sem nome"}</p>
                {reserva.trava && (
                  <span title="Conversa travada — aguardando ação"><Lock className="h-3 w-3 text-[var(--accent-orange)] flex-shrink-0" /></span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{reserva.num_reserva}</p>
            </div>
          </div>
        </td>
        {/* Quarto */}
        <td className="px-4 py-3 hidden sm:table-cell">
          <span className="text-sm font-medium">{reserva.quarto_nome ?? "—"}</span>
        </td>
        {/* Período */}
        <td className="px-4 py-3 hidden md:table-cell">
          <div className="text-xs text-muted-foreground">
            <div>{reserva.check_in} → {reserva.check_out}</div>
            <div className="text-muted-foreground/70">{reserva.num_noites}n · {reserva.num_pessoas}p</div>
          </div>
        </td>
        {/* Valor */}
        <td className="px-4 py-3 hidden lg:table-cell">
          {isAdmin && (
            <div className="text-sm">
              <div className="font-semibold">{formatCurrencyBRL(reserva.valor_total)}</div>
              <div className={`text-xs ${reserva.pix_confirmado ? "text-green-600 dark:text-green-400" : "text-orange-600 dark:text-orange-400"}`}>
                {reserva.pix_confirmado ? "PIX OK" : "PIX pendente"}
              </div>
            </div>
          )}
        </td>
        {/* Status */}
        <td className="px-4 py-3">
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusClass}`}>
            {STATUS_RESERVA_LABEL[reserva.status]}
          </span>
        </td>
        {/* Ações */}
        <td className="px-4 py-3 text-right">
          <div className="flex items-center justify-end gap-1">
            {reserva.status === "confirmada" && (
              <button
                onClick={(e) => { e.stopPropagation(); onCheckin(reserva) }}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 cursor-pointer text-blue-600 dark:text-blue-400 text-xs font-medium transition-colors"
                title="Fazer Check-in"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Check-in</span>
              </button>
            )}
            {reserva.telefone_hospede && (
              <button
                onClick={(e) => { e.stopPropagation(); onChat(reserva.telefone_hospede!) }}
                className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground hover:text-[var(--whatsapp-green)]"
                title="Abrir chat WhatsApp"
              >
                <MessageSquare className="h-4 w-4" />
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onEdit(reserva) }}
              className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground"
              title="Editar"
            >
              <Pencil className="h-4 w-4" />
            </button>
            {isAdmin && (
              <button
                onClick={(e) => { e.stopPropagation(); onDelete(reserva) }}
                className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-red-500 hover:text-red-600"
                title="Apagar"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground ml-1" /> : <ChevronDown className="h-4 w-4 text-muted-foreground ml-1" />}
          </div>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-muted/10 border-b border-border">
          <td colSpan={6} className="px-4 py-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-sm">
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Quarto</p>
                <p>{reserva.quarto_nome ?? "—"}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Check-in</p>
                <p>{reserva.check_in}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Check-out</p>
                <p>{reserva.check_out}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Pessoas</p>
                <p>{reserva.num_pessoas}</p>
              </div>
              {isAdmin && (
                <>
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Valor Total</p>
                    <p className="font-semibold">{formatCurrencyBRL(reserva.valor_total)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Entrada 50%</p>
                    <p>{formatCurrencyBRL(reserva.valor_entrada)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Saldo</p>
                    <p>{formatCurrencyBRL(reserva.valor_restante)}</p>
                  </div>
                </>
              )}
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">WhatsApp</p>
                {reserva.telefone_hospede ? (
                  <button
                    onClick={() => onChat(reserva.telefone_hospede!)}
                    className="flex items-center gap-1 text-[var(--whatsapp-green)] hover:underline cursor-pointer text-xs"
                  >
                    <MessageSquare className="h-3 w-3" />
                    {reserva.telefone_hospede}
                  </button>
                ) : (
                  <p className="text-muted-foreground">—</p>
                )}
              </div>
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">PIX</p>
                <span className={`inline-flex items-center gap-1 text-xs font-medium ${reserva.pix_confirmado ? "text-green-600 dark:text-green-400" : "text-orange-600 dark:text-orange-400"}`}>
                  {reserva.pix_confirmado ? <CheckCircle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                  {reserva.pix_confirmado ? "PIX confirmado" : "PIX pendente"}
                </span>
              </div>
              {reserva.trava && (
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Atenção</p>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-orange)]">
                    <Lock className="h-3 w-3" /> Conversa travada
                  </span>
                </div>
              )}
              {reserva.observacoes && (
                <div className="col-span-2 sm:col-span-3 lg:col-span-4">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Observações</p>
                  <p className="text-muted-foreground">{reserva.observacoes}</p>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function ReservasTable({
  onDataChange,
  prefilledHospede,
  onPrefilledConsumed,
}: {
  onDataChange?: () => void
  prefilledHospede?: Hospede | null
  onPrefilledConsumed?: () => void
}) {
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [dayUses, setDayUses] = useState<DayUse[]>([])
  const [quartos, setQuartos] = useState<Quarto[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusReserva | "all">("all")
  const [tab, setTab] = useState<"reservas" | "day_use">("reservas")
  const [showReservaModal, setShowReservaModal] = useState(false)
  const [showDayUseModal, setShowDayUseModal] = useState(false)
  const [editingReserva, setEditingReserva] = useState<Reserva | null>(null)
  const [editingDayUse, setEditingDayUse] = useState<DayUse | null>(null)
  const [checkingInReserva, setCheckingInReserva] = useState<Reserva | null>(null)
  const { toast } = useToast()
  const { isAdmin } = useUserRole()
  const router = useRouter()

  // When a hospede is passed from the guest table, open the new-reserva modal pre-filled
  useEffect(() => {
    if (prefilledHospede) {
      setShowReservaModal(true)
      onPrefilledConsumed?.()
    }
  }, [prefilledHospede, onPrefilledConsumed])

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [r, d, q] = await Promise.all([getReservas(), getDayUses(), getQuartos()])
      setReservas(r)
      setDayUses(d)
      setQuartos(q)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])
  useRealtimeRefresh("reservas", loadData, { debounceMs: 500 })
  useRealtimeRefresh("day_use", loadData, { debounceMs: 500 })

  const handleDelete = async (reserva: Reserva) => {
    if (!confirm(`Apagar reserva ${reserva.num_reserva} de ${reserva.nome_hospede}?`)) return
    const { success, error } = await deleteReserva(reserva.id)
    if (success) {
      toast({ title: "Reserva removida" })
      loadData()
      onDataChange?.()
    } else {
      toast({ title: "Erro", description: error, variant: "destructive" })
    }
  }

  const handleDeleteDayUse = async (d: DayUse) => {
    if (!confirm(`Apagar day use de ${d.nome}?`)) return
    const { success, error } = await deleteDayUse(d.id)
    if (success) {
      toast({ title: "Removido" })
      loadData()
      onDataChange?.()
    } else {
      toast({ title: "Erro", description: error, variant: "destructive" })
    }
  }

  const handleChat = (telefone: string) => {
    router.push(`/dashboard/chat?phone=${telefone}`)
  }

  const filteredReservas = reservas.filter((r) => {
    const q = search.toLowerCase()
    const matchSearch = !q ||
      (r.nome_hospede ?? "").toLowerCase().includes(q) ||
      (r.num_reserva ?? "").toLowerCase().includes(q) ||
      (r.quarto_nome ?? "").toLowerCase().includes(q) ||
      (r.telefone_hospede ?? "").includes(q)
    const matchStatus = statusFilter === "all" || r.status === statusFilter
    return matchSearch && matchStatus
  })

  const filteredDayUses = dayUses.filter((d) => {
    const q = search.toLowerCase()
    return !q || (d.nome ?? "").toLowerCase().includes(q) || (d.telefone ?? "").includes(q)
  })

  // Quick stats for header
  const reservasAtivas = reservas.filter((r) => r.status === "confirmada" || r.status === "check_in").length
  const travaCount = reservas.filter((r) => r.trava).length

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-col gap-3">
            {/* Row 1: title + count + action buttons */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base sm:text-lg">
                  {tab === "reservas" ? "Hospedagens" : "Day Use"}
                </span>
                <span className="text-sm font-normal text-muted-foreground">
                  {tab === "reservas"
                    ? `${filteredReservas.length} reserva${filteredReservas.length !== 1 ? "s" : ""}`
                    : `${filteredDayUses.length} registro${filteredDayUses.length !== 1 ? "s" : ""}`}
                </span>
                {travaCount > 0 && tab === "reservas" && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--accent-orange)]/10 text-[var(--accent-orange)] border border-[var(--accent-orange)]/20">
                    <Lock className="h-2.5 w-2.5" />
                    {travaCount} travada{travaCount !== 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Button
                  size="sm"
                  className="text-white flex items-center gap-1 sm:gap-2 cursor-pointer px-2 sm:px-3 hover:opacity-90"
                  style={{ backgroundColor: "var(--whatsapp-green)" }}
                  onClick={() => tab === "reservas" ? setShowReservaModal(true) : setShowDayUseModal(true)}
                >
                  <PlusCircle className="h-4 w-4" />
                  <span className="hidden sm:inline">{tab === "reservas" ? "Nova Reserva" : "Novo Day Use"}</span>
                </Button>
              </div>
            </div>

            {/* Row 2: tab switcher + search + filter */}
            <div className="flex flex-col gap-3">
              {/* Tab switcher */}
              <div className="flex items-center gap-3 border-b border-border pb-0">
                <button
                  onClick={() => setTab("reservas")}
                  className={`pb-2 border-b-2 text-sm font-medium transition-colors cursor-pointer ${
                    tab === "reservas"
                      ? "border-[var(--whatsapp-green)] text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Hotel className="inline h-4 w-4 mr-1.5" />
                  Hospedagens ({reservas.length})
                </button>
                <button
                  onClick={() => setTab("day_use")}
                  className={`pb-2 border-b-2 text-sm font-medium transition-colors cursor-pointer ${
                    tab === "day_use"
                      ? "border-[var(--accent-teal)] text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Sun className="inline h-4 w-4 mr-1.5" />
                  Day Use ({dayUses.length})
                </button>
              </div>

              {/* Search + filter row */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                  <Input
                    className="pl-9"
                    placeholder={tab === "reservas" ? "Buscar por hóspede, quarto, nº reserva..." : "Buscar day use..."}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button
                      onClick={() => setSearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground cursor-pointer hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {tab === "reservas" && (
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  >
                    <option value="all">Todos os status</option>
                    {(Object.entries(STATUS_RESERVA_LABEL) as [StatusReserva, string][]).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </CardTitle>
        </CardHeader>

        <CardContent>
          {tab === "reservas" && (
            <div className="rounded-md border border-border overflow-hidden">
              {loading ? (
                <div className="flex items-center justify-center py-12 text-muted-foreground">
                  <RefreshCw className="h-5 w-5 animate-spin mr-2" />
                  Carregando...
                </div>
              ) : filteredReservas.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Hotel className="h-12 w-12 mb-3 opacity-20" />
                  <p className="text-sm">
                    {search || statusFilter !== "all" ? "Nenhuma reserva encontrada" : "Nenhuma reserva cadastrada ainda"}
                  </p>
                  {!search && statusFilter === "all" && (
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => setShowReservaModal(true)}>
                      <Plus className="h-4 w-4 mr-1" />
                      Criar primeira reserva
                    </Button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-border bg-muted/30 text-left">
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Hóspede</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden sm:table-cell">Quarto</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell">Período</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden lg:table-cell">Valor</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredReservas.map((r) => (
                        <ReservaRow
                          key={r.id}
                          reserva={r}
                          quartos={quartos}
                          onEdit={(r) => { setEditingReserva(r); setShowReservaModal(true) }}
                          onDelete={handleDelete}
                          onChat={handleChat}
                          onCheckin={(r) => setCheckingInReserva(r)}
                          isAdmin={isAdmin}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "day_use" && (
            <div className="rounded-md border border-border overflow-hidden">
              {loading ? (
                <div className="flex items-center justify-center py-12 text-muted-foreground">
                  <RefreshCw className="h-5 w-5 animate-spin mr-2" />
                  Carregando...
                </div>
              ) : filteredDayUses.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Sun className="h-12 w-12 mb-3 opacity-20" />
                  <p className="text-sm">{search ? "Nenhum day use encontrado" : "Nenhum day use registrado"}</p>
                  {!search && (
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => setShowDayUseModal(true)}>
                      <Plus className="h-4 w-4 mr-1" />
                      Registrar day use
                    </Button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-border bg-muted/30 text-left">
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nome</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden sm:table-cell">Data</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden sm:table-cell">Pessoas</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Valor</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</th>
                        <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDayUses.map((d) => (
                        <tr key={d.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-[var(--accent-teal)]/15 flex items-center justify-center flex-shrink-0">
                                <span className="text-[var(--accent-teal)] font-bold text-xs">
                                  {(d.nome ?? "?").slice(0, 1).toUpperCase()}
                                </span>
                              </div>
                              <div>
                                <p className="font-medium text-sm">{d.nome ?? "—"}</p>
                                {d.telefone && <p className="text-xs text-muted-foreground">{d.telefone}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 hidden sm:table-cell text-sm text-muted-foreground">{d.data}</td>
                          <td className="px-4 py-3 hidden sm:table-cell text-sm">{d.num_pessoas}</td>
                          <td className="px-4 py-3">
                            {isAdmin ? (
                              <span className="font-semibold text-sm">{formatCurrencyBRL(d.valor_total)}</span>
                            ) : (
                              <span className="text-muted-foreground text-xs">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                              d.status === "pago"
                                ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                : d.status === "pendente"
                                  ? "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400"
                                  : "bg-gray-100 text-gray-600 dark:bg-gray-800/50 dark:text-gray-400"
                            }`}>
                              {d.status === "pago" ? "Pago" : d.status === "pendente" ? "Pendente" : "Cancelado"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {d.telefone && (
                                <button
                                  onClick={() => handleChat(d.telefone!)}
                                  className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground hover:text-[var(--whatsapp-green)]"
                                  title="Chat"
                                >
                                  <MessageSquare className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                onClick={() => { setEditingDayUse(d); setShowDayUseModal(true) }}
                                className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground"
                                title="Editar"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              {isAdmin && (
                                <button
                                  onClick={() => handleDeleteDayUse(d)}
                                  className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-red-500 hover:text-red-600"
                                  title="Apagar"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {showReservaModal && (
        <ReservaModal
          reserva={editingReserva}
          quartos={quartos}
          prefilledHospede={editingReserva ? null : prefilledHospede}
          onClose={() => { setShowReservaModal(false); setEditingReserva(null) }}
          onSaved={() => { loadData(); onDataChange?.() }}
        />
      )}
      {showDayUseModal && (
        <DayUseModal
          dayUse={editingDayUse}
          onClose={() => { setShowDayUseModal(false); setEditingDayUse(null) }}
          onSaved={() => { loadData(); onDataChange?.() }}
        />
      )}
      {checkingInReserva && (
        <CheckInModal
          reserva={checkingInReserva}
          onClose={() => setCheckingInReserva(null)}
          onSaved={() => { loadData(); onDataChange?.() }}
        />
      )}
    </>
  )
}
