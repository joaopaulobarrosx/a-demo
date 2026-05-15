"use client"

import { useState } from "react"
import { Pencil, Check, X } from "lucide-react"

/**
 * Hover-to-reveal pencil → click to edit inline → Enter/check to save, Esc/X to cancel.
 * Used both in the leads table and inside the patient details modal so both
 * surfaces share identical editing UX.
 */
export function InlineEditField({
  value,
  clienteId,
  onSave,
  fallback = "-",
  inputWidth = "w-[120px]",
  className = "",
  options,
  alwaysShowPencil = false,
  maxLength = 120,
}: {
  value: string | null
  clienteId: number
  onSave: (id: number, val: string | null) => void
  fallback?: string
  inputWidth?: string
  className?: string
  /** When set, renders a select with these options instead of a free-text input.
   *  Empty option ("—") means "no value" (saves null). The select is autosaved
   *  on change since there's no free typing. */
  options?: string[]
  /** In dense tables we hide the pencil until row-hover to avoid visual noise.
   *  In the patient details modal there are only a few editable fields and the
   *  hover discoverability hurt was real ("nome pq não pode alterar?") — pass
   *  `alwaysShowPencil` there so the affordance is obvious. */
  alwaysShowPencil?: boolean
  /** Cap on the free-text input. Defaults to 120 — long enough for any
   *  Brazilian full name + tagline, short enough that the table cell can
   *  wrap/truncate cleanly. */
  maxLength?: number
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value || "")

  if (!editing) {
    const pencilVisibility = alwaysShowPencil
      ? "opacity-60 hover:opacity-100"
      : "opacity-0 group-hover:opacity-100"
    return (
      // min-w-0 on the flex container is what lets the span truncate inside
      // a fixed-width parent (e.g. table cells with max-w-*). Without it,
      // flex children default to min-content and the cell stretches forever
      // when the value is long.
      <div className={`flex items-center gap-1 group min-w-0 ${className}`}>
        <span
          className="text-sm truncate min-w-0"
          title={value || undefined}
        >
          {value || fallback}
        </span>
        <button
          className={`${pencilVisibility} transition-opacity p-0.5 rounded hover:bg-muted cursor-pointer flex-shrink-0`}
          onClick={(e) => {
            e.stopPropagation()
            setDraft(value || "")
            setEditing(true)
          }}
        >
          <Pencil className="h-3 w-3 text-muted-foreground" />
        </button>
      </div>
    )
  }

  if (options) {
    // Constrained mode: only the listed values are picks. Saves on change so
    // there's no typo path; use Esc to abort if you opened it by accident.
    return (
      <div className="flex items-center gap-1">
        <select
          autoFocus
          className={`h-7 ${inputWidth} rounded border border-input bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-ring cursor-pointer`}
          value={draft}
          onChange={(e) => {
            const next = e.target.value
            setDraft(next)
            onSave(clienteId, next || null)
            setEditing(false)
          }}
          onKeyDown={(e) => { if (e.key === "Escape") setEditing(false) }}
        >
          <option value="">— Sem profissional —</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
        <button
          className="p-0.5 rounded hover:bg-red-500/20 cursor-pointer"
          onClick={() => setEditing(false)}
          aria-label="Cancelar"
        >
          <X className="h-3.5 w-3.5 text-red-500" />
        </button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <input
        autoFocus
        maxLength={maxLength}
        className={`h-7 ${inputWidth} rounded border border-input bg-transparent px-2 text-sm outline-none focus:ring-1 focus:ring-ring`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            onSave(clienteId, draft || null)
            setEditing(false)
          }
          if (e.key === "Escape") setEditing(false)
        }}
      />
      <button
        className="p-0.5 rounded hover:bg-green-500/20 cursor-pointer"
        onClick={() => {
          onSave(clienteId, draft || null)
          setEditing(false)
        }}
      >
        <Check className="h-3.5 w-3.5 text-green-500" />
      </button>
      <button
        className="p-0.5 rounded hover:bg-red-500/20 cursor-pointer"
        onClick={() => setEditing(false)}
      >
        <X className="h-3.5 w-3.5 text-red-500" />
      </button>
    </div>
  )
}
