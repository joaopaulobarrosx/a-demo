"use client"

import { useEffect, useState, useCallback } from "react"
import { useRouter } from "next/navigation"
import { DashboardMetrics } from "@/components/dashboard-metrics"
import { ReservasTable } from "@/components/reservas-table"
import { HospedesTable } from "@/components/hospedes-table"
import { getCurrentUser, onAuthStateChange, getChatSessions, countUnreadLocked, type Hospede } from "@/lib/supabase"
import { useRealtimeRefresh } from "@/hooks/use-realtime"
import { useUserRole } from "@/lib/user-role-context"
import { ForcePasswordChangeModal } from "@/components/force-password-change-modal"
import { MessagesSquare, ChevronLeft } from "lucide-react"

export default function DashboardPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [refreshSignal, setRefreshSignal] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [newReservaHospede, setNewReservaHospede] = useState<Hospede | null>(null)
  const [showReservasOverlay, setShowReservasOverlay] = useState(false)
  const router = useRouter()
  const { profile, loading: roleLoading } = useUserRole()

  const handleDataChange = useCallback(() => setRefreshSignal((s) => s + 1), [])

  const loadUnread = useCallback(async () => {
    const sessions = await getChatSessions()
    setUnreadCount(countUnreadLocked(sessions))
  }, [])

  useEffect(() => { loadUnread() }, [loadUnread])
  useRealtimeRefresh("n8n_chat_histories", loadUnread)
  useRealtimeRefresh("hospedes", loadUnread, { debounceMs: 500 })

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const { user, error } = await getCurrentUser()
        if (user && !error) {
          setIsAuthenticated(true)
          setUser(user)
          if (user.user_metadata?.must_change_password) setMustChangePassword(true)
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
      try {
        const { data } = await onAuthStateChange((user) => {
          if (user) { setIsAuthenticated(true); setUser(user) }
          else { setIsAuthenticated(false); setUser(null); router.push("/") }
        })
        subscription = data.subscription
      } catch {}
    }
    setupAuthListener()
    return () => { if (subscription) subscription.unsubscribe() }
  }, [router])

  const handleNewReservaFromHospede = useCallback((h: Hospede) => {
    setNewReservaHospede(h)
    setShowReservasOverlay(true)
  }, [])

  const closeReservasOverlay = useCallback(() => {
    setShowReservasOverlay(false)
    setNewReservaHospede(null)
  }, [])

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
    <div className="min-h-screen bg-background">
      <main className="container mx-auto px-3 sm:px-4 py-4 sm:py-8 max-w-7xl">
        <div className="space-y-4 sm:space-y-8">
          <DashboardMetrics refreshSignal={refreshSignal} user={user} />

          <HospedesTable
            onDataChange={handleDataChange}
            onNewReserva={handleNewReservaFromHospede}
            onViewAllReservas={() => setShowReservasOverlay(true)}
          />
        </div>
      </main>

      {mustChangePassword && (
        <ForcePasswordChangeModal onComplete={() => setMustChangePassword(false)} />
      )}

      {/* Reservas full-screen overlay */}
      {showReservasOverlay && (
        <div className="fixed inset-0 z-40 bg-background overflow-y-auto">
          <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-8 max-w-7xl">
            <button
              onClick={closeReservasOverlay}
              className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
              Voltar para Clientes
            </button>
            <ReservasTable
              onDataChange={handleDataChange}
              prefilledHospede={newReservaHospede}
              onPrefilledConsumed={() => setNewReservaHospede(null)}
            />
          </div>
        </div>
      )}

      {/* WhatsApp Chat FAB */}
      <button
        onClick={() => router.push("/dashboard/chat")}
        className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-[var(--whatsapp-green)] text-white shadow-lg hover:shadow-xl hover:scale-105 transition-all flex items-center justify-center cursor-pointer"
      >
        <MessagesSquare className="h-6 w-6" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-[var(--accent-orange)] text-white flex items-center justify-center text-xs font-bold animate-pulse shadow-md">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  )
}
