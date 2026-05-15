"use client"

import type { LucideIcon } from "lucide-react"
import { ChevronRight } from "lucide-react"

interface SettingsTopicCardProps {
  icon: LucideIcon
  iconColor?: string
  title: string
  description: string
  /** Optional small badge (e.g. "1 pendente"). */
  badge?: { label: string; tone?: "warning" | "info" | "success" } | null
  onClick: () => void
}

const TONE_CLASSES: Record<NonNullable<NonNullable<SettingsTopicCardProps["badge"]>["tone"]>, string> = {
  warning: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/30",
  info: "bg-blue-500/15 text-blue-500 border-blue-500/30",
  success: "bg-[var(--whatsapp-green)]/15 text-[var(--whatsapp-green)] border-[var(--whatsapp-green)]/30",
}

export function SettingsTopicCard({
  icon: Icon,
  iconColor = "text-muted-foreground",
  title,
  description,
  badge,
  onClick,
}: SettingsTopicCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left w-full bg-transparent hover:bg-muted/40 transition-colors px-4 py-3.5 flex items-center gap-3.5 cursor-pointer group"
    >
      <div className={`w-9 h-9 rounded-lg bg-muted/50 flex items-center justify-center flex-shrink-0 ${iconColor}`}>
        <Icon className="h-[18px] w-[18px]" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-[14px] font-medium leading-tight">{title}</h3>
          {badge && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${TONE_CLASSES[badge.tone ?? "info"]}`}>
              {badge.label}
            </span>
          )}
        </div>
        <p className="text-[12.5px] text-muted-foreground mt-0.5 leading-snug">{description}</p>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground/60 flex-shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
    </button>
  )
}
