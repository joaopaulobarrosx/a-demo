"use client"

import { useState, useEffect } from "react"
import { Plus, Pencil, Trash2, Check, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  getResortFaqs,
  addResortFaq,
  updateResortFaq,
  deleteResortFaq,
  type ResortFaq,
} from "@/lib/supabase"
import { useToast } from "@/hooks/use-toast"

export function ResortFaqManager() {
  const { toast } = useToast()
  const [faqs, setFaqs] = useState<ResortFaq[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<number | "new" | null>(null)
  const [form, setForm] = useState({ pergunta: "", resposta: "" })
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const data = await getResortFaqs()
    setFaqs(data)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const handleSave = async () => {
    if (!form.pergunta.trim() || !form.resposta.trim()) {
      toast({ title: "Pergunta e resposta são obrigatórias", variant: "destructive" })
      return
    }
    setSaving(true)
    if (editingId === "new") {
      const result = await addResortFaq(form.pergunta, form.resposta)
      if (!result.success) {
        toast({ title: "Erro ao criar FAQ", description: result.error, variant: "destructive" })
      } else {
        toast({ title: "FAQ adicionada" })
        await load()
        setEditingId(null)
      }
    } else if (typeof editingId === "number") {
      const result = await updateResortFaq(editingId, {
        pergunta: form.pergunta.trim(),
        resposta: form.resposta.trim(),
      })
      if (!result.success) {
        toast({ title: "Erro ao atualizar FAQ", description: result.error, variant: "destructive" })
      } else {
        toast({ title: "FAQ atualizada" })
        await load()
        setEditingId(null)
      }
    }
    setSaving(false)
  }

  const handleDelete = async (id: number, pergunta: string) => {
    const result = await deleteResortFaq(id)
    if (!result.success) {
      toast({ title: "Erro ao remover FAQ", description: result.error, variant: "destructive" })
    } else {
      toast({ title: "FAQ removida" })
      await load()
    }
  }

  const handleToggleAtivo = async (faq: ResortFaq) => {
    await updateResortFaq(faq.id, { ativo: !faq.ativo })
    await load()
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
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Perguntas e respostas que a assistente usa para responder clientes.
        </p>
        <Button
          size="sm"
          className="flex items-center gap-1.5 cursor-pointer"
          onClick={() => { setForm({ pergunta: "", resposta: "" }); setEditingId("new") }}
        >
          <Plus className="h-3.5 w-3.5" />
          Nova
        </Button>
      </div>

      {editingId !== null && (
        <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
          <h3 className="text-sm font-semibold">
            {editingId === "new" ? "Nova pergunta" : "Editar pergunta"}
          </h3>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Pergunta
            </label>
            <input
              type="text"
              value={form.pergunta}
              onChange={(e) => setForm((f) => ({ ...f, pergunta: e.target.value }))}
              placeholder="Ex: Qual o horário de check-in?"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              autoFocus
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Resposta
            </label>
            <textarea
              value={form.resposta}
              onChange={(e) => setForm((f) => ({ ...f, resposta: e.target.value }))}
              placeholder="O check-in é a partir das 14h..."
              rows={3}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditingId(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button size="sm" disabled={saving} className="cursor-pointer" onClick={handleSave}>
              {saving ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        </div>
      )}

      {faqs.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">
          Nenhuma pergunta cadastrada ainda.
        </p>
      ) : (
        <div className="space-y-2">
          {faqs.map((faq) => (
            <div
              key={faq.id}
              className={`flex items-start justify-between p-3 rounded-lg border border-border bg-muted/20 gap-3 ${
                !faq.ativo ? "opacity-50" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{faq.pergunta}</p>
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{faq.resposta}</p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  className={`p-1.5 rounded cursor-pointer transition-colors ${
                    faq.ativo
                      ? "text-[var(--whatsapp-green)] hover:bg-green-500/10"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                  onClick={() => handleToggleAtivo(faq)}
                  title={faq.ativo ? "Desativar" : "Ativar"}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  className="p-1.5 rounded cursor-pointer text-muted-foreground hover:text-foreground hover:bg-muted"
                  onClick={() => { setForm({ pergunta: faq.pergunta, resposta: faq.resposta }); setEditingId(faq.id) }}
                  title="Editar"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <button
                      className="p-1.5 rounded cursor-pointer text-red-500 hover:text-red-600 hover:bg-red-500/10"
                      title="Remover"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Remover pergunta?</AlertDialogTitle>
                      <AlertDialogDescription>
                        A pergunta <strong>{faq.pergunta}</strong> será removida permanentemente.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-red-500 hover:bg-red-600 text-white"
                        onClick={() => handleDelete(faq.id, faq.pergunta)}
                      >
                        Remover
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
