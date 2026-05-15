import { useEffect, useRef } from "react"
import { createClient } from "@/lib/supabase"

type Filter = { column: string; value: string | number }

export function useRealtimeRefresh(
  table: string | null | undefined,
  onChange: () => void,
  options?: { filter?: Filter; debounceMs?: number; enabled?: boolean },
) {
  const callbackRef = useRef(onChange)
  callbackRef.current = onChange

  const enabled = options?.enabled ?? true
  const debounceMs = options?.debounceMs ?? 250
  const filterKey = options?.filter ? `${options.filter.column}=eq.${options.filter.value}` : ""

  useEffect(() => {
    if (!enabled || !table) return
    const supabase = createClient()
    let timer: ReturnType<typeof setTimeout> | null = null
    const fire = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => callbackRef.current(), debounceMs)
    }
    const channelName = `realtime:${table}${filterKey ? `:${filterKey}` : ""}:${Math.random().toString(36).slice(2, 7)}`
    const channel = supabase.channel(channelName)
    const config: any = { event: "*", schema: "public", table }
    if (options?.filter) config.filter = `${options.filter.column}=eq.${options.filter.value}`
    channel.on("postgres_changes", config, fire).subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [table, filterKey, debounceMs, enabled])
}
