"use client"

import { useState, useEffect, useCallback } from "react"
import { createPortal } from "react-dom"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Plus, X, Pencil, Trash2, Copy, BedDouble, Users, Check,
  ChevronLeft, ChevronRight, CalendarDays,
} from "lucide-react"
import {
  getQuartos, addQuarto, updateQuarto, deleteQuarto,
  getTarifas, addTarifa, updateTarifa, deleteTarifa,
  getReservas,
  type Quarto, type Tarifa, type TipoQuarto, type TarifaTipo, type Reserva,
  TIPO_QUARTO_LABEL,
} from "@/lib/supabase"
import { formatCurrencyBRL } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { ReservaModal } from "@/components/reservas-table"

// ─── Constants ────────────────────────────────────────────────────────────────

const COMODIDADES_OPCOES = [
  "Ar condicionado", "Wi-Fi", "TV", "Frigobar", "Varanda", "Banheira",
  "Churrasqueira", "Cozinha", "Piscina privativa", "Vista para o lago",
  "Acessibilidade", "Pet friendly",
]

const DIAS_SEMANA = [
  { label: "Dom", value: 0 },
  { label: "Seg", value: 1 },
  { label: "Ter", value: 2 },
  { label: "Qua", value: 3 },
  { label: "Qui", value: 4 },
  { label: "Sex", value: 5 },
  { label: "Sáb", value: 6 },
]

const TIPO_TARIFA_LABEL: Record<TarifaTipo, string> = {
  padrao: "Padrão",
  semanal: "Semanal",
  periodo: "Período",
}

