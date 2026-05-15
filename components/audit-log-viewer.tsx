"use client"

import { useEffect, useState } from "react"
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { listAuditLog, type AuditLogEntry } from "@/lib/supabase"

const ACTION_LABEL: Record<string, string> = {
  "user.invite": "Convite de usuário",
  "user.delete": "Remoção de usuário",
  "user.password_reset": "Redefinição de senha",
}

const ACTION_COLOR: Record<string, string> = {
  "user.invite": "bg-blue-500/10 text-blue-500 border-blue-500/30",
  "user.delete": "bg-red-500/10 text-red-500 border-red-500/30",
  "user.password_reset": "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/30",
}

function formatDateTimeBR(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { hour12: false })
}

export function AuditLogViewer() {
  const [entries, setEntries] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<Set<number>>(new Set())

  const load = async () => {
    setLoading(true)
    setEntries(await listAuditLog(200))
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 -mt-2">
        <p className="text-xs text-muted-foreground">
          Últimas 200 ações privilegiadas: convites, remoções e redefinições de senha.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 flex-shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Atualizar
        </Button>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 rounded-lg bg-muted/40 animate-pulse" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground italic">
          Nenhum evento registrado ainda.
        </div>
      ) : (
        <div className="space-y-1.5">
          {entries.map((e) => {
            const isOpen = expanded.has(e.id)
            const colorClass = ACTION_COLOR[e.action] ?? "bg-muted text-muted-foreground border-border"
            const label = ACTION_LABEL[e.action] ?? e.action
            const hasDetails = !!e.ip || !!e.user_agent || (e.details && Object.keys(e.details).length > 0)
            return (
              <div key={e.id} className="rounded-lg border border-border bg-card overflow-hidden">
                <button
                  type="button"
                  className="w-full flex items-center gap-2 px-3 py-2 text-left cursor-pointer hover:bg-muted/40"
                  onClick={() => hasDetails && toggle(e.id)}
                >
                  {hasDetails
                    ? (isOpen ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />)
                    : <div className="w-3.5" />
                  }
                  <Badge className={`text-[10px] font-semibold px-1.5 py-0 h-5 border ${colorClass}`}>
                    {label}
                  </Badge>
                  <span className="text-xs text-muted-foreground flex-1 truncate">
                    {e.actor_email ?? "sistema"}
                    {e.resource_id && (
                      <> · <span className="font-mono">{e.resource_id.slice(0, 12)}</span></>
                    )}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums flex-shrink-0">
                    {formatDateTimeBR(e.at)}
                  </span>
                </button>
                {isOpen && hasDetails && (
                  <div className="border-t border-border bg-background/50 px-3 py-2 space-y-1 text-xs">
                    {e.ip && (
                      <p><span className="text-muted-foreground">IP:</span> <span className="font-mono">{e.ip}</span></p>
                    )}
                    {e.details && Object.keys(e.details).length > 0 && (
                      <pre className="bg-muted/40 rounded p-2 overflow-x-auto text-[11px]">
                        {JSON.stringify(e.details, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
