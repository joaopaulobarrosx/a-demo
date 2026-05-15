import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase-server"

const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID!
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN!

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }

  const { phone, sessionId, message } = await request.json()
  if (!phone || !sessionId || !message) {
    return NextResponse.json({ error: "phone, sessionId e message são obrigatórios" }, { status: 400 })
  }

  // 1. Enviar via WhatsApp Cloud API
  const waRes = await fetch(
    `https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone,
        type: "text",
        text: { body: message },
      }),
    }
  )

  if (!waRes.ok) {
    const err = await waRes.json().catch(() => ({}))
    console.error("[chat/send] WhatsApp API error:", err)
    return NextResponse.json({ error: "Falha ao enviar via WhatsApp", details: err }, { status: 502 })
  }

  // 2. Salvar no histórico para aparecer no chat board
  const { error: insertError } = await supabase
    .from("n8n_chat_histories")
    .insert({
      session_id: sessionId,
      message: {
        type: "ai",
        content: message,
        additional_kwargs: { timestamp: new Date().toISOString() },
        response_metadata: {},
        tool_calls: [],
        invalid_tool_calls: [],
      },
    })

  if (insertError) {
    console.error("[chat/send] Erro ao salvar no histórico:", insertError)
    return NextResponse.json({ success: true, warning: "Mensagem enviada mas não salva no histórico" })
  }

  return NextResponse.json({ success: true })
}
