import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase-admin"
import { createClient } from "@/lib/supabase-server"
import { logAudit } from "@/lib/audit-server"

// POST — reset a user's password (admin only)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
  }

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("role")
    .eq("id", user.id)
    .single()

  if (!profile || profile.role !== "admin") {
    return NextResponse.json({ error: "Acesso negado" }, { status: 403 })
  }

  const body = await req.json()
  const { password } = body

  if (!password || password.trim().length < 8) {
    return NextResponse.json({ error: "Senha deve ter pelo menos 8 caracteres" }, { status: 400 })
  }

  const adminClient = createAdminClient()

  const { error: updateError } = await adminClient.auth.admin.updateUserById(userId, {
    password: password.trim(),
    user_metadata: { must_change_password: true },
  })

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 })
  }

  await logAudit(req, {
    actor_id: user.id,
    actor_email: user.email ?? null,
    action: "user.password_reset",
    resource_type: "user",
    resource_id: userId,
  })

  return NextResponse.json({ success: true })
}
