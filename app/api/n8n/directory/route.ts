import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase-admin"

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization") ?? ""
  const expected = process.env.N8N_SHARED_SECRET
  if (!expected) return NextResponse.json({ error: "N8N_SHARED_SECRET not configured" }, { status: 500 })
  if (authHeader !== `Bearer ${expected}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const admin = createAdminClient()
  const today = new Date().toISOString().split("T")[0]

  const [settingsRes, quartosRes, tarifasRes, faqsRes, kbRes] = await Promise.all([
    admin.from("resort_settings").select("*").eq("id", 1).maybeSingle(),
    admin.from("quartos").select("*").eq("ativo", true).order("nome"),
    admin.from("tarifas").select("*").eq("ativo", true).lte("data_inicio", today).gte("data_fim", today),
    admin.from("resort_faqs").select("*").eq("ativo", true).order("sort_order").order("id"),
    admin.from("resort_knowledge_base").select("conteudo").eq("id", 1).maybeSingle(),
  ])

  const settings = settingsRes.data as any ?? {}
  const quartos = (quartosRes.data ?? []) as any[]
  const tarifas = (tarifasRes.data ?? []) as any[]
  const faqs = (faqsRes.data ?? []) as any[]
  const kb = (kbRes.data as any)?.conteudo ?? ""

  // Attach current pricing to each room
  const quartoComPreco = quartos.map((q) => {
    const tarifa = tarifas.find((t: any) => t.quarto_id === q.id)
    return {
      id: q.id,
      nome: q.nome,
      tipo: q.tipo,
      capacidade: q.capacidade,
      camas_casal: q.camas_casal,
      camas_solteiro: q.camas_solteiro,
      descricao: q.descricao,
      comodidades: q.comodidades ?? [],
      valor_diaria_hoje: tarifa?.valor_diaria ?? null,
    }
  })

  return NextResponse.json({
    resort: {
      nome: settings.nome_resort ?? "Resort Demo",
      endereco: settings.endereco ?? null,
      telefone: settings.telefone_whatsapp ?? null,
      pix_chave: settings.pix_chave ?? null,
      pix_titular: settings.pix_titular ?? null,
      check_in_hora: settings.check_in_hora ?? "14:00",
      check_out_hora: settings.check_out_hora ?? "12:00",
      politica_cancelamento: settings.politica_cancelamento ?? null,
      descricao: settings.descricao ?? null,
    },
    quartos: quartoComPreco,
    faqs: faqs.map((f: any) => ({ pergunta: f.pergunta, resposta: f.resposta })),
    conhecimento: kb,
    now: new Date().toISOString(),
  })
}
