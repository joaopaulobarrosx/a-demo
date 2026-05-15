"use client"

import { Suspense, useEffect, useState, useRef, useCallback, useMemo } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { getCurrentUser, onAuthStateChange, getChatSessions, getChatMessages, markChatReadByPhone, getHospedes, updateHospedeStatus, updateHospedeField, type ChatSession, type ChatMessage } from "@/lib/supabase"
import { ArrowLeft, Search, X, User, ChevronLeft, Send, Lock, Unlock, MoreVertical, Tag, ChevronDown, Pin, PinOff, CheckCheck, FileText, Download, Loader2, CalendarCheck } from "lucide-react"
import { useLockBodyScroll } from "@/hooks/use-lock-body-scroll"
import { useRealtimeRefresh } from "@/hooks/use-realtime"
import { useToast } from "@/hooks/use-toast"

const BRAZIL_OFFSET_HOURS = -3

// ─── Date / Time helpers ─────────────────────────────────────────────────────

function toBrazilDate(ts: unknown): Date | null {
  if (!ts) return null
  try {
    const date = new Date(typeof ts === "number" ? (ts > 1e12 ? ts : ts * 1000) : ts as string)
    if (isNaN(date.getTime())) return null
    return new Date(date.getTime() + BRAZIL_OFFSET_HOURS * 60 * 60 * 1000)
  } catch {
    return null
  }
}

function extractTimestamp(msg: ChatMessage["message"]): unknown {
  return (msg as any).timestamp
    ?? (msg.additional_kwargs as any)?.timestamp
    ?? (msg.response_metadata as any)?.timestamp
    ?? null
}

function formatTime(msg: ChatMessage["message"]): string | null {
  const brazilDate = toBrazilDate(extractTimestamp(msg))
  if (!brazilDate) return null
  const hours = brazilDate.getUTCHours().toString().padStart(2, "0")
  const minutes = brazilDate.getUTCMinutes().toString().padStart(2, "0")
  return `${hours}:${minutes}`
}

function getDateKey(msg: ChatMessage["message"]): string | null {
  const brazilDate = toBrazilDate(extractTimestamp(msg))
  if (!brazilDate) return null
  const y = brazilDate.getUTCFullYear()
  const m = (brazilDate.getUTCMonth() + 1).toString().padStart(2, "0")
  const d = brazilDate.getUTCDate().toString().padStart(2, "0")
  return `${y}-${m}-${d}`
}

function formatDateLabel(dateKey: string): string {
  const now = new Date(Date.now() + BRAZIL_OFFSET_HOURS * 60 * 60 * 1000)
  const todayKey = `${now.getUTCFullYear()}-${(now.getUTCMonth() + 1).toString().padStart(2, "0")}-${now.getUTCDate().toString().padStart(2, "0")}`
  if (dateKey === todayKey) return "Hoje"

  const yesterday = new Date(now.getTime() - 86400000)
  const yesterdayKey = `${yesterday.getUTCFullYear()}-${(yesterday.getUTCMonth() + 1).toString().padStart(2, "0")}-${yesterday.getUTCDate().toString().padStart(2, "0")}`
  if (dateKey === yesterdayKey) return "Ontem"

  const [y, m, d] = dateKey.split("-")
  return `${d}/${m}/${y}`
}

// ─── General helpers ─────────────────────────────────────────────────────────

function formatPhone(phone: string): string {
  if (phone.length === 13) {
    return `+${phone.slice(0, 2)} (${phone.slice(2, 4)}) ${phone.slice(4, 9)}-${phone.slice(9)}`
  }
  if (phone.length === 12) {
    return `+${phone.slice(0, 2)} (${phone.slice(2, 4)}) ${phone.slice(4, 8)}-${phone.slice(8)}`
  }
  return phone
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max) + "..."
}

// ─── Conversation List (sidebar) ─────────────────────────────────────────────

type ChatFilter = "all" | "locked" | "unread"

function formatSessionTime(ts: string | null): string | null {
  if (!ts) return null
  try {
    const num = Number(ts)
    const date = new Date(isNaN(num) ? ts : (num > 1e12 ? num : num * 1000))
    if (isNaN(date.getTime())) return null
    const brazil = new Date(date.getTime() + (-3) * 60 * 60 * 1000)
    return `${brazil.getUTCHours().toString().padStart(2, "0")}:${brazil.getUTCMinutes().toString().padStart(2, "0")}`
  } catch { return null }
}

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((t: unknown) => typeof t === "string" && t.trim())
    return []
  } catch {
    return []
  }
}

function previewLabel(session: ChatSession, fallback: string): string {
  if (!session.last_media_kind) return fallback
  if (session.last_media_kind === "audio") return "Áudio"
  if (session.last_media_kind === "image") return "Imagem"
  return session.last_media_filename || "Documento"
}

