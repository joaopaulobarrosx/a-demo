"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { getCurrentUser } from "@/lib/supabase"
import { useUserRole } from "@/lib/user-role-context"
import { QuartosManager } from "@/components/quartos-manager"
import { Button } from "@/components/ui/button"
import { ArrowLeft } from "lucide-react"

export default function QuartosPage() {
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()
  const { isAdmin, loading: roleLoading } = useUserRole()

  useEffect(() => {
    const check = async () => {
      const { user } = await getCurrentUser()
      if (!user) { router.push("/"); return }
      setIsLoading(false)
    }
    check()
  }, [router])

  useEffect(() => {
    if (!roleLoading && !isAdmin) router.push("/dashboard")
  }, [isAdmin, roleLoading, router])

  if (isLoading || roleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto px-3 sm:px-4 py-4 sm:py-8 max-w-7xl">
        <div className="flex items-center gap-3 mb-6">
          <Button variant="ghost" size="sm" onClick={() => router.push("/dashboard")} className="cursor-pointer">
            <ArrowLeft className="h-4 w-4 mr-1" />Voltar
          </Button>
          <h1 className="text-xl font-bold">Gestão de Quartos</h1>
        </div>
        <QuartosManager />
      </main>
    </div>
  )
}
