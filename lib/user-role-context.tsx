"use client"

import { createContext, useContext, useState, useEffect, type ReactNode } from "react"
import { createClient, getUserProfile, upsertUserProfile, type UserProfile } from "./supabase"

interface UserRoleContextValue {
  profile: UserProfile | null
  loading: boolean
  isAdmin: boolean
  isFuncionario: boolean
  refresh: () => Promise<void>
}

const UserRoleContext = createContext<UserRoleContextValue | null>(null)

export function UserRoleProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setProfile(null)
      setLoading(false)
      return
    }

    let p = await getUserProfile(user.id)

    // Bootstrap: se o email bater com NEXT_PUBLIC_BOOTSTRAP_ADMIN_EMAIL,
    // promove automaticamente para admin no primeiro login.
    const bootstrapEmail = process.env.VITE_BOOTSTRAP_ADMIN_EMAIL?.toLowerCase()
    if (!p && bootstrapEmail && user.email?.toLowerCase() === bootstrapEmail) {
      await upsertUserProfile(user.id, {
        role: "admin",
        nome: user.user_metadata?.full_name || user.email?.split("@")[0] || "Admin",
        email: user.email,
      })
      p = await getUserProfile(user.id)
    } else if (!p) {
      // Usuário sem perfil (criado antes do trigger) — cria com role funcionario
      await upsertUserProfile(user.id, {
        role: "funcionario",
        nome: user.user_metadata?.full_name || user.email?.split("@")[0] || "Usuário",
        email: user.email ?? null,
      })
      p = await getUserProfile(user.id)
    } else if (p && !p.email && user.email) {
      await upsertUserProfile(user.id, { email: user.email })
      p = { ...p, email: user.email }
    }

    setProfile(p)
    setLoading(false)
  }

  useEffect(() => {
    load()
    const supabase = createClient()
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "TOKEN_REFRESHED") {
        load()
      } else if (event === "SIGNED_OUT") {
        setProfile(null)
        setLoading(false)
      }
    })
    return () => { data.subscription.unsubscribe() }
  }, [])

  return (
    <UserRoleContext.Provider value={{
      profile,
      loading,
      isAdmin: profile?.role === "admin",
      isFuncionario: profile?.role === "funcionario",
      refresh: load,
    }}>
      {children}
    </UserRoleContext.Provider>
  )
}

export function useUserRole() {
  const ctx = useContext(UserRoleContext)
  if (!ctx) throw new Error("useUserRole must be used within UserRoleProvider")
  return ctx
}
