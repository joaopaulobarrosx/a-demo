"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Check } from "lucide-react"
import {
  getResortKnowledgeBase,
  upsertResortKnowledgeBase,
  getCurrentUser,
  type ResortKnowledgeBase,
} from "@/lib/supabase"
import { useToast } from "@/hooks/use-toast"

function formatTimestamp(ts: string | null): string {
  if (!ts) return "nunca atualizado"
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts))
  } catch {
    return ts
  }
}

export function ResortKnowledgeBaseManager() {
  const { toast } = useToast()
  const [kb, setKb] = useState<ResortKnowledgeBase | null>(null)
  const [conteudo, setConteudo] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)
  const [userId, setUserId] = useState<string | undefined>(undefined)

  useEffect(() => {
    const init = async () => {
      const [data, { user }] = await Promise.all([
        getResortKnowledgeBase(),
        getCurrentUser(),
      ])
      setKb(data)
      setConteudo(data.conteudo)
      setUserId(user?.id)
      setLoading(false)
    }
    init()
  }, [])

  const handleSave = async () => {
    setSaving(true)
    const ok = await upsertResortKnowledgeBase(conteudo, userId)
    setSaving(false)
    if (!ok) {
      toast({ title: "Erro ao salvar documento", variant: "destructive" })
      return
    }
    const updated = await getResortKnowledgeBase()
    setKb(updated)
    toast({ title: "Documento salvo" })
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
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Texto narrativo sobre o resort — atividades, regras, áreas externas, observações gerais.
            A assistente usa este documento como base de conhecimento.
          </p>
          {kb?.updated_at && (
            <p className="text-[11px] text-muted-foreground mt-1">
              Última atualização: {formatTimestamp(kb.updated_at)}
            </p>
          )}
        </div>
      </div>

      <textarea
        value={conteudo}
        onChange={(e) => setConteudo(e.target.value)}
        placeholder="Descreva o resort livremente: história, estrutura, piscinas, trilhas, regras de convivência, horários especiais, etc."
        rows={14}
        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-y font-mono leading-relaxed"
      />

      <div className="flex items-center justify-end gap-3">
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
          {saving ? "Salvando…" : "Salvar documento"}
        </Button>
      </div>
    </div>
  )
}
