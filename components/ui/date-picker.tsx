"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns"

interface DatePickerProps {
  value: string
  onChange: (v: string) => void
  error?: boolean
  placeholder?: string
  disabled?: boolean
  min?: string
  max?: string
  locale?: any
  weekStartsOn?: 0 | 1
  className?: string
  displayFormat?: string
}

const POPUP_WIDTH = 290
const POPUP_HEIGHT = 340
const POPUP_GAP = 6

function parseISODate(v: string): Date | null {
  if (!v) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2]) - 1
  const d = Number(m[3])
  const date = new Date(y, mo, d)
  if (isNaN(date.getTime())) return null
  return date
}

function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function DatePicker({
  value,
  onChange,
  error,
  placeholder = "dd/mm/aaaa",
  disabled,
  min,
  max,
  locale,
  weekStartsOn = 1,
  className = "",
  displayFormat = "dd/MM/yyyy",
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const selected = useMemo(() => parseISODate(value), [value])
  const minDate = useMemo(() => (min ? parseISODate(min) : null), [min])
  const maxDate = useMemo(() => (max ? parseISODate(max) : null), [max])
  const [viewDate, setViewDate] = useState<Date>(selected || new Date())
  const popRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    if (selected) setViewDate(selected)
  }, [selected])

  const updatePosition = () => {
    const btn = btnRef.current
    if (!btn) return
    const rect = btn.getBoundingClientRect()
    const viewportH = window.innerHeight
    const viewportW = window.innerWidth
    const spaceBelow = viewportH - rect.bottom
    const spaceAbove = rect.top
    const openUp = spaceBelow < POPUP_HEIGHT + POPUP_GAP && spaceAbove > spaceBelow
    const top = openUp ? Math.max(8, rect.top - POPUP_HEIGHT - POPUP_GAP) : rect.bottom + POPUP_GAP
    let left = rect.left
    if (left + POPUP_WIDTH > viewportW - 8) left = Math.max(8, viewportW - POPUP_WIDTH - 8)
    setPos({ top, left })
  }

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onReflow = () => updatePosition()
    window.addEventListener("resize", onReflow)
    window.addEventListener("scroll", onReflow, true)
    return () => {
      window.removeEventListener("resize", onReflow)
      window.removeEventListener("scroll", onReflow, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (
        popRef.current && !popRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onEsc)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onEsc)
    }
  }, [open])

  const monthStart = startOfMonth(viewDate)
  const monthEnd = endOfMonth(viewDate)
  const gridStart = startOfWeek(monthStart, { weekStartsOn })
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn })
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd })

  const weekdays = useMemo(() => {
    const base = startOfWeek(new Date(), { weekStartsOn })
    return Array.from({ length: 7 }, (_, i) =>
      format(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i), "EEEEEE", { locale })
    )
  }, [weekStartsOn, locale])

  const currentYear = viewDate.getFullYear()
  const years = useMemo(() => {
    const start = currentYear - 10
    return Array.from({ length: 21 }, (_, i) => start + i)
  }, [currentYear])

  const months = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => ({
      value: i,
      label: format(new Date(2000, i, 1), "MMMM", { locale }),
    }))
  }, [locale])

  const isDisabled = (d: Date) => {
    const day = startOfDay(d)
    if (minDate && day < startOfDay(minDate)) return true
    if (maxDate && day > startOfDay(maxDate)) return true
    return false
  }

  const selectDay = (d: Date) => {
    if (isDisabled(d)) return
    onChange(toISODate(d))
    setOpen(false)
  }

  const displayValue = selected ? format(selected, displayFormat, { locale }) : ""

  const popup = open && pos && mounted ? createPortal(
    <div
      ref={popRef}
      className="lg-glass-panel fixed z-[300] rounded-xl p-3 overflow-hidden"
      style={{ top: pos.top, left: pos.left, width: POPUP_WIDTH }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-1 mb-2">
        <button
          type="button"
          className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground"
          onClick={() => setViewDate((d) => subMonths(d, 1))}
          aria-label="Mes anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-1 flex-1 justify-center">
          <select
            value={viewDate.getMonth()}
            onChange={(e) =>
              setViewDate(new Date(viewDate.getFullYear(), Number(e.target.value), 1))
            }
            className="h-7 rounded border border-input bg-transparent px-1.5 text-xs font-medium cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring capitalize"
          >
            {months.map((m) => (
              <option key={m.value} value={m.value} className="capitalize bg-popover text-foreground">
                {m.label}
              </option>
            ))}
          </select>
          <select
            value={viewDate.getFullYear()}
            onChange={(e) =>
              setViewDate(new Date(Number(e.target.value), viewDate.getMonth(), 1))
            }
            className="h-7 rounded border border-input bg-transparent px-1.5 text-xs font-medium cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {years.map((y) => (
              <option key={y} value={y} className="bg-popover text-foreground">
                {y}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground"
          onClick={() => setViewDate((d) => addMonths(d, 1))}
          aria-label="Proximo mes"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {weekdays.map((w, i) => (
          <div
            key={i}
            className="h-7 flex items-center justify-center text-[10px] uppercase font-semibold text-muted-foreground tracking-wider"
          >
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((d) => {
          const inMonth = isSameMonth(d, viewDate)
          const isSelected = selected && isSameDay(d, selected)
          const disabledDay = isDisabled(d)
          const isToday = isSameDay(d, new Date())
          return (
            <button
              key={d.toISOString()}
              type="button"
              disabled={disabledDay}
              onClick={() => selectDay(d)}
              className={`h-8 rounded text-xs tabular-nums transition-colors ${
                isSelected
                  ? "bg-[var(--whatsapp-green)] text-white font-semibold"
                  : inMonth
                  ? "text-foreground hover:bg-muted"
                  : "text-muted-foreground/50 hover:bg-muted/50"
              } ${isToday && !isSelected ? "ring-1 ring-[var(--whatsapp-green)]/40" : ""} ${
                disabledDay ? "opacity-30 cursor-not-allowed hover:bg-transparent" : "cursor-pointer"
              }`}
            >
              {format(d, "d")}
            </button>
          )
        })}
      </div>
      <div className="flex justify-between pt-2 mt-2 border-t border-border">
        <button
          type="button"
          className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          onClick={() => {
            const today = new Date()
            if (!isDisabled(today)) {
              onChange(toISODate(today))
              setViewDate(today)
              setOpen(false)
            }
          }}
        >
          Hoje
        </button>
        <button
          type="button"
          className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          onClick={() => {
            onChange("")
            setOpen(false)
          }}
        >
          Limpar
        </button>
      </div>
    </div>,
    document.body
  ) : null

  return (
    <div className={`relative ${className}`}>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-sm focus:outline-none focus:ring-1 flex items-center justify-between gap-2 cursor-pointer ${
          error ? "border-red-500 focus:ring-red-500" : "border-input focus:ring-ring"
        } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
      >
        <span className={displayValue ? "text-foreground" : "text-muted-foreground"}>
          {displayValue || placeholder}
        </span>
        <CalendarIcon className="h-4 w-4 text-muted-foreground flex-shrink-0" />
      </button>
      {popup}
    </div>
  )
}
