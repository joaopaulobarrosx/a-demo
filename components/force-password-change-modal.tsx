"use client"

import { useState } from "react"
import { KeyRound, Eye, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase"
import { useToast } from "@/hooks/use-toast"

export function ForcePasswordChangeModal({ onComplete }: { onComplete: () => void }) {
  const { toast } = useToast()
  const [newPwd, setNewPwd] = useState("")
  const [confirm, setConfirm] = useState("")
  const [show, setShow] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleSubmit = async () => {
    setErrorMsg(null)
    if (newPwd.length < 8) { setErrorMsg("A nova senha precisa ter ao menos 8 caracteres"); return }
    if (newPwd !== confirm) { setErrorMsg("As senhas não coincidem"); return }
    setSaving(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const prevMeta = user?.user_metadata ?? {}
    const { error } = await supabase.auth.updateUser({
      password: newPwd,
      data: { ...prevMeta, must_change_password: false },
    })
    if (error) {
      setSaving(false)
      setErrorMsg(error.message)
      toast({ title: "Falha ao alterar senha", description: error.message, variant: "destructive" })
      return
    }
    setSaving(false)
    toast({ title: "Senha definida com sucesso" })
    onComplete()
  }

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center">
      <div className="fixed inset-0 lg-glass-overlay" />
      <div
        className="lg-glass-panel relative z-10 w-full max-w-md mx-4 rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-9 h-9 rounded-full bg-yellow-500/15 flex items-center justify-center">
              <KeyRound className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
            </div>
            <h2 className="text-lg font-semibold">Defina uma nova senha</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Sua senha atual é temporária. Antes de continuar, crie uma senha pessoal.
          </p>

          <div className="space-y-3 mt-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                Nova senha
              </label>
              <div className="relative">
                <input
                  type={show ? "text" : "password"}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  autoFocus
                  className="h-9 w-full rounded-md border border-border bg-background pl-3 pr-9 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label={show ? "Ocultar" : "Mostrar"}
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                Confirmar nova senha
              </label>
              <input
                type={show ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleSubmit() }}
                placeholder="Repita a senha"
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}
          </div>

          <div className="mt-5 flex justify-end">
            <Button
              size="sm"
              disabled={saving || !newPwd || !confirm}
              onClick={handleSubmit}
              className="cursor-pointer"
            >
              Salvar nova senha
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