function ConversationList({
  sessions,
  activeSessionId,
  onSelect,
  search,
  onSearchChange,
  filter,
  onSetFilter,
  onBack,
  onLockAll,
  onUnlockAll,
  onTogglePin,
  onMarkAsRead,
  onMarkAllAsRead,
}: {
  sessions: ChatSession[]
  activeSessionId: string | null
  onSelect: (session: ChatSession) => void
  search: string
  onSearchChange: (val: string) => void
  filter: ChatFilter
  onSetFilter: (f: ChatFilter) => void
  onBack: () => void
  onLockAll: () => void
  onUnlockAll: () => void
  onTogglePin: (session: ChatSession) => void
  onMarkAsRead: (session: ChatSession) => void
  onMarkAllAsRead: () => void
}) {
  const [showMenu, setShowMenu] = useState(false)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [showTagDropdown, setShowTagDropdown] = useState(false)
  const [bulkAction, setBulkAction] = useState<"lock" | "unlock" | null>(null)
  const [contextMenuSession, setContextMenuSession] = useState<string | null>(null)
  useLockBodyScroll(!!bulkAction)

  const allTags = [...new Set(sessions.flatMap((s) => parseTags(s.tags)))].sort()
  const allLocked = sessions.length > 0 && sessions.every((s) => s.trava)
  const allUnlocked = sessions.every((s) => !s.trava)

  const filtered = sessions.filter((s) => {
    if (filter === "locked" && !s.trava) return false
    if (filter === "unread" && s.unread_count === 0) return false
    if (selectedTag && !parseTags(s.tags).includes(selectedTag)) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return s.name.toLowerCase().includes(q) || s.phone.includes(q)
  })

  return (
    <div className="flex flex-col h-full">
      {/* Sidebar header */}
      <div className="px-4 py-3 bg-card flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-1.5 rounded-full hover:bg-secondary transition-colors cursor-pointer text-muted-foreground hover:text-foreground"
            title="Voltar"
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
          <h2 className="text-lg font-semibold">Conversas</h2>
        </div>
        {/* 3-dot menu */}
        <div className="relative">
          <button
            className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
            onClick={() => setShowMenu(!showMenu)}
          >
            <MoreVertical className="h-5 w-5" />
          </button>
          {showMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
              <div className="absolute right-0 top-full mt-1 z-50 lg-glass-panel rounded-xl overflow-hidden py-1 min-w-[200px]">
                {sessions.some((s) => s.unread_count > 0) && (
                  <button
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer"
                    onClick={() => { setShowMenu(false); onMarkAllAsRead() }}
                  >
                    <CheckCheck className="h-4 w-4 text-[var(--whatsapp-green)]" />
                    Marcar todas como lidas
                  </button>
                )}
                {!allLocked && (
                  <button
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer"
                    onClick={() => { setShowMenu(false); setBulkAction("lock") }}
                  >
                    <Lock className="h-4 w-4 text-[var(--accent-orange)]" />
                    Travar todas
                  </button>
                )}
                {!allUnlocked && (
                  <button
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer"
                    onClick={() => { setShowMenu(false); setBulkAction("unlock") }}
                  >
                    <Unlock className="h-4 w-4 text-[var(--accent-green)]" />
                    Destravar todas
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Search + filters */}
      <div className="px-3 py-2 flex-shrink-0 space-y-2">
        <div className="relative">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <input
            className="h-9 w-full pl-9 pr-7 rounded-xl bg-secondary text-sm focus:outline-none placeholder:text-muted-foreground"
            placeholder="Buscar por nome ou telefone..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {search && (
            <button
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => onSearchChange("")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filter tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          {(["all", "locked", "unread"] as ChatFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => onSetFilter(f)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border ${
                filter === f
                  ? "bg-[var(--chat-bubble-out)] border-[var(--chat-bubble-out-border)] text-[var(--chat-bubble-out-fg)]"
                  : "border-border text-muted-foreground hover:text-foreground hover:border-foreground/30"
              }`}
            >
              {f === "all" ? "Todas" : f === "locked" ? "Travadas" : "Não lidas"}
            </button>
          ))}
          {/* Tag filter */}
          {allTags.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setShowTagDropdown((v) => !v)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border flex items-center gap-1.5 ${
                  selectedTag
                    ? "bg-[var(--accent-blue)] border-[var(--accent-blue)] text-white"
                    : "border-border text-muted-foreground hover:text-foreground hover:border-foreground/30"
                }`}
              >
                <Tag className="h-3 w-3" />
                {selectedTag || "Tags"}
                <ChevronDown className="h-3 w-3" />
              </button>
              {showTagDropdown && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowTagDropdown(false)} />
                  <div className="absolute left-0 top-full mt-1 z-50 min-w-[160px] max-h-[200px] overflow-y-auto lg-glass-panel rounded-xl py-1">
                    <button
                      className="w-full text-left px-3 py-1.5 text-sm hover:bg-muted transition-colors cursor-pointer text-muted-foreground"
                      onClick={() => { setSelectedTag(null); setShowTagDropdown(false) }}
                    >
                      Todas as tags
                    </button>
                    {allTags.map((tag) => (
                      <button
                        key={tag}
                        className={`w-full text-left px-3 py-1.5 text-sm hover:bg-muted transition-colors cursor-pointer ${selectedTag === tag ? "text-[var(--accent-blue)] font-medium" : ""}`}
                        onClick={() => { setSelectedTag(tag); setShowTagDropdown(false) }}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-2">
        {filtered.length === 0 ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
            Nenhuma conversa encontrada
          </div>
        ) : (
          filtered.map((session) => {
            const needsReply = session.trava && session.last_message_type === "human"
            const isActive = activeSessionId === session.session_id
            const timeStr = formatSessionTime(session.last_timestamp)
            const hasUnread = session.unread_count > 0
            return (
              <button
                key={session.session_id}
                className={`w-full text-left px-4 py-3.5 rounded-2xl transition-colors cursor-pointer group ${
                  isActive ? "bg-accent" : "hover:bg-secondary/70"
                }`}
                onClick={() => onSelect(session)}
              >
                <div className="flex items-center gap-3">
                  <div className={`flex-shrink-0 w-11 h-11 rounded-full flex items-center justify-center ${
                    session.trava ? "bg-[var(--accent-orange)]/20" : "bg-[var(--whatsapp-green)]/20"
                  }`}>
                    {session.trava ? (
                      <Lock className="h-4 w-4 text-[var(--accent-orange)]" />
                    ) : (
                      <User className="h-5 w-5 text-[var(--whatsapp-green)]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`font-semibold text-[15px] truncate ${hasUnread ? "text-foreground" : ""}`}>{session.name}</span>
                        {session.trava && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-orange)]/15 text-[var(--accent-orange)] font-medium flex-shrink-0">
                            Travada
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                        {needsReply && !hasUnread && (
                          <span className="w-2 h-2 rounded-full bg-[var(--accent-orange)] animate-pulse" />
                        )}
                        {timeStr && (
                          <span className={`text-[13px] ${hasUnread ? "text-[var(--whatsapp-green)] font-semibold" : needsReply ? "text-[var(--accent-orange)]" : "text-muted-foreground"}`}>
                            {timeStr}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-1">
                      <p className={`text-[13px] truncate flex-1 min-w-0 ${hasUnread ? "text-foreground font-medium" : needsReply ? "text-[var(--accent-orange)] font-medium" : "text-muted-foreground"}`}>
                        {session.last_message_type === "ai" ? "Você: " : ""}
                        {truncate(previewLabel(session, session.last_message), 55)}
                      </p>
                      <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                        {session.chat_fixed && (
                          <Pin className="h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                        )}
                        {hasUnread && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center text-[11px] font-bold bg-[var(--whatsapp-green)] text-white pointer-events-none">
                            {session.unread_count > 99 ? "99+" : session.unread_count}
                          </span>
                        )}
                        <div className="hidden group-hover:block">
                          <div className="relative">
                            <ChevronDown
                              className="h-4 w-4 text-muted-foreground cursor-pointer hover:text-foreground"
                              onClick={(e) => { e.stopPropagation(); setContextMenuSession(contextMenuSession === session.session_id ? null : session.session_id) }}
                            />
                            {contextMenuSession === session.session_id && (
                              <>
                                <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setContextMenuSession(null) }} />
                                <div className="absolute right-0 top-full mt-1 z-50 lg-glass-panel rounded-xl overflow-hidden py-1 whitespace-nowrap">
                                  {session.unread_count > 0 && (
                                    <button
                                      className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer"
                                      onClick={(e) => { e.stopPropagation(); setContextMenuSession(null); onMarkAsRead(session) }}
                                    >
                                      <CheckCheck className="h-4 w-4 text-[var(--whatsapp-green)]" />
                                      Marcar como lida
                                    </button>
                                  )}
                                  <button
                                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer"
                                    onClick={(e) => { e.stopPropagation(); setContextMenuSession(null); onTogglePin(session) }}
                                  >
                                    {session.chat_fixed ? <PinOff className="h-4 w-4 text-muted-foreground" /> : <Pin className="h-4 w-4 text-muted-foreground" />}
                                    {session.chat_fixed ? "Desafixar" : "Fixar"}
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>

      {/* Bulk lock/unlock confirmation modal */}
      {bulkAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setBulkAction(null)}>
          <div className="fixed inset-0 lg-glass-overlay" />
          <div className="relative z-10 w-full max-w-sm mx-4 lg-glass-panel rounded-2xl overflow-hidden p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-2">
              {bulkAction === "lock" ? "Travar todas" : "Destravar todas"}
            </h3>
            <p className="text-sm text-muted-foreground mb-5">
              {bulkAction === "lock"
                ? "Tem certeza que deseja travar todas as conversas? O bot será pausado em todas elas."
                : "Tem certeza que deseja destravar todas as conversas? O bot retomará o atendimento automático."}
            </p>
            <div className="flex justify-end gap-3">
              <button
                className="px-4 py-2 text-sm rounded-xl border border-border hover:bg-muted cursor-pointer"
                onClick={() => setBulkAction(null)}
              >
                Cancelar
              </button>
              <button
                className={`px-4 py-2 text-sm rounded-xl text-white cursor-pointer ${
                  bulkAction === "lock" ? "bg-[var(--accent-orange)] hover:opacity-90" : "bg-[var(--whatsapp-green)] hover:opacity-90"
                }`}
                onClick={() => {
                  if (bulkAction === "lock") onLockAll()
                  else onUnlockAll()
                  setBulkAction(null)
                }}
              >
                {bulkAction === "lock" ? "Travar todas" : "Destravar todas"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Media Bubble ─────────────────────────────────────────────────────────────

type MediaKind = "audio" | "image" | "document"
type MediaPayload = NonNullable<ChatMessage["message"]["media"]>

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>()

function invalidateSignedUrl(path: string) {
  signedUrlCache.delete(path)
}

async function getSignedMediaUrl(path: string, force = false): Promise<string | null> {
  if (!force) {
    const cached = signedUrlCache.get(path)
    if (cached && cached.expiresAt > Date.now() + 30_000) return cached.url
  }
  try {
    const res = await fetch("/api/chat/media-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    })
    if (!res.ok) return null
    const json = (await res.json()) as { url?: string; expires_in?: number }
    if (!json.url) return null
    const ttl = (json.expires_in ?? 300) * 1000
    signedUrlCache.set(path, { url: json.url, expiresAt: Date.now() + ttl })
    return json.url
  } catch {
    return null
  }
}

function MediaBubble({
  media,
  isAi,
  onPreview,
}: {
  media: MediaPayload
  isAi: boolean
  onPreview: (m: MediaPayload, url: string) => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    const force = reloadKey > 0
    getSignedMediaUrl(media.storage_path, force).then((signed) => {
      if (cancelled) return
      if (!signed) setFailed(true)
      else setUrl(signed)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [media.storage_path, reloadKey])

  const handleElementError = useCallback(() => {
    invalidateSignedUrl(media.storage_path)
    setReloadKey((k) => k + 1)
  }, [media.storage_path])

  const mutedFg = isAi ? "text-[var(--chat-bubble-out-fg-faint)]" : "text-muted-foreground"

  if (loading) {
    return (
      <div className={`flex items-center gap-2 py-1 ${mutedFg}`}>
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="text-[13px]">Carregando…</span>
      </div>
    )
  }

  if (failed || !url) {
    return (
      <button
        type="button"
        onClick={() => { invalidateSignedUrl(media.storage_path); setReloadKey((k) => k + 1) }}
        className={`flex items-center gap-2 py-1 cursor-pointer hover:underline ${mutedFg}`}
      >
        <span className="text-[13px]">Mídia indisponível — toque pra tentar de novo</span>
      </button>
    )
  }

  if (media.kind === "image") {
    return (
      <button
        type="button"
        onClick={async () => {
          const fresh = await getSignedMediaUrl(media.storage_path, true)
          onPreview(media, fresh ?? url)
        }}
        className="block cursor-pointer rounded-lg overflow-hidden focus:outline-none focus:ring-2 focus:ring-[var(--whatsapp-green)]/60"
      >
        <img
          src={url}
          alt="Imagem recebida"
          className="block max-w-full max-h-72 w-auto h-auto"
          loading="lazy"
          onError={handleElementError}
        />
      </button>
    )
  }

  if (media.kind === "audio") {
    return (
      <audio
        controls
        preload="auto"
        src={url}
        className="h-9 w-[260px] max-w-full"
        onError={handleElementError}
      />
    )
  }

  const filename = media.filename || "arquivo"
  return (
    <button
      type="button"
      onClick={async () => {
        const fresh = await getSignedMediaUrl(media.storage_path, true)
        onPreview(media, fresh ?? url)
      }}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border cursor-pointer text-left ${
        isAi ? "border-[var(--chat-bubble-out-border)] hover:bg-[var(--chat-bubble-out-fg)]/5" : "border-border hover:bg-muted/50"
      } transition-colors min-w-[220px] max-w-[320px]`}
    >
      <FileText className={`h-5 w-5 flex-shrink-0 ${isAi ? "text-[var(--chat-bubble-out-fg-muted)]" : "text-[var(--accent-blue)]"}`} />
      <div className="flex-1 min-w-0">
        <p className={`text-[13.5px] truncate ${isAi ? "text-[var(--chat-bubble-out-fg)]" : "text-foreground"}`}>{filename}</p>
        <p className={`text-[11.5px] ${mutedFg}`}>{media.mime_type ?? "Documento"}</p>
      </div>
    </button>
  )
}

function stripImageTranscriptPrefix(content: string, kind?: MediaKind): string {
  if (kind !== "image") return content
  return content.replace(/^\s*Imagem recebida:\s*/i, "")
}

// ─── Media Preview Modal ─────────────────────────────────────────────────────

function MediaPreviewModal({
  media,
  url,
  onClose,
}: {
  media: MediaPayload
  url: string
  onClose: () => void
}) {
  const [currentUrl, setCurrentUrl] = useState(url)
  const [reloadKey, setReloadKey] = useState(0)
  const [imgFailed, setImgFailed] = useState(false)

  useLockBodyScroll()
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", handleEsc)
    return () => window.removeEventListener("keydown", handleEsc)
  }, [onClose])

  useEffect(() => {
    if (reloadKey === 0) return
    let cancelled = false
    setImgFailed(false)
    invalidateSignedUrl(media.storage_path)
    getSignedMediaUrl(media.storage_path, true).then((fresh) => {
      if (!cancelled && fresh) setCurrentUrl(fresh)
    })
    return () => { cancelled = true }
  }, [reloadKey, media.storage_path])

  const filename =
    media.filename
    || (media.kind === "image" ? "imagem.jpg" : media.kind === "document" ? "documento" : "arquivo")

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/85 backdrop-blur-sm" />
      <div
        className="relative z-10 w-full h-full max-w-[95vw] max-h-[95vh] flex flex-col lg-glass-panel rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
          <p className="text-sm font-medium truncate pr-4">{filename}</p>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border hover:bg-muted cursor-pointer flex items-center gap-1.5"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Recarregar
            </button>
            <a
              href={currentUrl}
              download={filename}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border hover:bg-muted cursor-pointer flex items-center gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar
            </a>
            <button
              className="p-1.5 rounded-lg hover:bg-muted cursor-pointer text-muted-foreground"
              onClick={onClose}
              aria-label="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 bg-black/20 flex items-center justify-center overflow-auto">
          {media.kind === "image" ? (
            imgFailed ? (
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="text-sm text-muted-foreground hover:underline cursor-pointer"
              >
                Falha ao carregar imagem — clique pra tentar de novo
              </button>
            ) : (
              <img
                src={currentUrl}
                alt={filename}
                className="max-w-full max-h-full object-contain"
                onError={() => setImgFailed(true)}
              />
            )
          ) : media.kind === "document" ? (
            <iframe
              key={reloadKey}
              src={currentUrl}
              title={filename}
              className="w-full h-full bg-white"
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}

// ─── Date Separator Bubble ────────────────────────────────────────────────────

function DateBubble({ label }: { label: string }) {
  return (
    <div className="flex justify-center my-3">
      <span className="px-3 py-1.5 rounded-xl bg-secondary text-[12.5px] font-medium text-muted-foreground shadow-sm">
        {label}
      </span>
    </div>
  )
}

// ─── Chat View ────────────────────────────────────────────────────────────────

function ChatView({
  session,
  messages,
  loading,
  onBack,
  onSendMessage,
  sending,
  onToggleLock,
  onViewReservation,
}: {
  session: ChatSession
  messages: ChatMessage[]
  loading: boolean
  onBack: () => void
  onSendMessage: (text: string) => Promise<void>
  sending: boolean
  onToggleLock: () => void
  onViewReservation: () => void
}) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const [inputText, setInputText] = useState("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [showLockConfirm, setShowLockConfirm] = useState(false)
  const [previewMedia, setPreviewMedia] = useState<{ media: MediaPayload; url: string } | null>(null)
  useLockBodyScroll(showLockConfirm)

  const handlePreviewMedia = useCallback(
    (m: MediaPayload, url: string) => setPreviewMedia({ media: m, url }),
    [],
  )

  const windowExpired = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].message.type === "human") {
        const ts = extractTimestamp(messages[i].message)
        if (!ts) break
        const num = typeof ts === "number" ? (ts > 1e12 ? ts : ts * 1000) : new Date(ts as string).getTime()
        if (isNaN(num)) break
        return Date.now() - num > 24 * 60 * 60 * 1000
      }
    }
    return false
  }, [messages])

  const sid = session.session_id
  useEffect(() => {
    const container = messagesContainerRef.current
    if (!container) return
    const snap = () => { container.scrollTop = container.scrollHeight }
    snap()
    const start = performance.now()
    let frameId: number
    const loop = () => {
      snap()
      if (performance.now() - start < 1000) {
        frameId = requestAnimationFrame(loop)
      }
    }
    frameId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frameId)
  }, [sid])

  useEffect(() => {
    const container = messagesContainerRef.current
    if (!container) return
    const distFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight
    if (distFromBottom < 250) {
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
      })
    }
  }, [messages.length])

  const handleSend = async () => {
    const text = inputText.trim()
    if (!text || sending) return
    setInputText("")
    if (textareaRef.current) textareaRef.current.style.height = "40px"
    await onSendMessage(text)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value)
    const el = e.target
    el.style.height = "40px"
    el.style.height = Math.min(el.scrollHeight, 120) + "px"
  }

  let lastDateKey: string | null = null

  return (
    <div className="flex flex-col h-full">
      {/* Chat header */}
      <div className="px-4 py-2 bg-card flex items-center gap-3 flex-shrink-0">
        <button
          className="md:hidden p-1 rounded-full hover:bg-secondary cursor-pointer"
          onClick={onBack}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center flex-shrink-0">
          <User className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-[16px]">{session.name}</p>
          <p className="text-[13px] text-muted-foreground">{formatPhone(session.phone)}</p>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-0.5 sm:gap-1">
          <button
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-xs font-medium hover:bg-secondary transition-colors cursor-pointer text-muted-foreground hover:text-foreground"
            onClick={onViewReservation}
            title="Ver reservas do hóspede"
          >
            <CalendarCheck className="h-3.5 w-3.5 text-[var(--resort-gold)]" />
            <span className="hidden lg:inline">Reservas</span>
          </button>
          <button
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-xs font-medium hover:bg-secondary transition-colors cursor-pointer text-muted-foreground hover:text-foreground"
            onClick={() => setShowLockConfirm(true)}
            title={session.trava ? "Destravar conversa" : "Travar conversa"}
          >
            {session.trava
              ? <Unlock className="h-3.5 w-3.5 text-[var(--accent-orange)]" />
              : <Lock className="h-3.5 w-3.5 text-[var(--accent-orange)]" />}
            <span className="hidden lg:inline">{session.trava ? "Destravar" : "Travar"}</span>
          </button>
        </div>
      </div>

      {/* Locked banner */}
      {session.trava && (
        <div className="px-4 py-2 bg-[var(--accent-orange)]/10 border-b border-[var(--accent-orange)]/20 flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 text-[var(--accent-orange)] flex-shrink-0" />
          <span className="text-xs text-[var(--accent-orange)] font-medium">
            Conversa travada — atendimento humano ativo. Destrave para o bot retomar.
          </span>
        </div>
      )}

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-2"
      >
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[var(--whatsapp-green)]"></div>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
            Nenhuma mensagem ainda
          </div>
        ) : (
          messages.map((msg) => {
            const isAi = msg.message.type === "ai"
            const time = formatTime(msg.message)
            const dateKey = getDateKey(msg.message)

            let showDateBubble = false
            if (dateKey && dateKey !== lastDateKey) {
              showDateBubble = true
              lastDateKey = dateKey
            }

            return (
              <div key={msg.id}>
                {showDateBubble && dateKey && <DateBubble label={formatDateLabel(dateKey)} />}
                <div className={`flex ${isAi ? "justify-end" : "justify-start"}`}>
                  <div className={`relative max-w-[65%] rounded-xl px-3 py-2 shadow-sm ${
                    isAi
                      ? "bg-[var(--chat-bubble-out)] text-[var(--chat-bubble-out-fg)] rounded-tr-none"
                      : "bg-secondary text-foreground rounded-tl-none"
                  }`}>
                    <span
                      className="absolute top-0 w-0 h-0"
                      style={isAi ? {
                        right: "-8px",
                        borderLeft: "8px solid var(--chat-bubble-out)",
                        borderTop: "0px solid transparent",
                        borderBottom: "10px solid transparent",
                      } : {
                        left: "-8px",
                        borderRight: "8px solid var(--secondary)",
                        borderTop: "0px solid transparent",
                        borderBottom: "10px solid transparent",
                      }}
                    />
                    <div className={`flex items-center gap-1.5 mb-0.5 ${isAi ? "justify-end" : ""}`}>
                      <span className="text-[13px] font-semibold text-[var(--whatsapp-green)]">
                        {isAi ? "Você" : session.name}
                      </span>
                    </div>
                    {(() => {
                      const m = msg.message.media
                      const c = msg.message.content
                      if (!m && !c) return null
                      const transcriptCls = `whitespace-pre-wrap break-words leading-[18px] font-normal text-[12.5px] italic ${
                        isAi ? "text-[var(--chat-bubble-out-fg-muted)]" : "text-muted-foreground"
                      }`
                      const plainCls = "whitespace-pre-wrap break-words leading-[19px] font-normal text-[14.2px]"

                      if (m?.kind === "image" && c) {
                        return (
                          <div className="flex gap-3 items-start">
                            <div className="flex-shrink-0">
                              <MediaBubble media={m} isAi={isAi} onPreview={handlePreviewMedia} />
                            </div>
                            <p className={`flex-1 min-w-0 self-center ${transcriptCls}`}>
                              {stripImageTranscriptPrefix(c, m.kind)}
                            </p>
                          </div>
                        )
                      }
                      if (m?.kind === "image") return <MediaBubble media={m} isAi={isAi} onPreview={handlePreviewMedia} />
                      if (m?.kind === "audio") {
                        return (
                          <>
                            <div className="mb-1"><MediaBubble media={m} isAi={isAi} onPreview={handlePreviewMedia} /></div>
                            {c && <p className={transcriptCls}>Transcrição: {c}</p>}
                          </>
                        )
                      }
                      if (m?.kind === "document") return <MediaBubble media={m} isAi={isAi} onPreview={handlePreviewMedia} />
                      return c ? <p className={plainCls}>{c}</p> : null
                    })()}
                    {time && (
                      <div className="flex mt-1 justify-end">
                        <span className={`text-[13px] ${isAi ? "text-[var(--chat-bubble-out-fg-faint)]" : "text-muted-foreground"}`}>
                          {time}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Message input */}
      <div className="border-t border-border flex-shrink-0 bg-card">
        {windowExpired && (
          <div className="px-4 py-2 bg-[var(--accent-orange)]/10 border-b border-[var(--accent-orange)]/20 text-xs text-[var(--accent-orange)] flex items-center gap-2">
            <span className="text-base leading-none">⏱</span>
            Janela de 24h expirada — o hóspede precisa enviar uma mensagem primeiro para você poder responder gratuitamente.
          </div>
        )}
        <div className="px-2 sm:px-4 py-2 sm:py-2.5 flex items-end gap-1.5 sm:gap-2">
          <textarea
            ref={textareaRef}
            className={`flex-1 resize-none rounded-xl px-4 py-2.5 text-[14.2px] focus:outline-none placeholder:text-muted-foreground ${
              windowExpired ? "bg-muted/50 opacity-50 cursor-not-allowed" : "bg-input"
            }`}
            style={{ height: "40px", maxHeight: "120px" }}
            placeholder={windowExpired ? "Aguardando mensagem do hóspede..." : "Digite uma mensagem..."}
            value={inputText}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            disabled={sending || windowExpired}
          />
          <button
            className={`h-10 w-10 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
              inputText.trim() && !sending && !windowExpired
                ? "bg-[var(--whatsapp-green)] text-white hover:opacity-90 cursor-pointer"
                : "bg-muted text-muted-foreground cursor-not-allowed"
            }`}
            onClick={handleSend}
            disabled={!inputText.trim() || sending || windowExpired}
          >
            {sending ? (
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current"></div>
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Lock/Unlock confirmation dialog */}
      {showLockConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setShowLockConfirm(false)}>
          <div className="fixed inset-0 lg-glass-overlay" />
          <div className="relative z-10 w-full max-w-sm mx-4 lg-glass-panel rounded-2xl overflow-hidden p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-2">
              {session.trava ? "Destravar conversa" : "Travar conversa"}
            </h3>
            <p className="text-sm text-muted-foreground mb-5">
              {session.trava
                ? `Destravar a conversa de ${session.name}? O bot retomará o atendimento automático.`
                : `Travar a conversa de ${session.name}? O bot será pausado e você assumirá o atendimento.`}
            </p>
            <div className="flex justify-end gap-3">
              <button
                className="px-4 py-2 text-sm rounded-xl border border-border hover:bg-muted cursor-pointer"
                onClick={() => setShowLockConfirm(false)}
              >
                Cancelar
              </button>
              <button
                className={`px-4 py-2 text-sm rounded-xl text-white cursor-pointer ${
                  session.trava ? "bg-[var(--whatsapp-green)] hover:opacity-90" : "bg-[var(--accent-orange)] hover:opacity-90"
                }`}
                onClick={() => { setShowLockConfirm(false); onToggleLock() }}
              >
                {session.trava ? "Destravar" : "Travar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {previewMedia && (
        <MediaPreviewModal
          media={previewMedia.media}
          url={previewMedia.url}
          onClose={() => setPreviewMedia(null)}
        />
      )}
    </div>
  )
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyChat() {
  return (
    <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
      <h3 className="text-lg font-semibold text-foreground mb-1">Conversas WhatsApp</h3>
      <p className="text-sm">Selecione uma conversa para começar</p>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

function ChatPageInner() {
  const { toast } = useToast()
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()
  const searchParams = useSearchParams()

  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState("")
  const [mobileShowChat, setMobileShowChat] = useState(false)
  const [chatFilter, setChatFilter] = useState<ChatFilter>("all")
  const phoneAutoSelected = useRef(false)

  const activeSessionRef = useRef(activeSession)
  activeSessionRef.current = activeSession

  // Auth check
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const { user, error } = await getCurrentUser()
        if (user && !error) {
          setIsAuthenticated(true)
        } else {
          router.push("/")
        }
      } catch {
        router.push("/")
      } finally {
        setIsLoading(false)
      }
    }
    checkAuth()

    let subscription: any = null
    const setupAuthListener = async () => {
      const { data } = await onAuthStateChange((user) => {
        if (user) setIsAuthenticated(true)
        else { setIsAuthenticated(false); router.push("/") }
      })
      subscription = data.subscription
    }
    setupAuthListener()
    return () => { subscription?.unsubscribe() }
  }, [router])

  // Load sessions
  const loadSessions = useCallback(async () => {
    const data = await getChatSessions()
    setSessions(data)
    setSessionsLoading(false)
  }, [])

  useEffect(() => {
    if (!isAuthenticated) return
    setSessionsLoading(true)
    loadSessions()
  }, [isAuthenticated, loadSessions])

  useRealtimeRefresh("n8n_chat_histories", loadSessions, { enabled: isAuthenticated, debounceMs: 300 })
  useRealtimeRefresh("hospedes", loadSessions, { enabled: isAuthenticated, debounceMs: 500 })

  // Auto-select from ?phone= param
  useEffect(() => {
    if (phoneAutoSelected.current || sessionsLoading || sessions.length === 0) return
    const phoneParam = searchParams.get("phone")
    if (!phoneParam) return

    const cleanPhone = phoneParam.replace(/\D/g, "")
    const match = sessions.find((s) => s.phone.replace(/\D/g, "") === cleanPhone)
    if (match) {
      phoneAutoSelected.current = true
      handleSelectSession(match)
    }
  }, [sessions, sessionsLoading, searchParams])

  // Realtime messages for active session
  const reloadActiveMessages = useCallback(async () => {
    const current = activeSessionRef.current
    if (!current) return
    const msgs = await getChatMessages(current.session_id)
    setMessages(msgs)
    if (msgs.length > 0) {
      const latestId = msgs[msgs.length - 1].id
      markChatReadByPhone(current.phone, latestId).catch(console.error)
      setSessions((prev) =>
        prev.map((s) =>
          s.session_id === current.session_id
            ? { ...s, unread_count: 0, last_id: Math.max(s.last_id, latestId) }
            : s,
        ),
      )
    }
  }, [])

  useRealtimeRefresh("n8n_chat_histories", reloadActiveMessages, {
    enabled: isAuthenticated && !!activeSession,
    debounceMs: 150,
  })

  const handleSelectSession = useCallback(async (session: ChatSession) => {
    setActiveSession(session)
    setMobileShowChat(true)
    setMessagesLoading(true)
    const msgs = await getChatMessages(session.session_id)
    setMessages(msgs)
    setMessagesLoading(false)
    if (session.unread_count > 0) {
      markChatReadByPhone(session.phone, session.last_id).catch(console.error)
      setSessions((prev) =>
        prev.map((s) => s.session_id === session.session_id ? { ...s, unread_count: 0 } : s)
      )
    }
  }, [])

  const handleMarkAsRead = useCallback(async (session: ChatSession) => {
    await markChatReadByPhone(session.phone, session.last_id)
    setSessions((prev) =>
      prev.map((s) => s.session_id === session.session_id ? { ...s, unread_count: 0 } : s)
    )
  }, [])

  const handleMarkAllAsRead = useCallback(async () => {
    const unread = sessions.filter((s) => s.unread_count > 0)
    await Promise.all(unread.map((s) => markChatReadByPhone(s.phone, s.last_id)))
    setSessions((prev) => prev.map((s) => ({ ...s, unread_count: 0 })))
  }, [sessions])

  const handleBack = useCallback(() => setMobileShowChat(false), [])

  // Send message via n8n webhook
  const handleSendMessage = useCallback(async (text: string) => {
    if (!activeSession) return
    setSending(true)
    try {
      const res = await fetch("/api/chat/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: activeSession.phone,
          sessionId: activeSession.session_id,
          message: text,
        }),
      })

      const result = await res.json()
      if (!res.ok) {
        toast({ title: "Erro ao enviar", description: result.error || "Erro desconhecido", variant: "destructive" })
        return
      }

      const msgs = await getChatMessages(activeSession.session_id)
      setMessages(msgs)
      setSessions((prev) =>
        prev.map((s) =>
          s.session_id === activeSession.session_id
            ? { ...s, last_message: text, last_message_type: "ai" as const, last_media_kind: null, last_media_filename: null, message_count: s.message_count + 1 }
            : s
        )
      )
    } catch (err) {
      toast({ title: "Erro de conexão", variant: "destructive" })
      console.error(err)
    } finally {
      setSending(false)
    }
  }, [activeSession, toast])

  const handleToggleLock = useCallback(async () => {
    if (!activeSession) return
    const hospedes = await getHospedes()
    const hospede = hospedes.find((h) => h.telefone === activeSession.phone)
    if (!hospede) return

    const newTrava = !hospede.trava
    const success = await updateHospedeStatus(hospede.id, newTrava)
    if (success) {
      setActiveSession((prev) => prev ? { ...prev, trava: newTrava } : prev)
      setSessions((prev) =>
        prev.map((s) => s.session_id === activeSession.session_id ? { ...s, trava: newTrava } : s)
      )
    }
  }, [activeSession])

  const handleLockAll = useCallback(async () => {
    const hospedes = await getHospedes()
    const unlocked = hospedes.filter((h) => !h.trava && sessions.some((s) => s.phone === h.telefone))
    await Promise.all(unlocked.map((h) => updateHospedeStatus(h.id, true)))
    setSessions((prev) => prev.map((s) => ({ ...s, trava: true })))
    if (activeSession) setActiveSession((prev) => prev ? { ...prev, trava: true } : prev)
  }, [sessions, activeSession])

  const handleUnlockAll = useCallback(async () => {
    const hospedes = await getHospedes()
    const locked = hospedes.filter((h) => h.trava && sessions.some((s) => s.phone === h.telefone))
    await Promise.all(locked.map((h) => updateHospedeStatus(h.id, false)))
    setSessions((prev) => prev.map((s) => ({ ...s, trava: false })))
    if (activeSession) setActiveSession((prev) => prev ? { ...prev, trava: false } : prev)
  }, [sessions, activeSession])

  const handleTogglePin = useCallback(async (session: ChatSession) => {
    const hospedes = await getHospedes()
    const hospede = hospedes.find((h) => h.telefone === session.phone)
    if (!hospede) return
    const newFixed = !session.chat_fixed
    const success = await updateHospedeField(hospede.id, { chat_fixed: newFixed })
    if (success) {
      setSessions((prev) => {
        const updated = prev.map((s) => s.session_id === session.session_id ? { ...s, chat_fixed: newFixed } : s)
        return updated.sort((a, b) => {
          if (a.chat_fixed !== b.chat_fixed) return a.chat_fixed ? -1 : 1
          return b.last_id - a.last_id
        })
      })
      if (activeSession?.session_id === session.session_id) {
        setActiveSession((prev) => prev ? { ...prev, chat_fixed: newFixed } : prev)
      }
    }
  }, [activeSession])

  const handleViewReservation = useCallback(() => {
    if (!activeSession) return
    router.push(`/dashboard?phone=${activeSession.phone}`)
  }, [activeSession, router])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-muted-foreground">Carregando...</p>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) return null

  return (
    <div className="h-dvh flex bg-background overflow-hidden">
      {/* Sidebar */}
      <div
        className={`w-full md:w-[420px] md:min-w-[420px] bg-card flex-shrink-0 ${
          mobileShowChat ? "hidden md:flex md:flex-col" : "flex flex-col"
        }`}
      >
        {sessionsLoading ? (
          <div className="flex items-center justify-center py-10 flex-1">
            <div className="text-center">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[var(--whatsapp-green)] mx-auto"></div>
              <p className="mt-2 text-sm text-muted-foreground">Carregando conversas...</p>
            </div>
          </div>
        ) : (
          <ConversationList
            sessions={sessions}
            activeSessionId={activeSession?.session_id || null}
            onSelect={handleSelectSession}
            search={search}
            onSearchChange={setSearch}
            filter={chatFilter}
            onSetFilter={setChatFilter}
            onBack={() => router.push("/dashboard")}
            onLockAll={handleLockAll}
            onUnlockAll={handleUnlockAll}
            onTogglePin={handleTogglePin}
            onMarkAsRead={handleMarkAsRead}
            onMarkAllAsRead={handleMarkAllAsRead}
          />
        )}
      </div>

      <div className="lg-glass-divider-v hidden md:block" />

      {/* Chat area */}
      <div
        className={`flex-1 flex flex-col bg-background ${
          !mobileShowChat ? "hidden md:flex" : "flex"
        }`}
      >
        {activeSession ? (
          <ChatView
            session={activeSession}
            messages={messages}
            loading={messagesLoading}
            onBack={handleBack}
            onSendMessage={handleSendMessage}
            sending={sending}
            onToggleLock={handleToggleLock}
            onViewReservation={handleViewReservation}
          />
        ) : (
          <EmptyChat />
        )}
      </div>
    </div>
  )
}

export default function ChatPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    }>
      <ChatPageInner />
    </Suspense>
  )
}
