import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase-admin"
import { createClient } from "@/lib/supabase-server"
import { logAudit } from "@/lib/audit-server"

// POST — create a new user via Supabase Auth Admin API
export async function POST(req: NextRequest) {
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
    return NextResponse.json({ error: "Acesso negado — apenas admins podem criar usuários" }, { status: 403 })
  }

  const body = await req.json()
  const { email, nome, role, password } = body

  if (!email || !password || !role) {
    return NextResponse.json({ error: "email, password e role são obrigatórios" }, { status: 400 })
  }

  const adminClient = createAdminClient()

  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password: password.trim(),
    email_confirm: true,
    user_metadata: { must_change_password: true },
  })

  if (createError || !created.user) {
    return NextResponse.json({ error: createError?.message ?? "Falha ao criar usuário" }, { status: 500 })
  }

  const { error: profileError } = await adminClient
    .from("user_profiles")
    .upsert({
      id: created.user.id,
      nome: (nome ?? "").trim(),
      email: email.trim().toLowerCase(),
      role,
      ativo: true,
    }, { onConflict: "id" })

  if (profileError) {
    await adminClient.auth.admin.deleteUser(created.user.id)
    return NextResponse.json({ error: `Perfil: ${profileError.message}` }, { status: 500 })
  }

  await logAudit(req, {
    actor_id: user.id,
    actor_email: user.email ?? null,
    action: "user.invite",
    resource_type: "user",
    resource_id: created.user.id,
    details: { email: email.trim().toLowerCase(), role },
  })

  return NextResponse.json({ success: true, userId: created.user.id })
}

// PUT — update role / ativo for an existing user
export async function PUT(req: NextRequest) {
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
  const { userId, role, ativo } = body

  if (!userId) {
    return NextResponse.json({ error: "userId é obrigatório" }, { status: 400 })
  }

  const adminClient = createAdminClient()
  const updates: Record<string, unknown> = {}
  if (role !== undefined) updates.role = role
  if (ativo !== undefined) updates.ativo = ativo

  const { error: updateError } = await adminClient
    .from("user_profiles")
    .update(updates)
    .eq("id", userId)

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
