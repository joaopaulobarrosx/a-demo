import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase-admin"
import { createClient } from "@/lib/supabase-server"
import { logAudit } from "@/lib/audit-server"

// DELETE — remove a user from Supabase Auth + user_profiles
export async function DELETE(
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

  if (user.id === userId) {
    return NextResponse.json({ error: "Você não pode remover a si mesmo" }, { status: 400 })
  }

  const adminClient = createAdminClient()

  // Grab target email for audit before deleting
  const { data: targetProfile } = await adminClient
    .from("user_profiles")
    .select("email, nome")
    .eq("id", userId)
    .maybeSingle()

  await adminClient.from("user_profiles").delete().eq("id", userId)

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId)
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 })
  }

  await logAudit(req, {
    actor_id: user.id,
    actor_email: user.email ?? null,
    action: "user.delete",
    resource_type: "user",
    resource_id: userId,
    details: { email: targetProfile?.email ?? null, nome: targetProfile?.nome ?? null },
  })

  return NextResponse.json({ success: true })
}
