"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { MoreVertical, Sun, Moon, LogOut, User, Settings, BarChart3 } from "lucide-react"
import { signOut } from "@/lib/supabase"
import { useToast } from "@/hooks/use-toast"
import { useUserRole } from "@/lib/user-role-context"

interface DashboardHeaderProps {
  user?: any
  title?: string
  subtitle?: string
}

export function DashboardHeader({ user, title = "Resort Demo", subtitle = "Painel Administrativo" }: DashboardHeaderProps) {
  const router = useRouter()
  const { toast } = useToast()
  const { theme, setTheme } = useTheme()
  const { isAdmin, profile } = useUserRole()
  const [showMenu, setShowMenu] = useState(false)

  const handleLogout = async () => {
    setShowMenu(false)
    try {
      const { error } = await signOut()

      if (error) {
        toast({
          title: "Erro ao sair",
          description: error.message,
          variant: "destructive",
        })
      } else {
        toast({
          title: "Sessão encerrada",
          description: "Você saiu com sucesso.",
        })
        router.push("/")
      }
    } catch (error) {
      toast({
        title: "Erro ao sair",
        description: "Erro inesperado. Tente novamente.",
        variant: "destructive",
      })
    }
  }

  return (
    <>
      <header className="lg-glass-row bg-card/40">
        <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-bold text-foreground truncate">{title}</h1>
              {subtitle && (
                <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
          {/* Settings gear — visible to all signed-in users */}
          <button
            className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
            onClick={() => router.push("/dashboard/configuracoes")}
            title="Acessar Configurações"
            aria-label="Acessar Configurações"
          >
            <Settings className="h-5 w-5" />
          </button>

          {/* Reports (admin only) */}
          {isAdmin && (
            <button
              className="p-2 rounded-full hover:bg-secondary cursor-pointer text-muted-foreground transition-colors"
              onClick={() => router.push("/dashboard/relatorios")}
              title="Relatórios"
              aria-label="Relatórios"
            >
              <BarChart3 className="h-5 w-5" />
            </button>
          )}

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
                <div className="lg-glass-panel absolute right-0 top-full mt-1 z-50 rounded-xl py-1 min-w-[220px] overflow-hidden">
                  {/* User info */}
                  <div className="px-4 py-2.5 border-b border-border">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center flex-shrink-0">
                        <User className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="min-w-0">
                        {profile?.nome && (
                          <p className="text-sm font-medium truncate">{profile.nome}</p>
                        )}
                        <span className="text-xs text-muted-foreground truncate">{user?.email || "Admin"}</span>
                      </div>
                    </div>
                  </div>

                  {/* Theme toggle */}
                  <button
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer"
                    onClick={() => { setTheme(theme === "dark" ? "light" : "dark"); setShowMenu(false) }}
                  >
                    {theme === "dark" ? <Sun className="h-4 w-4 text-yellow-500" /> : <Moon className="h-4 w-4 text-blue-400" />}
                    {theme === "dark" ? "Modo claro" : "Modo escuro"}
                  </button>

                  {/* Separator */}
                  <div className="border-t border-border" />

                  {/* Logout */}
                  <button
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-secondary flex items-center gap-3 cursor-pointer text-red-500"
                    onClick={handleLogout}
                  >
                    <LogOut className="h-4 w-4" />
                    Sair
                  </button>
                </div>
              </>
            )}
          </div>
          </div>
        </div>
      </div>
      </header>
      <div className="lg-glass-divider" />
    </>
  )
}
