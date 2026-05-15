import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase-server"
import { createAdminClient } from "@/lib/supabase-admin"

const BUCKET = "chat-media"
const SIGNED_URL_TTL_SEC = 300

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }

  const { path } = await request.json()
  if (!path || typeof path !== "string") {
    return NextResponse.json({ error: "path é obrigatório" }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data, error } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SEC)

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: error?.message ?? "Falha ao gerar URL" }, { status: 500 })
  }

  return NextResponse.json({ url: data.signedUrl, expires_in: SIGNED_URL_TTL_SEC })
}
