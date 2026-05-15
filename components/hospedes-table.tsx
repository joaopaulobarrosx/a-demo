"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  ChevronLeft, ChevronRight, Lock, Unlock, Search, PlusCircle, Phone,
  MessageCircle, Eye, X, Tag, Trash2, BedDouble, Plus, Filter,
  CalendarDays, Hotel, NotebookPen, Loader2, CheckCircle, XCircle, Clock, Star,
} from "lucide-react"
import {
  getHospedes, updateHospedeStatus, updateHospedeField, addHospede, deleteHospede,
  getReservasByHospede, getReservas, getDayUses, getQuartos,
  STATUS_RESERVA_LABEL, STATUS_RESERVA_COLOR,
  type Hospede, type Reserva, type DayUse, type Quarto,
} from "@/lib/supabase"
import { ReservaModal } from "@/components/reservas-table"
import { formatCurrencyBRL } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { useRealtimeRefresh } from "@/hooks/use-realtime"
import { useUserRole } from "@/lib/user-role-context"
import { InlineEditField } from "@/components/ui/inline-edit-field"

const ITEMS_PER_PAGE = 10

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatBRPhoneVisual(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 11)
  if (digits.length === 0) return ""
  if (digits.length <= 2) return `(${digits}`
  const ddd = digits.slice(0, 2)
  const rest = digits.slice(2)
  if (rest.length <= 4) return `(${ddd}) ${rest}`
  if (rest.length <= 8) return `(${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`
  return `(${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`
}

function toBackendPhone(visual: string): string {
  const digits = visual.replace(/\D/g, "")
  if (digits.length === 10 || digits.length === 11) return `55${digits}`
  return digits
}

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw
    if (Array.isArray(arr)) return arr.filter(Boolean)
  } catch {}
  return raw.split(",").map((t) => t.trim()).filter(Boolean)
}

function formatPhone(tel: string | null): string {
  if (!tel) return "—"
  const d = tel.replace(/\D/g, "")
  if (d.startsWith("55") && d.length >= 12) {
    const local = d.slice(2)
    const ddd = local.slice(0, 2)
    const num = local.slice(2)
    if (num.length === 9) return `(${ddd}) ${num.slice(0, 5)}-${num.slice(5)}`
    if (num.length === 8) return `(${ddd}) ${num.slice(0, 4)}-${num.slice(4)}`
  }
  return tel
}

function formatDateBR(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso + (iso.length === 10 ? "T12:00:00" : ""))
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })
}

// ─── Filter Bar ───────────────────────────────────────────────────────────────

type FilterKind = "trava" | "tag" | "origem"
interface ActiveFilter { id: string; kind: FilterKind; value: string; label: string }

