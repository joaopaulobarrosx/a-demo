"use client"

import { useEffect } from "react"
import { X } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useLockBodyScroll } from "@/hooks/use-lock-body-scroll"

interface SettingsTopicModalProps {
  icon: LucideIcon
  title: string
  /** Bigger size for managers with lots of content. */
  size?: "md" | "lg" | "xl"
  /** When true, removes the inner padding so child Card chrome can hug the edges. */
  flush?: boolean
  onClose: () => void
  children: React.ReactNode
}

const SIZES: Record<NonNullable<SettingsTopicModalProps["size"]>, string> = {
  md: "max-w-2xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
}

export function SettingsTopicModal({
  icon: Icon,
  title,
  size = "lg",
  flush = false,
  onClose,
  children,
}: SettingsTopicModalProps) {
  useLockBodyScroll()

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start sm:items-center justify-center px-3 py-6 sm:px-4"
      onClick={onClose}
    >
      <div className="fixed inset-0 lg-glass-overlay" />
      <div
        className={`lg-glass-panel relative z-10 w-full ${SIZES[size]} rounded-2xl flex flex-col max-h-[92vh] overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="lg-glass-row flex items-center justify-between px-6 py-4 flex-shrink-0 relative z-[1]">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <h2 className="text-lg font-semibold truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="lg-glass-divider relative z-[1]" />
        <div className={`overflow-y-auto flex-1 relative z-[1] ${flush ? "" : "px-6 py-5"}`}>
          {children}
        </div>
      </div>
    </div>
  )
}
