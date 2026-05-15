import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase-admin"

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization") ?? ""
  const expected = process.env.N8N_SHARED_SECRET
  if (!expected) return NextResponse.json({ error: "N8N_SHARED_SECRET not configured" }, { status: 500 })
  if (authHeader !== `Bearer ${expected}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const admin = createAdminClient()
  const { data, error } = await admin.from("resort_settings").select("*").eq("id", 1).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const row = data as any ?? {}
  return NextResponse.json({
    nome_resort: row.nome_resort ?? "Resort Demo",
    telefone_whatsapp: row.telefone_whatsapp ?? null,
    pix_chave: row.pix_chave ?? null,
    pix_titular: row.pix_titular ?? null,
    check_in_hora: row.check_in_hora ?? "14:00",
    check_out_hora: row.check_out_hora ?? "12:00",
    politica_cancelamento: row.politica_cancelamento ?? null,
    followup_enabled: row.followup_enabled !== false,
    followup_max_count: row.followup_max_count ?? 3,
    followup_template: row.followup_template ?? null,
    quiet_hours_start: row.quiet_hours_start ?? 0,
    quiet_hours_end: row.quiet_hours_end ?? 6,
    now: new Date().toISOString(),
  })
}