const TIPO_TARIFA_PRIORITY: Record<TarifaTipo, number> = {
  padrao: 0,
  semanal: 1,
  periodo: 2,
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function resolveTarifa(date: Date, tarifas: Tarifa[]): Tarifa | null {
  const dateStr = toDateStr(date)
  const dow = date.getDay()

  const applicable = tarifas.filter((t) => {
    if (!t.ativo) return false
    const tipo: TarifaTipo = (t.tipo as TarifaTipo) ?? "periodo"
    if (tipo === "padrao") return true
    if (tipo === "semanal") {
      if (!(t.dias_semana ?? []).includes(dow)) return false
      if (t.data_inicio && t.data_inicio > dateStr) return false
      if (t.data_fim && t.data_fim < dateStr) return false
      return true
    }
    return t.data_inicio <= dateStr && t.data_fim >= dateStr
  })

  if (!applicable.length) return null

  applicable.sort((a, b) => {
    const pa = TIPO_TARIFA_PRIORITY[(a.tipo as TarifaTipo) ?? "periodo"]
    const pb = TIPO_TARIFA_PRIORITY[(b.tipo as TarifaTipo) ?? "periodo"]
    return pb !== pa ? pb - pa : b.id - a.id
  })

  return applicable[0]
}


function tarifaDisplayName(t: Tarifa): string {
  if (t.nome) return t.nome
  const tipo: TarifaTipo = (t.tipo as TarifaTipo) ?? "periodo"
  if (tipo === "padrao") return "Taxa base"
  if (tipo === "semanal") {
    const dias = (t.dias_semana ?? [])
      .sort((a, b) => a - b)
      .map((d) => DIAS_SEMANA.find((x) => x.value === d)?.label ?? "")
      .filter(Boolean)
    return dias.length ? dias.join(", ") : "Semanal"
  }
  return t.descricao ?? `${t.data_inicio} → ${t.data_fim}`
}

function tarifaTypeColor(tipo: TarifaTipo | null): string {
  const t = tipo ?? "periodo"
  if (t === "padrao") return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
  if (t === "semanal") return "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
  return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
}

function tarifaCellBg(tipo: TarifaTipo | null): string {
  const t = tipo ?? "periodo"
  if (t === "padrao") return "bg-slate-100 dark:bg-slate-800/40"
  if (t === "semanal") return "bg-violet-100 dark:bg-violet-950/40"
  return "bg-emerald-100 dark:bg-emerald-950/40"
}

// ─── Quarto Modal ─────────────────────────────────────────────────────────────

function QuartoModal({ quarto, onClose, onSaved }: { quarto?: Quarto | null; onClose: () => void; onSaved: () => void }) {
  const [nome, setNome] = useState(quarto?.nome ?? "")
  const [tipo, setTipo] = useState<TipoQuarto>(quarto?.tipo ?? "casal")
  const [capacidade, setCapacidade] = useState(quarto?.capacidade ?? 2)
  const [camasCasal, setCamasCasal] = useState(quarto?.camas_casal ?? 1)
  const [camasSolteiro, setCamasSolteiro] = useState(quarto?.camas_solteiro ?? 0)
  const [descricao, setDescricao] = useState(quarto?.descricao ?? "")
  const [comodidades, setComodidades] = useState<string[]>(quarto?.comodidades ?? [])
  const [ativo, setAtivo] = useState(quarto?.ativo ?? true)
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  const toggleComodidade = (c: string) => {
    setComodidades((prev) => prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c])
  }

  const handleSave = async () => {
    if (!nome.trim()) return toast({ title: "Nome obrigatório", variant: "destructive" })
    setSaving(true)
    const payload = { nome: nome.trim(), tipo, capacidade, camas_casal: camasCasal, camas_solteiro: camasSolteiro, descricao: descricao.trim() || null, comodidades, ativo }
    try {
      if (quarto) {
        const { success, error } = await updateQuarto(quarto.id, payload)
        if (!success) throw new Error(error)
        toast({ title: "Quarto atualizado" })
      } else {
        const { success, error } = await addQuarto(payload)
        if (!success) throw new Error(error)
        toast({ title: "Quarto criado!" })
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
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-8 overflow-y-auto" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div className="relative z-10 w-full max-w-lg lg-glass-panel rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h3 className="text-lg font-semibold">{quarto ? "Editar Quarto" : "Novo Quarto"}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nome do Quarto *</label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Chalé Família, Suíte Lago..." />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tipo</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoQuarto)} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
                {(Object.entries(TIPO_QUARTO_LABEL) as [TipoQuarto, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Capacidade (pessoas)</label>
              <Input type="number" min={1} value={capacidade} onChange={(e) => setCapacidade(Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Camas de Casal</label>
              <Input type="number" min={0} value={camasCasal} onChange={(e) => setCamasCasal(Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Camas de Solteiro</label>
              <Input type="number" min={0} value={camasSolteiro} onChange={(e) => setCamasSolteiro(Number(e.target.value))} />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Descrição</label>
            <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} className="w-full min-h-[72px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring" placeholder="Descrição do quarto..." />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Comodidades</label>
            <div className="flex flex-wrap gap-2">
              {COMODIDADES_OPCOES.map((c) => (
                <button key={c} type="button" onClick={() => toggleComodidade(c)} className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${comodidades.includes(c) ? "border-[var(--whatsapp-green)] bg-[var(--whatsapp-green)]/10 text-[var(--whatsapp-green)]" : "border-border text-muted-foreground hover:border-foreground/30"}`}>
                  {comodidades.includes(c) && <Check className="inline h-3 w-3 mr-1" />}{c}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setAtivo(!ativo)} className={`w-10 h-6 rounded-full transition-colors ${ativo ? "bg-[var(--whatsapp-green)]" : "bg-muted-foreground/30"} relative cursor-pointer`}>
              <div className={`absolute top-0.5 ${ativo ? "left-[18px]" : "left-0.5"} w-5 h-5 rounded-full bg-white shadow transition-all`} />
            </button>
            <span className="text-sm">{ativo ? "Quarto ativo (disponível)" : "Quarto inativo"}</span>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-border">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? "Salvando..." : quarto ? "Salvar" : "Criar Quarto"}</Button>
        </div>
      </div>
    </div>
  )
}

// ─── Tarifa Modal ─────────────────────────────────────────────────────────────

function TarifaModal({
  tarifa, quartos, preselectedQuartoId, onClose, onSaved,
}: {
  tarifa?: Tarifa | null
  quartos: Quarto[]
  preselectedQuartoId?: number
  onClose: () => void
  onSaved: () => void
}) {
  const existingTipo = (tarifa?.tipo as TarifaTipo) ?? "periodo"
  const [quartoId, setQuartoId] = useState<number | "">(tarifa?.quarto_id ?? preselectedQuartoId ?? "")
  const [tipo, setTipo] = useState<TarifaTipo>(existingTipo)
  const [nome, setNome] = useState(tarifa?.nome ?? "")
  const [valorStr, setValorStr] = useState(tarifa?.valor_diaria != null ? String(tarifa.valor_diaria) : "")
  const [diasSemana, setDiasSemana] = useState<number[]>(tarifa?.dias_semana ?? [])
  const [hasBounds, setHasBounds] = useState(
    existingTipo === "semanal" && !!tarifa?.data_inicio && tarifa.data_inicio !== "2000-01-01"
  )
  const [dataInicio, setDataInicio] = useState(
    tarifa?.data_inicio && tarifa.data_inicio !== "2000-01-01" ? tarifa.data_inicio : new Date().toISOString().slice(0, 10)
  )
  const [dataFim, setDataFim] = useState(
    tarifa?.data_fim && tarifa.data_fim !== "2099-12-31" ? tarifa.data_fim : ""
  )
  const [ativo, setAtivo] = useState(tarifa?.ativo ?? true)
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  const toggleDia = (d: number) =>
    setDiasSemana((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b))

  const handleSave = async () => {
    if (!quartoId) return toast({ title: "Selecione o quarto", variant: "destructive" })
    const valor = parseFloat(valorStr.replace(",", "."))
    if (!valor || valor <= 0) return toast({ title: "Informe o valor da diária", variant: "destructive" })
    if (tipo === "semanal" && diasSemana.length === 0)
      return toast({ title: "Selecione pelo menos 1 dia da semana", variant: "destructive" })
    if (tipo === "periodo") {
      if (!dataInicio || !dataFim) return toast({ title: "Datas obrigatórias", variant: "destructive" })
      if (dataFim < dataInicio) return toast({ title: "Data fim deve ser após início", variant: "destructive" })
    }
    setSaving(true)

    const finalInicio = tipo === "padrao" || (tipo === "semanal" && !hasBounds) ? "2000-01-01" : dataInicio
    const finalFim = tipo === "padrao" || (tipo === "semanal" && !hasBounds) ? "2099-12-31" : dataFim

    const payload: Parameters<typeof addTarifa>[0] = {
      quarto_id: quartoId as number,
      tipo,
      nome: nome.trim() || null,
      valor_diaria: valor,
      data_inicio: finalInicio,
      data_fim: finalFim,
      dias_semana: tipo === "semanal" ? diasSemana : null,
      descricao: nome.trim() || null,
      ativo,
    }

    try {
      if (tarifa) {
        const { success, error } = await updateTarifa(tarifa.id, payload)
        if (!success) throw new Error(error)
        toast({ title: "Tarifa atualizada" })
      } else {
        const { success, error } = await addTarifa(payload)
        if (!success) throw new Error(error)
        toast({ title: "Tarifa criada!" })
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
    <div className="fixed inset-0 z-[250] flex items-start justify-center p-4 pt-8 overflow-y-auto" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div className="relative z-10 w-full max-w-md lg-glass-panel rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h3 className="text-lg font-semibold">{tarifa ? "Editar Tarifa" : "Nova Tarifa"}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          {/* Quarto */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Quarto *</label>
            <select value={quartoId} onChange={(e) => setQuartoId(Number(e.target.value) || "")} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">Selecione o quarto...</option>
              {quartos.map((q) => <option key={q.id} value={q.id}>{q.nome}</option>)}
            </select>
          </div>

          {/* Tipo */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tipo de tarifa</label>
            <div className="grid grid-cols-3 gap-2">
              {(["padrao", "semanal", "periodo"] as TarifaTipo[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipo(t)}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${tipo === t ? "border-[var(--whatsapp-green)] bg-[var(--whatsapp-green)]/12 text-[var(--whatsapp-green)]" : "border-border text-muted-foreground hover:border-foreground/30"}`}
                >
                  {TIPO_TARIFA_LABEL[t]}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">
              {tipo === "padrao" && "Taxa base aplicada em todos os dias sem outra tarifa definida."}
              {tipo === "semanal" && "Aplica-se em dias específicos da semana. Se repetindo sempre (ex: fins de semana)."}
              {tipo === "periodo" && "Aplica-se em um intervalo de datas. Tem prioridade sobre as demais."}
            </p>
          </div>

          {/* Nome */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nome / Rótulo</label>
            <Input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder={tipo === "padrao" ? "Ex: Tarifa base" : tipo === "semanal" ? "Ex: Final de semana" : "Ex: Alta temporada"}
            />
          </div>

          {/* Valor */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Valor da Diária (R$) *</label>
            <Input type="text" inputMode="decimal" placeholder="Ex: 350,00" value={valorStr} onChange={(e) => setValorStr(e.target.value)} />
          </div>

          {/* Semanal: weekday picker */}
          {tipo === "semanal" && (
            <div className="space-y-3">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dias da semana *</label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {DIAS_SEMANA.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => toggleDia(d.value)}
                    className={`w-10 h-10 rounded-full text-xs font-bold cursor-pointer transition-all border ${diasSemana.includes(d.value) ? "border-[var(--whatsapp-green)] bg-[var(--whatsapp-green)] text-white shadow-sm" : "border-border text-muted-foreground hover:border-foreground/40"}`}
                  >
                    {d.label.slice(0, 3)}
                  </button>
                ))}
              </div>
              <div className="flex gap-3 flex-wrap">
                <button type="button" onClick={() => setDiasSemana([0, 6])} className="text-xs text-[var(--whatsapp-green)] hover:underline cursor-pointer">Fim de semana</button>
                <button type="button" onClick={() => setDiasSemana([0, 5, 6])} className="text-xs text-[var(--whatsapp-green)] hover:underline cursor-pointer">Sex–Dom</button>
                <button type="button" onClick={() => setDiasSemana([1, 2, 3, 4, 5])} className="text-xs text-[var(--whatsapp-green)] hover:underline cursor-pointer">Dias úteis</button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHasBounds(!hasBounds)}
                  className={`w-8 h-5 rounded-full transition-colors relative cursor-pointer ${hasBounds ? "bg-[var(--whatsapp-green)]" : "bg-muted-foreground/30"}`}
                >
                  <div className={`absolute top-0.5 ${hasBounds ? "left-[14px]" : "left-0.5"} w-4 h-4 rounded-full bg-white shadow transition-all`} />
                </button>
                <span className="text-xs text-muted-foreground">Limitar a um período de datas</span>
              </div>
              {hasBounds && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Início</label>
                    <Input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Fim</label>
                    <Input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} min={dataInicio} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Periodo: date range */}
          {tipo === "periodo" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Início *</label>
                <Input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Fim *</label>
                <Input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} min={dataInicio} />
              </div>
            </div>
          )}

          {/* Ativo */}
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setAtivo(!ativo)} className={`w-10 h-6 rounded-full transition-colors ${ativo ? "bg-[var(--whatsapp-green)]" : "bg-muted-foreground/30"} relative cursor-pointer`}>
              <div className={`absolute top-0.5 ${ativo ? "left-[18px]" : "left-0.5"} w-5 h-5 rounded-full bg-white shadow transition-all`} />
            </button>
            <span className="text-sm">{ativo ? "Tarifa ativa" : "Tarifa inativa"}</span>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-border">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            className="text-white hover:opacity-90"
            style={{ backgroundColor: "var(--whatsapp-green)" }}
          >
            {saving ? "Salvando..." : tarifa ? "Salvar" : "Criar Tarifa"}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─── Calendário Modal ─────────────────────────────────────────────────────────

function CalendarioModal({
  quarto, tarifas, reservas, quartos, onClose, onNewTarifa, onEditTarifa, onSaved,
}: {
  quarto: Quarto
  tarifas: Tarifa[]
  reservas: Reserva[]
  quartos: Quarto[]
  onClose: () => void
  onNewTarifa: () => void
  onEditTarifa: (t: Tarifa) => void
  onSaved: () => void
}) {
  const [monthOffset, setMonthOffset] = useState(0)
  const [reservaModal, setReservaModal] = useState<{
    reserva: Reserva | null
    checkIn?: string
    valorDiaria?: number
  } | null>(null)
  const { toast } = useToast()

  const today = new Date()
  const todayStr = toDateStr(today)
  const base = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1)
  const year = base.getFullYear()
  const month = base.getMonth()
  const monthLabel = base.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDow = new Date(year, month, 1).getDay()

  const myTarifas = tarifas.filter((t) => t.quarto_id === quarto.id)
  const myReservas = reservas.filter(
    (r) => r.quarto_id === quarto.id && r.status !== "cancelada" && r.status !== "check_out"
  )

  const handleDelete = async (t: Tarifa) => {
    if (!confirm(`Remover tarifa "${tarifaDisplayName(t)}"?`)) return
    const { success, error } = await deleteTarifa(t.id)
    if (success) { toast({ title: "Tarifa removida" }); onSaved() }
    else toast({ title: "Erro", description: error, variant: "destructive" })
  }

  type DayCell = {
    day: number; date: Date; dateStr: string
    tarifa: Tarifa | null; reserva: Reserva | null
    isToday: boolean; isPast: boolean
  }

  const cells: (DayCell | null)[] = []
  for (let i = 0; i < firstDow; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d)
    const dateStr = toDateStr(date)
    const tarifa = resolveTarifa(date, myTarifas)
    const reserva = myReservas.find((r) => r.check_in <= dateStr && r.check_out > dateStr) ?? null
    cells.push({ day: d, date, dateStr, tarifa, reserva, isToday: dateStr === todayStr, isPast: dateStr < todayStr })
  }

  const reservasThisMonth = myReservas.filter((r) => {
    const lastDay = toDateStr(new Date(year, month + 1, 0))
    const firstDay = toDateStr(new Date(year, month, 1))
    return r.check_in <= lastDay && r.check_out > firstDay
  })

  if (typeof document === "undefined") return null
  return (
    <>
    {createPortal(
    <div className="fixed inset-0 z-[200] bg-background overflow-y-auto">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground shrink-0">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-bold truncate">{quarto.nome}</h2>
            <p className="text-sm text-muted-foreground">{TIPO_QUARTO_LABEL[quarto.tipo]} · {quarto.capacidade} pessoas</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">
          {/* Sidebar */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Regras de Tarifa</h3>
              <Button size="sm" variant="outline" onClick={onNewTarifa} className="h-7 text-xs gap-1 cursor-pointer">
                <Plus className="h-3 w-3" />Nova
              </Button>
            </div>

            {myTarifas.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p className="text-sm mb-3">Nenhuma tarifa cadastrada.</p>
                <Button variant="outline" size="sm" onClick={onNewTarifa} className="cursor-pointer">
                  <Plus className="h-3.5 w-3.5 mr-1" />Adicionar tarifa
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {myTarifas.sort((a, b) => (TIPO_TARIFA_PRIORITY[(b.tipo as TarifaTipo) ?? "periodo"] ?? 0) - (TIPO_TARIFA_PRIORITY[(a.tipo as TarifaTipo) ?? "periodo"] ?? 0)).map((t) => (
                  <div key={t.id} className={`rounded-xl border border-border p-3 ${!t.ativo ? "opacity-50" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${tarifaTypeColor(t.tipo as TarifaTipo)}`}>
                            {TIPO_TARIFA_LABEL[(t.tipo as TarifaTipo) ?? "periodo"]}
                          </span>
                          {!t.ativo && <span className="text-[10px] text-muted-foreground">inativa</span>}
                        </div>
                        <p className="text-sm font-bold">{formatCurrencyBRL(t.valor_diaria)}<span className="text-xs font-normal text-muted-foreground">/dia</span></p>
                        <p className="text-xs text-muted-foreground truncate">{tarifaDisplayName(t)}</p>
                        {(t.tipo ?? "periodo") === "semanal" && t.dias_semana && (
                          <div className="flex gap-0.5 mt-1.5">
                            {DIAS_SEMANA.map((d) => (
                              <span
                                key={d.value}
                                className={`w-5 h-5 rounded-full text-[9px] flex items-center justify-center font-bold ${t.dias_semana!.includes(d.value) ? "bg-violet-500 text-white" : "bg-muted text-muted-foreground"}`}
                              >
                                {d.label[0]}
                              </span>
                            ))}
                          </div>
                        )}
                        {(t.tipo ?? "periodo") === "periodo" && (
                          <p className="text-[11px] text-muted-foreground mt-0.5">{t.data_inicio} → {t.data_fim}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0 mt-0.5">
                        <button onClick={() => onEditTarifa(t)} className="p-1.5 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => handleDelete(t)} className="p-1.5 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-red-500">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Priority note */}
            <div className="rounded-xl bg-muted/40 px-3 py-2.5 space-y-1.5">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Prioridade</p>
              <div className="flex items-center gap-1.5 text-xs">
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${tarifaTypeColor("periodo")}`}>Período</span>
                <span className="text-muted-foreground">&gt;</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${tarifaTypeColor("semanal")}`}>Semanal</span>
                <span className="text-muted-foreground">&gt;</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${tarifaTypeColor("padrao")}`}>Padrão</span>
              </div>
            </div>

            {/* Legend */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Legenda</p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                {(["padrao", "semanal", "periodo"] as TarifaTipo[]).map((tipo) => (
                  <div key={tipo} className="flex items-center gap-1.5 text-xs">
                    <div className={`w-3 h-3 rounded-sm ${tarifaCellBg(tipo)}`} />
                    <span className="text-muted-foreground">{TIPO_TARIFA_LABEL[tipo]}</span>
                  </div>
                ))}
                <div className="flex items-center gap-1.5 text-xs">
                  <div className="w-3 h-3 rounded-sm bg-orange-200 dark:bg-orange-900/50" />
                  <span className="text-muted-foreground">Reservado</span>
                </div>
              </div>
            </div>
          </div>

          {/* Calendar */}
          <div>
            {/* Month nav */}
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => setMonthOffset((m) => m - 1)}
                className="p-2 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h3 className="text-base font-semibold capitalize">{monthLabel}</h3>
              <button
                onClick={() => setMonthOffset((m) => m + 1)}
                className="p-2 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Day headers */}
            <div className="grid grid-cols-7 gap-1 mb-1">
              {DIAS_SEMANA.map((d) => (
                <div key={d.value} className="text-center text-[11px] font-semibold text-muted-foreground py-1">
                  {d.label}
                </div>
              ))}
            </div>

            {/* Day cells */}
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell, i) =>
                !cell ? (
                  <div key={`e-${i}`} />
                ) : (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => {
                      if (cell.reserva) {
                        setReservaModal({ reserva: cell.reserva })
                      } else if (!cell.isPast) {
                        setReservaModal({
                          reserva: null,
                          checkIn: cell.dateStr,
                          valorDiaria: cell.tarifa?.valor_diaria,
                        })
                      }
                    }}
                    className={`
                      relative w-full min-h-[68px] sm:min-h-[76px] rounded-xl p-1.5 border text-left transition-all
                      ${cell.isToday ? "ring-2 ring-[var(--whatsapp-green)] border-[var(--whatsapp-green)]/50 z-10" : "border-border/40"}
                      ${cell.isPast ? "opacity-40 cursor-default" : "cursor-pointer hover:brightness-95 dark:hover:brightness-125"}
                      ${cell.reserva
                        ? "bg-orange-100 dark:bg-orange-900/25 border-orange-300/60 dark:border-orange-700/40"
                        : cell.tarifa
                          ? tarifaCellBg(cell.tarifa.tipo as TarifaTipo)
                          : "bg-muted/20 hover:bg-muted/40"
                      }
                    `}
                  >
                    <div className={`text-xs font-bold leading-none mb-1 ${cell.isToday ? "text-[var(--whatsapp-green)]" : "text-foreground/80"}`}>
                      {cell.day}
                    </div>
                    {cell.tarifa && (
                      <div className="text-[10px] font-semibold leading-tight text-foreground/70">
                        {formatCurrencyBRL(cell.tarifa.valor_diaria)}
                      </div>
                    )}
                    {cell.reserva && (
                      <div className="text-[9px] text-orange-700 dark:text-orange-300 leading-tight mt-0.5 font-semibold truncate">
                        {cell.reserva.nome_hospede?.split(" ")[0] ?? "Res."}
                      </div>
                    )}
                    {!cell.reserva && !cell.isPast && (
                      <div className="absolute bottom-1 right-1 opacity-0 group-hover:opacity-100 text-[8px] text-muted-foreground/50">+</div>
                    )}
                  </button>
                )
              )}
            </div>

            {/* Month summary */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                {reservasThisMonth.length > 0
                  ? `${reservasThisMonth.length} reserva${reservasThisMonth.length !== 1 ? "s" : ""} ativa${reservasThisMonth.length !== 1 ? "s" : ""} neste mês`
                  : "Nenhuma reserva ativa neste mês"}
              </span>
              {myTarifas.filter((t) => t.ativo).length === 0 && (
                <span className="text-orange-500">Nenhuma tarifa ativa — os dias não têm preço definido.</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )}
    {reservaModal !== null && createPortal(
      <ReservaModal
        reserva={reservaModal.reserva}
        quartos={quartos}
        prefilledQuartoId={reservaModal.reserva ? undefined : quarto.id}
        prefilledCheckIn={reservaModal.reserva ? undefined : reservaModal.checkIn}
        prefilledValorDiaria={reservaModal.reserva ? undefined : reservaModal.valorDiaria}
        onClose={() => setReservaModal(null)}
        onSaved={() => { setReservaModal(null); onSaved() }}
      />,
      document.body,
    )}
    </>
  )
}

// ─── Quarto Card ──────────────────────────────────────────────────────────────

function QuartoCard({
  quarto, tarifas, onEdit, onDelete, onDuplicate, onAddTarifa, onOpenCalendario,
}: {
  quarto: Quarto
  tarifas: Tarifa[]
  onEdit: () => void
  onDelete: () => void
  onDuplicate: () => void
  onAddTarifa: () => void
  onOpenCalendario: () => void
}) {
  const myTarifas = tarifas.filter((t) => t.quarto_id === quarto.id)
  const tarifaHoje = resolveTarifa(new Date(), myTarifas)

  return (
    <Card className={`transition-all ${quarto.ativo ? "" : "opacity-60"}`}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base truncate">{quarto.nome}</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">{TIPO_QUARTO_LABEL[quarto.tipo]} · {quarto.capacidade} pessoas</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${quarto.ativo ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-gray-100 text-gray-600"}`}>
              {quarto.ativo ? "Ativo" : "Inativo"}
            </span>
            <button onClick={onDuplicate} title="Duplicar quarto" className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"><Copy className="h-3.5 w-3.5" /></button>
            <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"><Pencil className="h-3.5 w-3.5" /></button>
            <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <BedDouble className="h-3.5 w-3.5" />
            {[quarto.camas_casal > 0 && `${quarto.camas_casal} casal`, quarto.camas_solteiro > 0 && `${quarto.camas_solteiro} solteiro`].filter(Boolean).join(" · ") || "—"}
          </span>
          <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />até {quarto.capacidade}p</span>
        </div>

        {quarto.comodidades && quarto.comodidades.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {quarto.comodidades.slice(0, 5).map((c) => <span key={c} className="px-1.5 py-0.5 bg-muted rounded text-[10px] text-muted-foreground">{c}</span>)}
            {quarto.comodidades.length > 5 && <span className="px-1.5 py-0.5 bg-muted rounded text-[10px] text-muted-foreground">+{quarto.comodidades.length - 5}</span>}
          </div>
        )}

        {/* Today's price */}
        {tarifaHoje ? (
          <div className="rounded-xl bg-[var(--whatsapp-green)]/10 px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground mb-0.5">Tarifa hoje</p>
            <p className="font-bold text-[var(--whatsapp-green)]">
              {formatCurrencyBRL(tarifaHoje.valor_diaria)}
              <span className="font-normal text-muted-foreground text-xs">/diária</span>
            </p>
            <p className="text-[11px] text-muted-foreground">{tarifaDisplayName(tarifaHoje)} · {TIPO_TARIFA_LABEL[(tarifaHoje.tipo as TarifaTipo) ?? "periodo"]}</p>
          </div>
        ) : (
          <div className="rounded-xl bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
            Sem tarifa definida para hoje
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <Button
            variant="outline"
            size="sm"
            className="flex-1 cursor-pointer gap-1"
            onClick={onOpenCalendario}
          >
            <CalendarDays className="h-3.5 w-3.5" />Calendário
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1 cursor-pointer gap-1"
            onClick={onAddTarifa}
          >
            <Plus className="h-3.5 w-3.5" />Nova Tarifa
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function QuartosManager() {
  const [quartos, setQuartos] = useState<Quarto[]>([])
  const [tarifas, setTarifas] = useState<Tarifa[]>([])
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [loading, setLoading] = useState(true)
  const [showQuartoModal, setShowQuartoModal] = useState(false)
  const [showTarifaModal, setShowTarifaModal] = useState(false)
  const [calendarioQuarto, setCalendarioQuarto] = useState<Quarto | null>(null)
  const [editingQuarto, setEditingQuarto] = useState<Quarto | null>(null)
  const [editingTarifa, setEditingTarifa] = useState<Tarifa | null>(null)
  const [preselectedQuartoId, setPreselectedQuartoId] = useState<number | undefined>()
  const { toast } = useToast()

  const loadData = useCallback(async () => {
    setLoading(true)
    const [q, t, r] = await Promise.all([getQuartos(), getTarifas(), getReservas()])
    setQuartos(q)
    setTarifas(t)
    setReservas(r)
    setLoading(false)
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const handleDeleteQuarto = async (quarto: Quarto) => {
    if (!confirm(`Apagar o quarto "${quarto.nome}"? As tarifas serão removidas também.`)) return
    const { success, error } = await deleteQuarto(quarto.id)
    if (success) { toast({ title: "Quarto removido" }); loadData() }
    else toast({ title: "Erro", description: error, variant: "destructive" })
  }

  const handleDuplicateQuarto = async (quarto: Quarto) => {
    const { success, error } = await addQuarto({
      nome: `${quarto.nome} (cópia)`,
      tipo: quarto.tipo,
      capacidade: quarto.capacidade,
      camas_casal: quarto.camas_casal,
      camas_solteiro: quarto.camas_solteiro,
      descricao: quarto.descricao ?? null,
      comodidades: quarto.comodidades ?? [],
      ativo: true,
    })
    if (success) { toast({ title: "Quarto duplicado!" }); loadData() }
    else toast({ title: "Erro ao duplicar", description: error, variant: "destructive" })
  }

  const openTarifaModal = (quartoId?: number, tarifa?: Tarifa) => {
    setEditingTarifa(tarifa ?? null)
    setPreselectedQuartoId(quartoId)
    setShowTarifaModal(true)
  }

  const closeTarifaModal = () => {
    setShowTarifaModal(false)
    setEditingTarifa(null)
    setPreselectedQuartoId(undefined)
  }

  if (loading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">Carregando quartos...</div>
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Quartos & Tarifas</h3>
          <p className="text-xs text-muted-foreground">{quartos.filter((q) => q.ativo).length} quartos ativos</p>
        </div>
        <Button onClick={() => { setEditingQuarto(null); setShowQuartoModal(true) }}>
          <Plus className="h-4 w-4 mr-1.5" />Novo Quarto
        </Button>
      </div>

      {quartos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <BedDouble className="h-12 w-12 mb-3 opacity-20" />
          <p className="text-sm">Nenhum quarto cadastrado</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setShowQuartoModal(true)}>
            <Plus className="h-4 w-4 mr-1" />Adicionar primeiro quarto
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quartos.map((q) => (
            <QuartoCard
              key={q.id}
              quarto={q}
              tarifas={tarifas}
              onEdit={() => { setEditingQuarto(q); setShowQuartoModal(true) }}
              onDelete={() => handleDeleteQuarto(q)}
              onDuplicate={() => handleDuplicateQuarto(q)}
              onAddTarifa={() => openTarifaModal(q.id)}
              onOpenCalendario={() => setCalendarioQuarto(q)}
            />
          ))}
        </div>
      )}

      {showQuartoModal && (
        <QuartoModal
          quarto={editingQuarto}
          onClose={() => { setShowQuartoModal(false); setEditingQuarto(null) }}
          onSaved={loadData}
        />
      )}

      {showTarifaModal && (
        <TarifaModal
          key={editingTarifa?.id ?? "new"}
          tarifa={editingTarifa}
          quartos={quartos}
          preselectedQuartoId={preselectedQuartoId}
          onClose={closeTarifaModal}
          onSaved={() => { loadData(); }}
        />
      )}

      {calendarioQuarto && (
        <CalendarioModal
          quarto={calendarioQuarto}
          tarifas={tarifas}
          reservas={reservas}
          quartos={quartos}
          onClose={() => setCalendarioQuarto(null)}
          onNewTarifa={() => openTarifaModal(calendarioQuarto.id)}
          onEditTarifa={(t) => openTarifaModal(calendarioQuarto.id, t)}
          onSaved={loadData}
        />
      )}
    </div>
  )
}
