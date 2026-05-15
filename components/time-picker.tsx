"use client"

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react"
import { createPortal, flushSync } from "react-dom"
import { Clock } from "lucide-react"
import { Button } from "@/components/ui/button"

export interface TimePickerHandle {
  close: () => void
}

interface TimePicker24hProps {
  value: string
  onChange: (v: string) => void
  error?: boolean
  placeholder?: string
  disabled?: boolean
  minuteStep?: number
  className?: string
}

const ITEM_HEIGHT = 36
const POPUP_WIDTH = 240
const POPUP_HEIGHT = 260
const POPUP_GAP = 6

function parseValue(v: string): { hour: number; minute: number } | null {
  if (!v) return null
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim())
  if (!m) return null
  const hour = Number(m[1])
  const minute = Number(m[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return { hour, minute }
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

function WheelColumn({
  items,
  selected,
  onSelect,
  ariaLabel,
}: {
  items: number[]
  selected: number
  onSelect: (n: number) => void
  ariaLabel: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const scrollTimeout = useRef<number | null>(null)
  const lastCommitted = useRef<number>(selected)
  const suppressScroll = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const idx = items.indexOf(selected)
    el.scrollTop = Math.max(0, idx) * ITEM_HEIGHT
    lastCommitted.current = selected
  }, [])

  useEffect(() => {
    if (lastCommitted.current === selected) return
    const el = ref.current
    if (!el) return
    const idx = items.indexOf(selected)
    const target = Math.max(0, idx) * ITEM_HEIGHT
    suppressScroll.current = true
    el.scrollTo({ top: target, behavior: "smooth" })
    lastCommitted.current = selected
    window.setTimeout(() => { suppressScroll.current = false }, 300)
  }, [selected, items])

  const handleScroll = () => {
    const el = ref.current
    if (!el) return
    if (suppressScroll.current) return
    if (scrollTimeout.current) window.clearTimeout(scrollTimeout.current)
    scrollTimeout.current = window.setTimeout(() => {
      if (!ref.current) return
      const idx = Math.round(ref.current.scrollTop / ITEM_HEIGHT)
      const clamped = Math.max(0, Math.min(items.length - 1, idx))
      const value = items[clamped]
      if (value !== lastCommitted.current) {
        lastCommitted.current = value
        onSelect(value)
      }
    }, 130)
  }

  const handleItemClick = (n: number) => {
    const el = ref.current
    if (!el) return
    const idx = items.indexOf(n)
    const target = Math.max(0, idx) * ITEM_HEIGHT
    suppressScroll.current = true
    el.scrollTo({ top: target, behavior: "smooth" })
    lastCommitted.current = n
    onSelect(n)
    window.setTimeout(() => { suppressScroll.current = false }, 300)
  }

  return (
    <div className="relative flex-1 h-[180px]">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1 right-1 top-1/2 -translate-y-1/2 h-[36px] rounded-md bg-[var(--whatsapp-green)]/10 border-y border-[var(--whatsapp-green)]/30"
      />
      <div
        ref={ref}
        role="listbox"
        aria-label={ariaLabel}
        onScroll={handleScroll}
        className="h-full overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden overscroll-contain"
      >
        <div style={{ height: `${ITEM_HEIGHT * 2}px` }} aria-hidden />
        {items.map((n) => {
          const isSelected = n === selected
          return (
            <button
              key={n}
              type="button"
              onClick={() => handleItemClick(n)}
              className={`w-full flex items-center justify-center snap-center transition-colors text-base tabular-nums ${
                isSelected ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"
              }`}
              style={{ height: `${ITEM_HEIGHT}px`, scrollSnapAlign: "center" }}
            >
              {pad2(n)}
            </button>
          )
        })}
        <div style={{ height: `${ITEM_HEIGHT * 2}px` }} aria-hidden />
      </div>
    </div>
  )
}

export const TimePicker24h = forwardRef<TimePickerHandle, TimePicker24hProps>(function TimePicker24h({
  value,
  onChange,
  error,
  placeholder = "--:--",
  disabled,
  minuteStep = 5,
  className = "",
}, ref) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null)
  const parsed = parseValue(value)
  const [hour, setHour] = useState<number>(parsed?.hour ?? 9)
  const [minute, setMinute] = useState<number>(parsed?.minute ?? 0)
  const popRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [mounted, setMounted] = useState(false)

  useImperativeHandle(ref, () => ({ close: () => setOpen(false) }))

  useLayoutEffect(() => {
    if (disabled && open) setOpen(false)
  }, [disabled])

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    const p = parseValue(value)
    if (p) {
      setHour(p.hour)
      setMinute(p.minute)
    }
  }, [value])

  const updatePosition = () => {
    const btn = btnRef.current
    if (!btn) return
    const rect = btn.getBoundingClientRect()
    const viewportH = window.innerHeight
    const viewportW = window.innerWidth
    const spaceBelow = viewportH - rect.bottom
    const spaceAbove = rect.top
    const popupH = POPUP_HEIGHT
    const openUp = spaceBelow < popupH + POPUP_GAP && spaceAbove > spaceBelow
    const top = openUp ? Math.max(8, rect.top - popupH - POPUP_GAP) : rect.bottom + POPUP_GAP
    const width = Math.max(rect.width, POPUP_WIDTH)
    let left = rect.left
    if (left + width > viewportW - 8) left = Math.max(8, viewportW - width - 8)
    setPos({ top, left, width })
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
        flushSync(() => setOpen(false))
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

  const hours = Array.from({ length: 24 }, (_, i) => i)
  const minutes = Array.from({ length: Math.floor(60 / minuteStep) }, (_, i) => i * minuteStep)

  const displayMinute = minutes.includes(minute)
    ? minute
    : minutes.reduce((best, m) => (Math.abs(m - minute) < Math.abs(best - minute) ? m : best), minutes[0])

  const confirm = () => {
    onChange(`${pad2(hour)}:${pad2(displayMinute)}`)
    setOpen(false)
  }

  const displayValue = parsed ? `${pad2(parsed.hour)}:${pad2(parsed.minute)}` : ""

  const popup = open && pos && mounted ? createPortal(
    <div
      ref={popRef}
      className="lg-glass-panel fixed z-[300] rounded-xl p-3 overflow-hidden"
      style={{ top: pos.top, left: pos.left, width: pos.width }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 mb-2 select-none">
        <WheelColumn items={hours} selected={hour} onSelect={setHour} ariaLabel="Horas" />
        <span className="text-xl font-semibold text-muted-foreground pb-1">:</span>
        <WheelColumn items={minutes} selected={displayMinute} onSelect={setMinute} ariaLabel="Minutos" />
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t border-border">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          className="text-white"
          style={{ backgroundColor: "var(--whatsapp-green)" }}
          onClick={confirm}
        >
          OK
        </Button>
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
        <span className={`tabular-nums ${displayValue ? "text-foreground" : "text-muted-foreground"}`}>
          {displayValue || placeholder}
        </span>
        <Clock className="h-4 w-4 text-muted-foreground flex-shrink-0" />
      </button>
      {popup}
    </div>
  )
})
