"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Check } from "lucide-react"
import {
  getResortSettings,
  upsertResortSettings,
  type ResortSettings,
} from "@/lib/supabase"
import { useToast } from "@/hooks/use-toast"

const HOURS = Array.from({ length: 24 }, (_, i) => i)

function padHour(h: number): string {
  return String(h).padStart(2, "0") + ":00"
}

export function ResortAutomationManager() {
  const { toast } = useToast()
  const [settings, setSettings] = useState<Partial<ResortSettings>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)

  useEffect(() => {
    getResortSettings().then((s) => {
      if (s) setSettings(s)
      else setSettings({
        followup_enabled: true,
        followup_max_count: 3,
        followup_template: null,
        quiet_hours_start: 0,
        quiet_hours_end: 6,
      })
      setLoading(false)
    })
  }, [])

  const handleSave = async () => {
    setSaving(true)
    const result = await upsertResortSettings({
      followup_enabled: settings.followup_enabled ?? true,
      followup_max_count: settings.followup_max_count ?? 3,
      followup_template: settings.followup_template ?? null,
      quiet_hours_start: settings.quiet_hours_start ?? 0,
      quiet_hours_end: settings.quiet_hours_end ?? 6,
    })
    setSaving(false)
    if (!result.success) {
      toast({ title: "Erro ao salvar", description: result.error, variant: "destructive" })
      return
    }
    toast({ title: "Configurações de automação salvas" })
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 2500)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6">

      {/* Follow-up toggle */}
      <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-4 py-3">
        <div>
          <p className="text-sm font-medium">Follow-up habilitado</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Quando ativo, a assistente envia mensagens automáticas de acompanhamento para leads.
          </p>
        </div>
        <button
          role="switch"
          aria-checked={settings.followup_enabled ?? true}
          onClick={() => setSettings((s) => ({ ...s, followup_enabled: !(s.followup_enabled ?? true) }))}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none ${
            (settings.followup_enabled ?? true) ? "bg-[var(--whatsapp-green)]" : "bg-muted-foreground/30"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              (settings.followup_enabled ?? true) ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {/* Max follow-ups */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
          Máximo de follow-ups por cliente
        </label>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={1}
            max={10}
            value={settings.followup_max_count ?? 3}
            onChange={(e) => setSettings((s) => ({ ...s, followup_max_count: Number(e.target.value) }))}
            className="flex-1 cursor-pointer"
          />
          <span className="text-sm font-semibold w-6 text-center">
            {settings.followup_max_count ?? 3}
          </span>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1">
          Número máximo de mensagens de follow-up enviadas para um lead sem resposta.
        </p>
      </div>

      {/* Follow-up template */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
          Template do follow-up
        </label>
        <textarea
          value={settings.followup_template ?? ""}
          onChange={(e) => setSettings((s) => ({ ...s, followup_template: e.target.value || null }))}
          placeholder="Olá {{nome}}! Tudo bem? Vimos que você se interessou pelo Resort Demo..."
          rows={4}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
        />
        <p className="text-[11px] text-muted-foreground mt-1">
          Use {"{{nome}}"} para o nome do cliente. Deixe em branco para usar o template padrão da assistente.
        </p>
      </div>

      {/* Quiet hours */}
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
          Janela silenciosa
        </label>
        <p className="text-xs text-muted-foreground mb-3">
          A assistente não envia mensagens automáticas nesse intervalo de horas.
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Início</label>
            <select
              value={settings.quiet_hours_start ?? 0}
              onChange={(e) => setSettings((s) => ({ ...s, quiet_hours_start: Number(e.target.value) }))}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>{padHour(h)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Fim</label>
            <select
              value={settings.quiet_hours_end ?? 6}
              onChange={(e) => setSettings((s) => ({ ...s, quiet_hours_end: Number(e.target.value) }))}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>{padHour(h)}</option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1.5">
          Exemplo: início 22:00, fim 08:00 — silêncio das 22h às 8h.
        </p>
      </div>

      <div className="flex items-center justify-end gap-3 pt-1">
        {savedFlash && (
          <span className="text-xs text-[var(--whatsapp-green)] flex items-center gap-1">
            <Check className="h-3.5 w-3.5" /> Salvo
          </span>
        )}
        <Button
          size="sm"
          disabled={saving}
          className="cursor-pointer"
          onClick={handleSave}
        >
          {saving ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </div>
  )
}