function FilterPopover({
  tags,
  origens,
  onPick,
}: {
  tags: string[]
  origens: string[]
  onPick: (kind: FilterKind, value: string, label: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<"root" | "tags" | "origens">("root")
  const trigRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  useEffect(() => {
    if (!open) { setStage("root"); return }
    const r = trigRef.current?.getBoundingClientRect()
    if (r) setPos({ top: r.bottom + 6, left: r.left })
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (popRef.current?.contains(e.target as Node) || trigRef.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  if (typeof window === "undefined") return null

  return (
    <>
      <Button ref={trigRef} variant="outline" size="sm" onClick={() => setOpen((v) => !v)} className="h-9 cursor-pointer gap-1.5">
        <Plus className="h-3.5 w-3.5" />
        Filtro
      </Button>
      {open && pos && createPortal(
        <div ref={popRef} style={{ top: pos.top, left: pos.left }} className="fixed z-[100] min-w-[200px] max-h-[300px] overflow-y-auto lg-glass-panel rounded-xl overflow-hidden">
          {stage === "root" && (
            <div className="py-1">
              <div className="px-3 py-2 text-[10px] uppercase font-semibold tracking-wider text-muted-foreground border-b border-border flex items-center gap-1.5">
                <Filter className="h-3 w-3" />Filtrar por
              </div>
              <button type="button" onClick={() => { onPick("trava", "false", "Status: Ativo"); setOpen(false) }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted cursor-pointer text-left">
                <Unlock className="h-3.5 w-3.5 text-muted-foreground" />Ativo
              </button>
              <button type="button" onClick={() => { onPick("trava", "true", "Status: Travado"); setOpen(false) }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted cursor-pointer text-left">
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />Travado
              </button>
              {tags.length > 0 && (
                <button type="button" onClick={() => setStage("tags")}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted cursor-pointer text-left">
                  <Tag className="h-3.5 w-3.5 text-muted-foreground" />Tag
                  <ChevronRight className="h-3 w-3 ml-auto text-muted-foreground" />
                </button>
              )}
              {origens.length > 0 && (
                <button type="button" onClick={() => setStage("origens")}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted cursor-pointer text-left">
                  <Hotel className="h-3.5 w-3.5 text-muted-foreground" />Origem
                  <ChevronRight className="h-3 w-3 ml-auto text-muted-foreground" />
                </button>
              )}
            </div>
          )}
          {stage === "tags" && (
            <div className="py-1">
              <div className="px-3 py-2 text-[10px] uppercase font-semibold tracking-wider text-muted-foreground border-b border-border flex items-center gap-1.5">
                <button type="button" onClick={() => setStage("root")} className="flex items-center gap-1 hover:text-foreground cursor-pointer">
                  <ChevronLeft className="h-3 w-3" />
                </button>Tag
              </div>
              {tags.map((tag) => (
                <button key={tag} type="button" onClick={() => { onPick("tag", tag, `Tag: ${tag}`); setOpen(false) }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted cursor-pointer text-left">
                  {tag}
                </button>
              ))}
            </div>
          )}
          {stage === "origens" && (
            <div className="py-1">
              <div className="px-3 py-2 text-[10px] uppercase font-semibold tracking-wider text-muted-foreground border-b border-border flex items-center gap-1.5">
                <button type="button" onClick={() => setStage("root")} className="flex items-center gap-1 hover:text-foreground cursor-pointer">
                  <ChevronLeft className="h-3 w-3" />
                </button>Origem
              </div>
              {origens.map((o) => (
                <button key={o} type="button" onClick={() => { onPick("origem", o, `Origem: ${o}`); setOpen(false) }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted cursor-pointer text-left capitalize">
                  {o}
                </button>
              ))}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  )
}

function matchesFilters(h: Hospede, filters: ActiveFilter[]): boolean {
  if (filters.length === 0) return true
  const byKind = new Map<FilterKind, ActiveFilter[]>()
  for (const f of filters) {
    if (!byKind.has(f.kind)) byKind.set(f.kind, [])
    byKind.get(f.kind)!.push(f)
  }
  for (const [kind, list] of byKind) {
    const ok = list.some((f) => {
      if (kind === "trava") return Boolean(h.trava) === (f.value === "true")
      if (kind === "tag") {
        const arr = parseTags(h.tags)
        return arr.includes(f.value)
      }
      if (kind === "origem") return h.origem === f.value
      return false
    })
    if (!ok) return false
  }
  return true
}

// ─── Add Hospede Modal ────────────────────────────────────────────────────────

function AddHospedeModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: (h: Hospede) => void }) {
  const [form, setForm] = useState({ nome: "", telefone: "", email: "", cpf: "", origem: "direto", notas: "" })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [onClose])

  const handleSubmit = async () => {
    const errs: Record<string, string> = {}
    if (!form.nome.trim()) errs.nome = "Campo obrigatório"
    const rawDigits = form.telefone.replace(/\D/g, "")
    if (!rawDigits) errs.telefone = "Campo obrigatório"
    else if (rawDigits.length < 10 || rawDigits.length > 11) errs.telefone = "Telefone inválido — DDD + número (10 ou 11 dígitos)"
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    const backendPhone = toBackendPhone(form.telefone)
    const res = await addHospede({
      nome: form.nome.trim(),
      telefone: backendPhone,
      email: form.email.trim() || null,
      cpf: form.cpf.trim() || null,
      origem: form.origem || "direto",
      notas: form.notas.trim() || null,
    })
    setSaving(false)
    if (!res.success) {
      toast({ title: "Erro", description: res.error, variant: "destructive" })
      return
    }
    toast({ title: "Cliente cadastrado" })
    onSuccess({ id: res.id!, nome: form.nome.trim(), telefone: backendPhone, trava: false, interessado: false, tags: null, chat_fixed: false, chat_last_read_id: null, notas: form.notas || null, email: form.email || null, cpf: form.cpf || null, origem: form.origem, created_at: new Date().toISOString() })
    onClose()
  }

  const inp = (field: string) =>
    `h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:outline-none focus:ring-1 placeholder:text-muted-foreground ${errors[field] ? "border-red-500 focus:ring-red-500" : "border-input focus:ring-ring"}`
  const lbl = "block text-sm font-medium mb-1"

  if (typeof document === "undefined") return null
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center" onClick={() => !saving && onClose()}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div className="lg-glass-panel relative z-10 w-full max-w-lg mx-4 rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="lg-glass-row flex items-center justify-between px-6 py-4 relative z-[1]">
          <div className="flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-[var(--whatsapp-green)]" />
            <h2 className="text-lg font-semibold">Novo Cliente</h2>
          </div>
          <button className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => !saving && onClose()}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="lg-glass-divider relative z-[1]" />
        <div className="px-6 py-5 space-y-4 max-h-[70vh] overflow-y-auto relative z-[1]">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={lbl}>Nome <span className="text-red-500">*</span></label>
              <input className={inp("nome")} placeholder="Nome completo" value={form.nome}
                onChange={(e) => { setForm((f) => ({ ...f, nome: e.target.value })); setErrors((v) => ({ ...v, nome: "" })) }} />
              {errors.nome && <p className="text-xs text-red-500 mt-1">{errors.nome}</p>}
            </div>
            <div>
              <label className={lbl}>Telefone <span className="text-red-500">*</span></label>
              <input className={inp("telefone")} placeholder="(31) 99999-9999" inputMode="numeric" value={form.telefone}
                onChange={(e) => {
                  setForm((f) => ({ ...f, telefone: formatBRPhoneVisual(e.target.value) }))
                  setErrors((v) => ({ ...v, telefone: "" }))
                }} />
              {errors.telefone && <p className="text-xs text-red-500 mt-1">{errors.telefone}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={lbl}>E-mail</label>
              <input className={inp("email")} placeholder="email@exemplo.com" type="email" value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div>
              <label className={lbl}>Origem</label>
              <select className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                value={form.origem} onChange={(e) => setForm((f) => ({ ...f, origem: e.target.value }))}>
                <option value="whatsapp">WhatsApp</option>
                <option value="site">Site</option>
                <option value="direto">Direto</option>
                <option value="indicacao">Indicação</option>
                <option value="outros">Outros</option>
              </select>
            </div>
          </div>
          <div>
            <label className={lbl}>Observações</label>
            <textarea className="h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none placeholder:text-muted-foreground"
              placeholder="Notas internas sobre o cliente..." value={form.notas}
              onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))} />
          </div>
        </div>
        <div className="lg-glass-divider relative z-[1]" />
        <div className="px-6 py-4 flex items-center justify-end gap-2 relative z-[1]">
          <Button variant="outline" onClick={() => !saving && onClose()} disabled={saving} className="cursor-pointer">Cancelar</Button>
          <Button onClick={handleSubmit} disabled={saving}
            className="text-white cursor-pointer" style={{ backgroundColor: "var(--whatsapp-green)" }}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlusCircle className="h-4 w-4" />}
            <span className="ml-1">Cadastrar</span>
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// ─── Hospede Details Modal ────────────────────────────────────────────────────

function HospedeDetailsModal({
  hospede,
  onClose,
  onUpdate,
  onDelete,
  onNewReserva,
}: {
  hospede: Hospede
  onClose: () => void
  onUpdate: (id: number, fields: Partial<Hospede>) => void
  onDelete: (id: number) => void
  onNewReserva: (h: Hospede) => void
}) {
  const router = useRouter()
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [loadingReservas, setLoadingReservas] = useState(true)
  const [notas, setNotas] = useState(hospede.notas ?? "")
  const [savingNotas, setSavingNotas] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showNewReserva, setShowNewReserva] = useState(false)
  const [quartos, setQuartos] = useState<Quarto[]>([])
  const { toast } = useToast()

  const loadReservas = useCallback(() => {
    setLoadingReservas(true)
    getReservasByHospede(hospede.id)
      .then(setReservas)
      .finally(() => setLoadingReservas(false))
  }, [hospede.id])

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape" && !showNewReserva) onClose() }
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [onClose, showNewReserva])

  useEffect(() => { loadReservas() }, [loadReservas])

  useEffect(() => { getQuartos().then(setQuartos) }, [])

  const saveNotas = async () => {
    setSavingNotas(true)
    await updateHospedeField(hospede.id, { notas: notas.trim() || null })
    setSavingNotas(false)
    onUpdate(hospede.id, { notas: notas.trim() || null })
    toast({ title: "Notas salvas" })
  }

  const toggleTrava = async () => {
    const next = !hospede.trava
    await updateHospedeStatus(hospede.id, next)
    onUpdate(hospede.id, { trava: next })
    toast({ title: next ? "Conversa travada" : "Conversa destravada" })
  }

  const handleDelete = async () => {
    const res = await deleteHospede(hospede.id, hospede.telefone)
    if (!res.success) { toast({ title: "Erro", description: res.error, variant: "destructive" }); return }
    toast({ title: "Hóspede removido" })
    onDelete(hospede.id)
    onClose()
  }

  const proxReserva = reservas.find((r) => r.status === "confirmada" || r.status === "pendente" || r.status === "check_in")

  if (typeof document === "undefined") return null
  return (
    <>
    {createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div className="lg-glass-panel relative z-10 w-full max-w-2xl mx-4 rounded-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="lg-glass-row flex items-center justify-between px-6 py-4 relative z-[1] shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-[var(--accent-teal)]/20 flex items-center justify-center shrink-0">
              <span className="text-sm font-bold text-[var(--accent-teal)]">
                {(hospede.nome || "?")[0].toUpperCase()}
              </span>
            </div>
            <div>
              <h2 className="font-semibold text-base leading-tight">{hospede.nome || "Sem nome"}</h2>
              <p className="text-xs text-muted-foreground">{formatPhone(hospede.telefone)}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {hospede.telefone && (
              <Button variant="outline" size="sm" className="h-8 w-8 p-0 cursor-pointer"
                title="Abrir chat" onClick={() => { router.push(`/dashboard/chat?phone=${hospede.telefone}`); onClose() }}>
                <MessageCircle className="h-4 w-4 text-[var(--whatsapp-green)]" />
              </Button>
            )}
            <Button variant="outline" size="sm" className="h-8 w-8 p-0 cursor-pointer"
              title={hospede.trava ? "Destravar conversa" : "Travar conversa"} onClick={toggleTrava}>
              {hospede.trava ? <Lock className="h-4 w-4 text-[var(--accent-orange)]" /> : <Unlock className="h-4 w-4 text-muted-foreground" />}
            </Button>
            <Button variant="outline" size="sm" className="h-8 cursor-pointer gap-1 text-xs"
              style={{ color: "var(--whatsapp-green)", borderColor: "var(--whatsapp-green)" }}
              onClick={() => setShowNewReserva(true)}>
              <BedDouble className="h-3.5 w-3.5" />Nova Reserva
            </Button>
            <button className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground" onClick={onClose}>
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="lg-glass-divider relative z-[1] shrink-0" />

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-6 relative z-[1]">
          {/* Info chips */}
          <div className="flex flex-wrap gap-2">
            {hospede.email && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-border bg-muted/40">
                {hospede.email}
              </span>
            )}
            {hospede.origem && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-border bg-muted/40 capitalize">
                {hospede.origem}
              </span>
            )}
            {parseTags(hospede.tags).map((tag) => (
              <span key={tag} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border border-[var(--accent-teal)]/30 bg-[var(--accent-teal)]/10 text-[var(--accent-teal)]">
                <Tag className="h-3 w-3" />{tag}
              </span>
            ))}
            {hospede.trava && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border border-[var(--accent-orange)]/30 bg-[var(--accent-orange)]/10 text-[var(--accent-orange)]">
                <Lock className="h-3 w-3" />Travado
              </span>
            )}
          </div>

          {/* Resumo próxima reserva */}
          {proxReserva && (
            <div className="rounded-xl border border-[var(--whatsapp-green)]/25 bg-[var(--whatsapp-green)]/8 px-4 py-3">
              <p className="text-xs font-semibold text-[var(--whatsapp-green)] mb-1 flex items-center gap-1.5">
                <BedDouble className="h-3.5 w-3.5" />Próxima Reserva
              </p>
              <p className="text-sm font-medium">{proxReserva.quarto_nome || "Quarto"} · {proxReserva.num_reserva}</p>
              <p className="text-xs text-muted-foreground">
                {formatDateBR(proxReserva.check_in)} → {formatDateBR(proxReserva.check_out)} · {proxReserva.num_noites} noite{proxReserva.num_noites !== 1 ? "s" : ""}
              </p>
            </div>
          )}

          {/* Reservas list */}
          <div>
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              Histórico de Reservas
              {!loadingReservas && (
                <span className="text-xs text-muted-foreground font-normal">({reservas.length})</span>
              )}
            </h3>
            {loadingReservas ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                <Loader2 className="h-4 w-4 animate-spin" />Carregando...
              </div>
            ) : reservas.length === 0 ? (
              <p className="text-sm text-muted-foreground py-3">Nenhuma reserva encontrada.</p>
            ) : (
              <div className="space-y-2">
                {reservas.map((r) => (
                  <div key={r.id} className="rounded-lg border border-border bg-muted/20 px-4 py-3">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-medium">{r.quarto_nome || "Quarto"}</span>
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full"
                        style={{ color: STATUS_RESERVA_COLOR[r.status], backgroundColor: `${STATUS_RESERVA_COLOR[r.status]}20` }}>
                        {STATUS_RESERVA_LABEL[r.status]}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span>{formatDateBR(r.check_in)} → {formatDateBR(r.check_out)}</span>
                      <span>·</span>
                      <span>{r.num_noites} noite{r.num_noites !== 1 ? "s" : ""}</span>
                      <span>·</span>
                      <span>{formatCurrencyBRL(r.valor_total)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground/60 mt-0.5">{r.num_reserva}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notas */}
          <div>
            <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
              <NotebookPen className="h-4 w-4 text-muted-foreground" />Notas Internas
            </h3>
            <textarea
              className="w-full h-24 rounded-lg border border-input bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none placeholder:text-muted-foreground"
              placeholder="Anotações sobre este hóspede..."
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
            />
            <div className="flex justify-end mt-1.5">
              <Button size="sm" variant="outline" onClick={saveNotas} disabled={savingNotas} className="cursor-pointer h-7 text-xs">
                {savingNotas ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Salvar notas"}
              </Button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="lg-glass-divider relative z-[1] shrink-0" />
        <div className="px-6 py-4 flex items-center justify-between relative z-[1] shrink-0">
          <Button variant="outline" size="sm" className="text-red-500 border-red-300 hover:bg-red-50 dark:hover:bg-red-950/20 cursor-pointer h-8 gap-1"
            onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-3.5 w-3.5" />Excluir Hóspede
          </Button>
          <Button variant="outline" onClick={onClose} className="cursor-pointer">Fechar</Button>
        </div>
      </div>

      {confirmDelete && (
        <AlertDialog open>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir hóspede?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta ação removerá <strong>{hospede.nome}</strong> e todo o histórico de chat. Reservas existentes serão mantidas (hospede_id = null).
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setConfirmDelete(false)}>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">Excluir</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>,
    document.body,
  )}
    {showNewReserva && createPortal(
      <ReservaModal
        quartos={quartos}
        prefilledHospede={hospede}
        onClose={() => setShowNewReserva(false)}
        onSaved={loadReservas}
      />,
      document.body,
    )}
    </>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function HospedesTable({
  onDataChange,
  onNewReserva,
  onViewAllReservas,
}: {
  onDataChange?: () => void
  onNewReserva?: (h: Hospede) => void
  onViewAllReservas?: () => void
} = {}) {
  const router = useRouter()
  const { toast } = useToast()
  const { isAdmin } = useUserRole()

  const [hospedes, setHospedes] = useState<Hospede[]>([])
  const [allReservas, setAllReservas] = useState<Reserva[]>([])
  const [allDayUses, setAllDayUses] = useState<DayUse[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([])
  const [currentPage, setCurrentPage] = useState(1)
  const [showAddModal, setShowAddModal] = useState(false)
  const [detailsHospede, setDetailsHospede] = useState<Hospede | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    const [hospedesData, reservasData, dayUsesData] = await Promise.all([
      getHospedes(), getReservas(), getDayUses(),
    ])
    setHospedes(hospedesData)
    setAllReservas(reservasData)
    setAllDayUses(dayUsesData)
    setLoading(false)
  }, [])

  useEffect(() => { loadAll() }, [loadAll])
  useRealtimeRefresh("hospedes", loadAll, { debounceMs: 400 })
  useRealtimeRefresh("reservas", loadAll, { debounceMs: 500 })
  useRealtimeRefresh("day_use", loadAll, { debounceMs: 500 })

  useEffect(() => { setCurrentPage(1) }, [searchQuery, activeFilters])

  const allTags = [...new Set(hospedes.flatMap((h) => parseTags(h.tags)))].sort()
  const allOrigens = [...new Set(hospedes.map((h) => h.origem).filter(Boolean) as string[])].sort()

  const filtered = hospedes.filter((h) => {
    if (!matchesFilters(h, activeFilters)) return false
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const matchNome = h.nome?.toLowerCase().includes(q) ?? false
      const matchTel = h.telefone?.toLowerCase().includes(q) ?? false
      const matchEmail = h.email?.toLowerCase().includes(q) ?? false
      if (!matchNome && !matchTel && !matchEmail) return false
    }
    return true
  })

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE))
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
  const pageItems = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE)

  const addFilter = (kind: FilterKind, value: string, label: string) => {
    if (activeFilters.some((f) => f.kind === kind && f.value === value)) return
    setActiveFilters((prev) => [...prev, { id: `${kind}-${value}-${Date.now()}`, kind, value, label }])
  }

  const removeFilter = (id: string) => setActiveFilters((prev) => prev.filter((f) => f.id !== id))

  const handleToggleTrava = async (h: Hospede) => {
    const next = !h.trava
    const ok = await updateHospedeStatus(h.id, next)
    if (ok) {
      setHospedes((prev) => prev.map((x) => x.id === h.id ? { ...x, trava: next } : x))
      toast({ title: next ? "Conversa travada" : "Conversa destravada" })
    } else {
      toast({ title: "Erro", description: "Não foi possível atualizar.", variant: "destructive" })
    }
  }

  const handleToggleInteressado = async (h: Hospede) => {
    const next = !h.interessado
    const ok = await updateHospedeField(h.id, { interessado: next })
    if (ok) {
      setHospedes((prev) => prev.map((x) => x.id === h.id ? { ...x, interessado: next } : x))
    }
  }

  const handleSaveNome = async (id: number, val: string | null) => {
    const ok = await updateHospedeField(id, { nome: val?.trim() || "" })
    if (ok) {
      setHospedes((prev) => prev.map((x) => x.id === id ? { ...x, nome: val?.trim() || "" } : x))
      toast({ title: "Nome atualizado" })
    }
    return ok ? null : "Erro ao salvar"
  }

  const handleUpdateHospede = (id: number, fields: Partial<Hospede>) => {
    setHospedes((prev) => prev.map((x) => x.id === id ? { ...x, ...fields } : x))
    onDataChange?.()
  }

  const handleDeleteHospede = (id: number) => {
    setHospedes((prev) => prev.filter((x) => x.id !== id))
    onDataChange?.()
  }

  const handleAddSuccess = (h: Hospede) => {
    setHospedes((prev) => [h, ...prev])
    onDataChange?.()
  }

  const lockedCount = hospedes.filter((h) => h.trava).length

  const reservasByHospede = new Map<number, Reserva[]>()
  for (const r of allReservas) {
    if (r.hospede_id == null) continue
    if (!reservasByHospede.has(r.hospede_id)) reservasByHospede.set(r.hospede_id, [])
    reservasByHospede.get(r.hospede_id)!.push(r)
  }
  const dayUsesByHospede = new Map<number, DayUse[]>()
  for (const d of allDayUses) {
    if (d.hospede_id == null) continue
    if (!dayUsesByHospede.has(d.hospede_id)) dayUsesByHospede.set(d.hospede_id, [])
    dayUsesByHospede.get(d.hospede_id)!.push(d)
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-col gap-3">
            {/* Row 1: title + buttons */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-base sm:text-lg">Clientes</span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                {onViewAllReservas && (
                  <Button size="sm" variant="outline"
                    className="flex items-center gap-1 sm:gap-2 cursor-pointer px-2 sm:px-3"
                    onClick={onViewAllReservas}>
                    <BedDouble className="h-4 w-4" />
                    <span className="hidden sm:inline">Reservas</span>
                  </Button>
                )}
                <Button size="sm"
                  className="text-white flex items-center gap-1 sm:gap-2 cursor-pointer px-2 sm:px-3"
                  style={{ backgroundColor: "var(--whatsapp-green)" }}
                  onClick={() => setShowAddModal(true)}>
                  <PlusCircle className="h-4 w-4" />
                  <span className="hidden sm:inline">Novo Cliente</span>
                </Button>
              </div>
            </div>

            {/* Row 2: search + filters + counters */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome, telefone ou e-mail…"
                  className="h-9 w-full pl-9 pr-8 rounded-md border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground"
                />
                {searchQuery && (
                  <button className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    onClick={() => setSearchQuery("")}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* active filter chips */}
              {activeFilters.map((f) => (
                <span key={f.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-[var(--accent-teal)]/40 bg-[var(--accent-teal)]/10 text-foreground">
                  {f.label}
                  <button type="button" onClick={() => removeFilter(f.id)} className="text-muted-foreground hover:text-foreground cursor-pointer ml-0.5">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}

              <FilterPopover tags={allTags} origens={allOrigens} onPick={addFilter} />

              {(activeFilters.length > 0 || searchQuery) && (
                <Button variant="outline" size="sm" onClick={() => { setActiveFilters([]); setSearchQuery("") }} className="cursor-pointer h-9">
                  <X className="h-3 w-3 mr-1" />Limpar
                </Button>
              )}

              <div className="flex items-center gap-3 h-9 ml-auto">
                <span className="text-xs text-muted-foreground font-medium whitespace-nowrap">
                  {filtered.length} hóspedes
                </span>
                {lockedCount > 0 && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-[var(--accent-orange)] whitespace-nowrap">
                    <Lock className="h-3 w-3" />
                    {lockedCount} travado{lockedCount !== 1 ? "s" : ""}
                  </span>
                )}
              </div>
            </div>
          </CardTitle>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />Carregando hóspedes...
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-md border overflow-x-auto overscroll-x-contain">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead className="hidden md:table-cell">Tags</TableHead>
                      <TableHead className="hidden sm:table-cell">Origem</TableHead>
                      <TableHead className="hidden sm:table-cell">Hospedagens</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                          {searchQuery || activeFilters.length > 0
                            ? "Nenhum cliente encontrado com esses filtros."
                            : "Nenhum cliente cadastrado ainda. Clientes são criados automaticamente via WhatsApp."}
                        </TableCell>
                      </TableRow>
                    ) : (
                      pageItems.map((h) => {
                        const hReservas = reservasByHospede.get(h.id) ?? []
                        const activeReservas = hReservas.filter((r) => ["confirmada", "check_in", "pendente"].includes(r.status))
                        const hDayUses = dayUsesByHospede.get(h.id) ?? []
                        const activeDayUses = hDayUses.filter((d) => d.status === "pago" || d.status === "pendente")
                        return (
                        <TableRow key={h.id}>
                          <TableCell className="font-medium max-w-[220px]">
                            <InlineEditField
                              value={h.nome}
                              clienteId={h.id}
                              onSave={handleSaveNome}
                              fallback="—"
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Phone className="h-3 w-3 text-muted-foreground/60 shrink-0" />
                              <span className="text-sm text-muted-foreground">{formatPhone(h.telefone)}</span>
                            </div>
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            <div className="flex flex-wrap gap-1">
                              {parseTags(h.tags).slice(0, 2).map((tag) => (
                                <span key={tag} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] border border-[var(--accent-teal)]/30 bg-[var(--accent-teal)]/10 text-[var(--accent-teal)]">
                                  {tag}
                                </span>
                              ))}
                              {parseTags(h.tags).length > 2 && (
                                <span className="text-[11px] text-muted-foreground">+{parseTags(h.tags).length - 2}</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <span className="text-sm text-muted-foreground capitalize">{h.origem || "—"}</span>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <div className="flex flex-wrap items-center gap-1">
                              {activeReservas.length > 0 ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-[var(--whatsapp-green)]/12 text-[var(--whatsapp-green)]">
                                  <BedDouble className="h-3 w-3" />{activeReservas.length} reserva{activeReservas.length !== 1 ? "s" : ""}
                                </span>
                              ) : hReservas.length > 0 ? (
                                <span className="text-[11px] text-muted-foreground">{hReservas.length} ant.</span>
                              ) : null}
                              {activeDayUses.length > 0 && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-[var(--accent-teal)]/12 text-[var(--accent-teal)]">
                                  Day Use
                                </span>
                              )}
                              {hReservas.length === 0 && hDayUses.length === 0 && (
                                <span className="text-xs text-muted-foreground/50">—</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {h.trava ? (
                              <span className="inline-flex items-center gap-1 text-sm text-[var(--accent-orange)]">
                                <Lock className="h-3 w-3" />Travado
                              </span>
                            ) : (
                              <span className="text-sm text-muted-foreground">Ativo</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                title={h.interessado ? "Remover interesse" : "Marcar como interessado"}
                                onClick={() => handleToggleInteressado(h)}
                                className="p-1.5 rounded cursor-pointer transition-colors hover:bg-muted"
                              >
                                <Star className={`h-3.5 w-3.5 ${h.interessado ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`} />
                              </button>
                              {h.telefone && (
                                <Button variant="outline" size="sm"
                                  className="h-8 w-8 p-0 cursor-pointer"
                                  title="Abrir chat"
                                  onClick={() => router.push(`/dashboard/chat?phone=${h.telefone}`)}>
                                  <MessageCircle className="h-3.5 w-3.5 text-[var(--whatsapp-green)]" />
                                </Button>
                              )}
                              <Button variant="outline" size="sm"
                                className="h-8 w-8 p-0 bg-[var(--accent-teal)]/8 text-[var(--accent-teal)] border-[var(--accent-teal)]/25 hover:bg-[var(--accent-teal)]/18 hover:border-[var(--accent-teal)]/45 cursor-pointer"
                                title="Ver detalhes"
                                onClick={() => setDetailsHospede(h)}>
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        )
                      })
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 py-4">
                <div className="text-xs sm:text-sm text-muted-foreground">
                  {filtered.length > 0 ? startIndex + 1 : 0}–{Math.min(startIndex + ITEMS_PER_PAGE, filtered.length)} de {filtered.length} hóspedes
                </div>
                <div className="flex items-center space-x-1 sm:space-x-2">
                  <Button variant="outline" size="sm" onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1} className="h-8 px-2 sm:px-3">
                    <ChevronLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">Anterior</span>
                  </Button>
                  <div className="flex items-center space-x-1">
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      let p: number
                      if (totalPages <= 5) p = i + 1
                      else if (currentPage <= 3) p = i + 1
                      else if (currentPage >= totalPages - 2) p = totalPages - 4 + i
                      else p = currentPage - 2 + i
                      return (
                        <Button key={p} variant={currentPage === p ? "default" : "outline"} size="sm"
                          onClick={() => setCurrentPage(p)} className="h-7 w-7 sm:h-8 sm:w-8 p-0 text-xs sm:text-sm">
                          {p}
                        </Button>
                      )
                    })}
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages} className="h-8 px-2 sm:px-3">
                    <span className="hidden sm:inline">Próximo</span>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {showAddModal && (
        <AddHospedeModal onClose={() => setShowAddModal(false)} onSuccess={handleAddSuccess} />
      )}

      {detailsHospede && (
        <HospedeDetailsModal
          hospede={detailsHospede}
          onClose={() => setDetailsHospede(null)}
          onUpdate={(id, fields) => {
            handleUpdateHospede(id, fields)
            setDetailsHospede((prev) => prev ? { ...prev, ...fields } : null)
          }}
          onDelete={handleDeleteHospede}
          onNewReserva={(h) => { onNewReserva?.(h) }}
        />
      )}
    </>
  )
}
