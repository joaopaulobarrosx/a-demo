"use client"

import { useEffect, useState } from "react"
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
} from "@/components/ui/alert-dialog"
import { getOptOuts, removeOptOut, type OptOutWithHospede } from "@/lib/supabase"
import { useToast } from "@/hooks/use-toast"

export function ResortOptOutsManager() {
  const { toast } = useToast()
  const [rows, setRows] = useState<OptOutWithHospede[]>([])
  const [loading, setLoading] = useState(true)
  const [reactivateTarget, setReactivateTarget] = useState<OptOutWithHospede | null>(null)

  const load = async () => {
    setLoading(true)
    setRows(await getOptOuts())
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const handleReactivate = async () => {
    if (!reactivateTarget) return
    const result = await removeOptOut(reactivateTarget.hospede_id)
    if (!result.success) {
      toast({ title: "Erro", description: result.error, variant: "destructive" })
    } else {
      toast({ title: "Cliente reativado", description: "Voltará a receber mensagens automáticas." })
      load()
    }
    setReactivateTarget(null)
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground -mt-2">
        Clientes que solicitaram parar de receber mensagens do WhatsApp. Ao registrar opt-out,
        a conversa é travada automaticamente. Reativar não destrava — você decide quando liberar.
      </p>

      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((i) => <div key={i} className="h-14 rounded-lg bg-muted/40 animate-pulse" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground italic">
          Nenhum cliente optou por não receber mensagens.
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
          {rows.map((r) => (
            <div key={r.id} className="px-4 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{r.nome || "Cliente sem nome"}</p>
                <p className="text-xs text-muted-foreground">
                  {r.telefone || "sem telefone"}
                  {" · "}
                  {new Date(r.created_at).toLocaleDateString("pt-BR")}
                </p>
                {r.motivo && (
                  <p className="text-xs text-muted-foreground italic mt-0.5">"{r.motivo}"</p>
                )}
              </div>
              <Button size="sm" variant="outline" onClick={() => setReactivateTarget(r)}>
                Reativar
              </Button>
            </div>
          ))}
        </div>
      )}

      <AlertDialog open={!!reactivateTarget} onOpenChange={(open) => !open && setReactivateTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reativar mensagens?</AlertDialogTitle>
            <AlertDialogDescription>
              {reactivateTarget?.nome || "Esse cliente"} voltará a receber mensagens automáticas.
              Certifique-se de que o cliente autorizou novamente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleReactivate}>Reativar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
