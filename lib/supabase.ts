import { createBrowserClient } from "@supabase/ssr"

export const createClient = () =>
  createBrowserClient(
    process.env.VITE_SUPABASE_URL!,
    process.env.VITE_SUPABASE_ANON_KEY!
  )

const TABLE_NAME = "hospedes"

// ─── Auth ────────────────────────────────────────────────────────────────────

export async function signInWithEmail(email: string, password: string) {
  const supabase = createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  return { data, error }
}

export async function signOut() {
  const supabase = createClient()
  const { error } = await supabase.auth.signOut()
  return { error }
}

export async function getCurrentUser() {
  const supabase = createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  return { user, error }
}

export async function onAuthStateChange(callback: (user: any) => void) {
  const supabase = createClient()
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(session?.user || null)
  })
  return { data }
}

// ─── Hóspedes (guests) ───────────────────────────────────────────────────────

export interface Hospede {
  id: number
  created_at: string
  nome: string | null
  telefone: string | null
  trava: boolean
  tags: string | null
  chat_fixed: boolean
  chat_last_read_id: number | null
  notas: string | null
  email: string | null
  cpf: string | null
  origem: string | null        // whatsapp, site, direto, indicacao
  interessado: boolean
}

export async function getHospedes(): Promise<Hospede[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select("*")
    .order("created_at", { ascending: false })
  if (error) {
    console.error("Erro ao buscar hóspedes:", error)
    return []
  }
  return data || []
}

export async function getHospedeById(id: number): Promise<Hospede | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select("*")
    .eq("id", id)
    .maybeSingle()
  if (error) return null
  return data as Hospede | null
}

export async function searchHospedes(query: string, limit = 8): Promise<Hospede[]> {
  if (!query.trim()) return []
  const supabase = createClient()
  const q = query.trim().toLowerCase()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select("id, nome, telefone, email, cpf, origem, notas, created_at, trava, tags, chat_fixed, chat_last_read_id")
    .or(`nome.ilike.%${q}%,telefone.ilike.%${q}%`)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) return []
  return (data || []) as Hospede[]
}

export async function getHospedeByTelefone(telefone: string): Promise<Hospede | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select("*")
    .eq("telefone", telefone)
    .maybeSingle()
  if (error) return null
  return data as Hospede | null
}

export async function updateHospedeField(id: number, fields: Record<string, unknown>): Promise<boolean> {
  const supabase = createClient()
  const { error } = await supabase.from(TABLE_NAME).update(fields).eq("id", id)
  if (error) {
    console.error("Erro ao atualizar hóspede:", error)
    return false
  }
  return true
}

export async function updateHospedeStatus(id: number, trava: boolean): Promise<boolean> {
  return updateHospedeField(id, { trava })
}

export async function addHospede(data: {
  nome: string
  telefone: string
  email?: string | null
  cpf?: string | null
  origem?: string | null
  notas?: string | null
}): Promise<{ success: boolean; error?: string; id?: number }> {
  const supabase = createClient()
  const { data: inserted, error } = await supabase
    .from(TABLE_NAME)
    .insert({
      nome: data.nome,
      telefone: data.telefone,
      email: data.email ?? null,
      cpf: data.cpf ?? null,
      origem: data.origem ?? "direto",
      notas: data.notas ?? null,
      trava: false,
    })
    .select("id")
    .single()
  if (error) return { success: false, error: error.message }
  return { success: true, id: inserted?.id }
}

export async function deleteHospede(id: number, telefone: string | null): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  // Delete related chat histories
  if (telefone) {
    await supabase
      .from("n8n_chat_histories")
      .delete()
      .or(`session_id.eq.${telefone},session_id.like.${telefone}-%`)
  }
  // Delete related pagamentos
  const { error: pagErr } = await supabase.from("pagamentos").delete().eq("hospede_id", id)
  if (pagErr) return { success: false, error: `pagamentos: ${pagErr.message}` }

  // Delete the hospede
  const { data, error } = await supabase.from(TABLE_NAME).delete().eq("id", id).select("id")
  if (error) return { success: false, error: error.message }
  if (!data || data.length === 0) return { success: false, error: "Nenhuma linha removida. Verifique as políticas RLS." }
  return { success: true }
}

// ─── Quartos (rooms) ─────────────────────────────────────────────────────────

export type TipoQuarto = "casal" | "solteiro" | "suite" | "chalé" | "villa"

export interface Quarto {
  id: number
  created_at: string
  nome: string
  tipo: TipoQuarto
  capacidade: number
  camas_casal: number
  camas_solteiro: number
  descricao: string | null
  comodidades: string[]
  ativo: boolean
  foto_url: string | null
}

export interface QuartoInput {
  nome: string
  tipo: TipoQuarto
  capacidade: number
  camas_casal?: number
  camas_solteiro?: number
  descricao?: string | null
  comodidades?: string[]
  ativo?: boolean
  foto_url?: string | null
}

export const TIPO_QUARTO_LABEL: Record<TipoQuarto, string> = {
  casal: "Casal",
  solteiro: "Solteiro",
  suite: "Suíte",
  "chalé": "Chalé",
  villa: "Villa",
}

export async function getQuartos(): Promise<Quarto[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("quartos")
    .select("*")
    .order("nome", { ascending: true })
  if (error) {
    console.error("Erro ao listar quartos:", error)
    return []
  }
  return (data || []) as Quarto[]
}

export async function addQuarto(input: QuartoInput): Promise<{ success: boolean; error?: string; data?: Quarto }> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("quartos")
    .insert({
      nome: input.nome.trim(),
      tipo: input.tipo,
      capacidade: input.capacidade,
      camas_casal: input.camas_casal ?? 0,
      camas_solteiro: input.camas_solteiro ?? 0,
      descricao: input.descricao?.trim() || null,
      comodidades: input.comodidades ?? [],
      ativo: input.ativo ?? true,
      foto_url: input.foto_url ?? null,
    })
    .select("*")
    .single()
  if (error) return { success: false, error: error.message }
  return { success: true, data: data as Quarto }
}

export async function updateQuarto(id: number, updates: Partial<QuartoInput>): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const payload: Record<string, unknown> = { ...updates }
  if (updates.nome) payload.nome = updates.nome.trim()
  if (updates.descricao !== undefined) payload.descricao = updates.descricao?.trim() || null
  const { error } = await supabase.from("quartos").update(payload).eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function deleteQuarto(id: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("quartos").delete().eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Tarifas (pricing by period) ─────────────────────────────────────────────

export type TarifaTipo = "padrao" | "semanal" | "periodo"

export interface Tarifa {
  id: number
  created_at: string
  quarto_id: number
  quarto_nome?: string
  tipo: TarifaTipo | null       // padrao=always, semanal=by weekday, periodo=date range
  nome: string | null            // human label, e.g. "Final de semana"
  valor_diaria: number
  data_inicio: string            // YYYY-MM-DD (use 2000-01-01 for padrao/semanal without bounds)
  data_fim: string               // YYYY-MM-DD (use 2099-12-31 for padrao/semanal without bounds)
  dias_semana: number[] | null   // 0=Sun … 6=Sat, used for tipo=semanal
  descricao: string | null
  ativo: boolean
}

export interface TarifaInput {
  quarto_id: number
  tipo?: TarifaTipo
  nome?: string | null
  valor_diaria: number
  data_inicio: string
  data_fim: string
  dias_semana?: number[] | null
  descricao?: string | null
  ativo?: boolean
}

export async function getTarifas(quartoId?: number): Promise<Tarifa[]> {
  const supabase = createClient()
  let q = supabase
    .from("tarifas")
    .select("*, quartos(nome)")
    .order("data_inicio", { ascending: false })
  if (quartoId) q = q.eq("quarto_id", quartoId)
  const { data, error } = await q
  if (error) {
    console.error("Erro ao listar tarifas:", error)
    return []
  }
  return (data || []).map((r: any) => ({
    ...r,
    quarto_nome: r.quartos?.nome ?? null,
  }))
}

export async function getTarifaVigente(quartoId: number, data: string): Promise<Tarifa | null> {
  const supabase = createClient()
  const { data: rows, error } = await supabase
    .from("tarifas")
    .select("*")
    .eq("quarto_id", quartoId)
    .eq("ativo", true)
    .lte("data_inicio", data)
    .gte("data_fim", data)
    .order("created_at", { ascending: false })
  if (error || !rows?.length) return null
  const typePriority: Record<string, number> = { periodo: 2, semanal: 1, padrao: 0 }
  const date = new Date(data + "T12:00:00")
  const dow = date.getDay()
  const applicable = (rows as Tarifa[]).filter((t) => {
    const tipo = t.tipo ?? "periodo"
    if (tipo === "padrao") return true
    if (tipo === "semanal") return (t.dias_semana ?? []).includes(dow)
    return true
  })
  if (!applicable.length) return null
  applicable.sort((a, b) => (typePriority[b.tipo ?? "periodo"] ?? 0) - (typePriority[a.tipo ?? "periodo"] ?? 0))
  return applicable[0]
}

export async function addTarifa(input: TarifaInput): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("tarifas").insert({
    quarto_id: input.quarto_id,
    tipo: input.tipo ?? "periodo",
    nome: input.nome?.trim() || null,
    valor_diaria: input.valor_diaria,
    data_inicio: input.data_inicio,
    data_fim: input.data_fim,
    dias_semana: input.dias_semana ?? null,
    descricao: input.descricao?.trim() || null,
    ativo: input.ativo ?? true,
  })
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function updateTarifa(id: number, updates: Partial<TarifaInput>): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("tarifas").update(updates).eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function deleteTarifa(id: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("tarifas").delete().eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Reservas (bookings) ─────────────────────────────────────────────────────

export type StatusReserva = "pendente" | "confirmada" | "check_in" | "check_out" | "cancelada"

export interface Reserva {
  id: number
  created_at: string
  num_reserva: string
  hospede_id: number | null
  quarto_id: number | null
  nome_hospede: string | null
  telefone_hospede: string | null
  quarto_nome: string | null
  check_in: string        // YYYY-MM-DD
  check_out: string       // YYYY-MM-DD
  num_noites: number
  num_pessoas: number
  valor_diaria: number
  valor_total: number     // valor_diaria × num_noites
  valor_entrada: number   // 50% up front via PIX
  valor_restante: number  // pago no check-in
  status: StatusReserva
  pix_confirmado: boolean
  observacoes: string | null
  trava: boolean          // true = human takeover needed in chat
  funcionario_responsavel: string | null
}

export interface ReservaInput {
  num_reserva?: string
  hospede_id?: number | null
  quarto_id?: number | null
  nome_hospede?: string | null
  telefone_hospede?: string | null
  quarto_nome?: string | null
  check_in: string
  check_out: string
  num_noites: number
  num_pessoas: number
  valor_diaria: number
  valor_total: number
  valor_entrada: number
  valor_restante: number
  status?: StatusReserva
  pix_confirmado?: boolean
  observacoes?: string | null
  trava?: boolean
  funcionario_responsavel?: string | null
}

export const STATUS_RESERVA_LABEL: Record<StatusReserva, string> = {
  pendente: "Pendente",
  confirmada: "Confirmada",
  check_in: "Check-in",
  check_out: "Check-out",
  cancelada: "Cancelada",
}

export const STATUS_RESERVA_COLOR: Record<StatusReserva, string> = {
  pendente: "var(--accent-orange)",
  confirmada: "var(--whatsapp-green)",
  check_in: "var(--accent-blue)",
  check_out: "var(--muted-foreground)",
  cancelada: "var(--accent-red)",
}

export async function getReservas(): Promise<Reserva[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("reservas")
    .select("*")
    .order("check_in", { ascending: false })
  if (error) {
    console.error("Erro ao buscar reservas:", error)
    return []
  }
  return (data || []) as Reserva[]
}

export async function getReservasByHospede(hospedeId: number): Promise<Reserva[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("reservas")
    .select("*")
    .eq("hospede_id", hospedeId)
    .order("check_in", { ascending: false })
  if (error) return []
  return (data || []) as Reserva[]
}

export async function addReserva(input: ReservaInput): Promise<{ success: boolean; error?: string; reserva?: Reserva }> {
  const supabase = createClient()
  // num_noites is GENERATED ALWAYS AS (check_out - check_in) — must not be sent
  const { num_noites, ...rest } = input
  const { data, error } = await supabase
    .from("reservas")
    .insert({
      ...rest,
      status: rest.status ?? "pendente",
      pix_confirmado: rest.pix_confirmado ?? false,
      trava: rest.trava ?? false,
    })
    .select("*")
    .single()
  if (error) return { success: false, error: error.message }
  return { success: true, reserva: data as Reserva }
}

export async function updateReserva(id: number, fields: Partial<ReservaInput>): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  // num_noites is GENERATED ALWAYS AS — must not be sent
  const { num_noites, ...rest } = fields
  const { error } = await supabase.from("reservas").update(rest).eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function deleteReserva(id: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("reservas").delete().eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Pagamentos (payments) ───────────────────────────────────────────────────

export type PagamentoMetodo = "dinheiro" | "pix" | "cartao_credito" | "cartao_debito" | "transferencia" | "outros"
export type PagamentoStatus = "pendente" | "pago" | "cancelado" | "estornado"
export type PagamentoTipo = "entrada_reserva" | "saldo_reserva" | "day_use" | "consumacao" | "outros"

export interface Pagamento {
  id: number
  created_at: string
  updated_at: string
  hospede_id: number | null
  reserva_id: number | null
  nome: string | null
  telefone: string | null
  tipo: PagamentoTipo
  metodo: PagamentoMetodo | null
  valor: number
  status: PagamentoStatus
  data_pagamento: string
  observacoes: string | null
  num_reserva: string | null
  comprovante_url: string | null
}

export interface PagamentoInput {
  hospede_id?: number | null
  reserva_id?: number | null
  nome?: string | null
  telefone?: string | null
  tipo: PagamentoTipo
  metodo?: PagamentoMetodo | null
  valor: number
  status?: PagamentoStatus
  data_pagamento?: string
  observacoes?: string | null
  num_reserva?: string | null
  comprovante_url?: string | null
}

export const PAGAMENTO_METODO_LABEL: Record<PagamentoMetodo, string> = {
  dinheiro: "Dinheiro",
  pix: "PIX",
  cartao_credito: "Cartão de crédito",
  cartao_debito: "Cartão de débito",
  transferencia: "Transferência",
  outros: "Outros",
}

export const PAGAMENTO_STATUS_LABEL: Record<PagamentoStatus, string> = {
  pendente: "Pendente",
  pago: "Pago",
  cancelado: "Cancelado",
  estornado: "Estornado",
}

export const PAGAMENTO_TIPO_LABEL: Record<PagamentoTipo, string> = {
  entrada_reserva: "Entrada (50%) - Reserva",
  saldo_reserva: "Saldo - Reserva",
  day_use: "Day Use",
  consumacao: "Consumação",
  outros: "Outros",
}

export async function getPagamentos(): Promise<Pagamento[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("pagamentos")
    .select("*")
    .order("data_pagamento", { ascending: false })
  if (error) {
    console.error("Erro ao buscar pagamentos:", error)
    return []
  }
  return (data || []) as Pagamento[]
}

export async function getPagamentosByReserva(reservaId: number): Promise<Pagamento[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("pagamentos")
    .select("*")
    .eq("reserva_id", reservaId)
    .order("data_pagamento", { ascending: false })
  if (error) return []
  return (data || []) as Pagamento[]
}

export async function addPagamento(input: PagamentoInput): Promise<{ success: boolean; error?: string; pagamento?: Pagamento }> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("pagamentos")
    .insert({
      hospede_id: input.hospede_id ?? null,
      reserva_id: input.reserva_id ?? null,
      nome: input.nome ?? null,
      telefone: input.telefone ?? null,
      tipo: input.tipo,
      metodo: input.metodo ?? null,
      valor: input.valor,
      status: input.status ?? "pago",
      data_pagamento: input.data_pagamento ?? new Date().toISOString(),
      observacoes: input.observacoes ?? null,
      num_reserva: input.num_reserva ?? null,
      comprovante_url: input.comprovante_url ?? null,
    })
    .select("*")
    .single()
  if (error) return { success: false, error: error.message }
  return { success: true, pagamento: data as Pagamento }
}

export async function updatePagamento(id: number, fields: Partial<PagamentoInput>): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("pagamentos").update(fields).eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function deletePagamento(id: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("pagamentos").delete().eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Day Use ─────────────────────────────────────────────────────────────────

export interface DayUse {
  id: number
  created_at: string
  hospede_id: number | null
  nome: string | null
  telefone: string | null
  data: string   // YYYY-MM-DD
  num_pessoas: number
  valor_total: number
  metodo: PagamentoMetodo | null
  status: PagamentoStatus
  observacoes: string | null
}

export async function getDayUses(): Promise<DayUse[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("day_use")
    .select("*")
    .order("data", { ascending: false })
  if (error) return []
  return (data || []) as DayUse[]
}

export async function addDayUse(input: Omit<DayUse, "id" | "created_at">): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("day_use").insert(input)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function updateDayUse(id: number, fields: Partial<Omit<DayUse, "id" | "created_at">>): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("day_use").update(fields).eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function deleteDayUse(id: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("day_use").delete().eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Chat Histories (WhatsApp — same as CRM) ─────────────────────────────────

export interface ChatMessageMedia {
  kind: "audio" | "image" | "document"
  storage_path: string
  mime_type?: string
  duration_sec?: number
  filename?: string
}

export interface ChatMessage {
  id: number
  session_id: string
  message: {
    type: "human" | "ai"
    content: string
    media?: ChatMessageMedia
    additional_kwargs?: Record<string, unknown>
    response_metadata?: Record<string, unknown>
    tool_calls?: unknown[]
    invalid_tool_calls?: unknown[]
  }
}

export interface ChatSession {
  session_id: string
  phone: string
  name: string
  last_message: string
  last_message_type: "human" | "ai"
  last_media_kind: ChatMessageMedia["kind"] | null
  last_media_filename: string | null
  message_count: number
  last_id: number
  trava: boolean
  last_timestamp: string | null
  tags: string | null
  chat_fixed: boolean
  unread_count: number
}

export async function getChatSessions(): Promise<ChatSession[]> {
  const supabase = createClient()
  const [chatResult, hospResult] = await Promise.all([
    supabase.from("n8n_chat_histories").select("id, session_id, message").order("id", { ascending: false }),
    supabase.from(TABLE_NAME).select("telefone, nome, trava, tags, chat_fixed, chat_last_read_id"),
  ])
  if (chatResult.error || !chatResult.data) return []

  const travaMap = new Map<string, boolean>()
  const tagsMap = new Map<string, string | null>()
  const fixedMap = new Map<string, boolean>()
  const nomeMap = new Map<string, string>()
  const lastReadIdMap = new Map<string, number | null>()
  if (hospResult.data) {
    for (const c of hospResult.data) {
      if (c.telefone) {
        travaMap.set(c.telefone, c.trava ?? false)
        tagsMap.set(c.telefone, c.tags ?? null)
        fixedMap.set(c.telefone, c.chat_fixed ?? false)
        lastReadIdMap.set(c.telefone, c.chat_last_read_id ?? null)
        if (c.nome && !nomeMap.has(c.telefone)) nomeMap.set(c.telefone, c.nome)
      }
    }
  }

  const unreadByPhone = new Map<string, number>()
  const stoppedPhones = new Set<string>()
  for (const row of chatResult.data) {
    const phone = row.session_id.split("-")[0]
    if (!lastReadIdMap.has(phone)) continue
    if (stoppedPhones.has(phone)) continue
    if (row.message?.type === "ai") { stoppedPhones.add(phone); continue }
    const threshold = lastReadIdMap.get(phone) ?? 0
    if (row.id > threshold) {
      unreadByPhone.set(phone, (unreadByPhone.get(phone) ?? 0) + 1)
    } else {
      stoppedPhones.add(phone)
    }
  }

  const sessionMap = new Map<string, ChatSession>()
  for (const row of chatResult.data) {
    const existing = sessionMap.get(row.session_id)
    if (!existing) {
      const parts = row.session_id.split("-")
      const phone = parts[0] || row.session_id
      const name = parts.slice(1).join("-") || "Desconhecido"
      const ts = row.message?.timestamp ?? row.message?.additional_kwargs?.timestamp ?? row.message?.response_metadata?.timestamp ?? null
      const media = (row.message as any)?.media as ChatMessageMedia | undefined
      sessionMap.set(row.session_id, {
        session_id: row.session_id, phone, name,
        last_message: row.message?.content || "",
        last_message_type: row.message?.type || "human",
        last_media_kind: media?.kind ?? null,
        last_media_filename: media?.filename ?? null,
        message_count: 1, last_id: row.id,
        trava: travaMap.get(phone) ?? false,
        last_timestamp: ts ? String(ts) : null,
        tags: tagsMap.get(phone) ?? null,
        chat_fixed: fixedMap.get(phone) ?? false,
        unread_count: 0,
      })
    } else {
      existing.message_count++
      if (row.id > existing.last_id) {
        existing.last_message = row.message?.content || ""
        existing.last_message_type = row.message?.type || "human"
        const media = (row.message as any)?.media as ChatMessageMedia | undefined
        existing.last_media_kind = media?.kind ?? null
        existing.last_media_filename = media?.filename ?? null
        existing.last_id = row.id
        const ts = row.message?.timestamp ?? row.message?.additional_kwargs?.timestamp ?? row.message?.response_metadata?.timestamp ?? null
        existing.last_timestamp = ts ? String(ts) : null
      }
    }
  }

  const phoneMap = new Map<string, ChatSession>()
  for (const session of sessionMap.values()) {
    const existing = phoneMap.get(session.phone)
    if (!existing || session.last_id > existing.last_id) phoneMap.set(session.phone, session)
  }
  for (const session of phoneMap.values()) {
    const dashName = nomeMap.get(session.phone)
    if (dashName) session.name = dashName
    session.unread_count = unreadByPhone.get(session.phone) ?? 0
  }

  return Array.from(phoneMap.values()).sort((a, b) => {
    if (a.chat_fixed !== b.chat_fixed) return a.chat_fixed ? -1 : 1
    return b.last_id - a.last_id
  })
}

export function countUnreadLocked(sessions: ChatSession[]): number {
  return sessions.filter((s) => s.trava && s.last_message_type === "human").length
}

export async function markChatReadByPhone(phone: string, lastReadId: number): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase
    .from(TABLE_NAME)
    .update({ chat_last_read_id: lastReadId })
    .eq("telefone", phone)
  if (error) console.error("Erro ao marcar conversa como lida:", error)
}

export async function getChatMessages(sessionId: string): Promise<ChatMessage[]> {
  const supabase = createClient()
  const phone = sessionId.split("-")[0]
  const { data, error } = await supabase
    .from("n8n_chat_histories")
    .select("*")
    .or(`session_id.eq.${phone},session_id.like.${phone}-%`)
    .order("id", { ascending: true })
  if (error) return []
  return (data || []) as ChatMessage[]
}

// ─── User Profiles (RBAC) ────────────────────────────────────────────────────

export type UserRole = "admin" | "funcionario"

export interface UserProfile {
  id: string      // uuid = auth.users.id
  nome: string
  email: string | null
  role: UserRole
  ativo: boolean
  created_at: string
  updated_at: string
}

export const USER_ROLE_LABEL: Record<UserRole, string> = {
  admin: "Admin",
  funcionario: "Funcionário(a)",
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("id", userId)
    .single()
  if (error) return null
  return data as UserProfile
}

export async function upsertUserProfile(
  userId: string,
  updates: { nome?: string; role?: UserRole; email?: string | null; ativo?: boolean }
): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase
    .from("user_profiles")
    .upsert({ id: userId, ...updates }, { onConflict: "id" })
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function listUserProfiles(): Promise<UserProfile[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("user_profiles")
    .select("*")
    .order("created_at", { ascending: true })
  if (error) return []
  return (data || []) as UserProfile[]
}

// ─── Resort Settings (knowledge base for n8n agent) ──────────────────────────

export interface ResortSettings {
  id: number
  nome_resort: string
  descricao: string | null
  endereco: string | null
  telefone_whatsapp: string | null
  pix_chave: string | null
  pix_titular: string | null
  check_in_hora: string | null
  check_out_hora: string | null
  politica_cancelamento: string | null
  informacoes_adicionais: string | null
  updated_at: string
  // automation fields
  followup_enabled: boolean
  followup_max_count: number
  followup_template: string | null
  quiet_hours_start: number
  quiet_hours_end: number
}

export async function getResortSettings(): Promise<ResortSettings | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("resort_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle()
  if (error) return null
  return data as ResortSettings | null
}

export async function upsertResortSettings(
  patch: Partial<Omit<ResortSettings, "id" | "updated_at">>
): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase
    .from("resort_settings")
    .upsert({ id: 1, ...patch }, { onConflict: "id" })
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Message Templates (WhatsApp) ────────────────────────────────────────────

export interface MessageTemplate {
  id: number
  created_at: string
  updated_at: string
  nome: string
  canal: "whatsapp"
  conteudo: string
  variaveis: string[]
  ativo: boolean
}

export async function getMessageTemplates(): Promise<MessageTemplate[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("message_templates")
    .select("*")
    .order("nome", { ascending: true })
  if (error) return []
  return (data || []) as MessageTemplate[]
}

export async function addMessageTemplate(input: Omit<MessageTemplate, "id" | "created_at" | "updated_at">): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("message_templates").insert(input)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function updateMessageTemplate(id: number, patch: Partial<Omit<MessageTemplate, "id" | "created_at" | "updated_at">>): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("message_templates").update(patch).eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function deleteMessageTemplate(id: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("message_templates").delete().eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Resort FAQs ─────────────────────────────────────────────────────────────

export interface ResortFaq {
  id: number
  pergunta: string
  resposta: string
  sort_order: number
  ativo: boolean
  created_at: string
}

export async function getResortFaqs(): Promise<ResortFaq[]> {
  const supabase = createClient()
  const { data, error } = await supabase.from("resort_faqs").select("*").order("sort_order").order("id")
  if (error) return []
  return (data || []) as ResortFaq[]
}

export async function addResortFaq(pergunta: string, resposta: string): Promise<{ success: boolean; error?: string; data?: ResortFaq }> {
  const supabase = createClient()
  const { data, error } = await supabase.from("resort_faqs").insert({ pergunta: pergunta.trim(), resposta: resposta.trim() }).select("*").single()
  if (error) return { success: false, error: error.message }
  return { success: true, data: data as ResortFaq }
}

export async function updateResortFaq(id: number, updates: Partial<Pick<ResortFaq, "pergunta" | "resposta" | "sort_order" | "ativo">>): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("resort_faqs").update(updates).eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function deleteResortFaq(id: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("resort_faqs").delete().eq("id", id)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Resort Knowledge Base ────────────────────────────────────────────────────

export interface ResortKnowledgeBase {
  id: number
  conteudo: string
  updated_at: string | null
  updated_by: string | null
}

export async function getResortKnowledgeBase(): Promise<ResortKnowledgeBase> {
  const supabase = createClient()
  const { data } = await supabase.from("resort_knowledge_base").select("*").eq("id", 1).maybeSingle()
  return (data as ResortKnowledgeBase) ?? { id: 1, conteudo: "", updated_at: null, updated_by: null }
}

export async function upsertResortKnowledgeBase(conteudo: string, userId?: string): Promise<boolean> {
  const supabase = createClient()
  const { error } = await supabase.from("resort_knowledge_base")
    .update({ conteudo, updated_at: new Date().toISOString(), updated_by: userId ?? null })
    .eq("id", 1)
  return !error
}

// ─── Opt-outs (WhatsApp) ──────────────────────────────────────────────────────

export interface OptOutWithHospede {
  id: number
  hospede_id: number
  motivo: string | null
  created_at: string
  nome: string | null
  telefone: string | null
}

export async function getOptOuts(): Promise<OptOutWithHospede[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("opt_outs")
    .select("id, hospede_id, motivo, created_at, hospedes(nome, telefone)")
    .order("created_at", { ascending: false })
  if (error) { console.error("Erro ao listar opt-outs:", error); return [] }
  return (data || []).map((r: any) => ({
    id: r.id,
    hospede_id: r.hospede_id,
    motivo: r.motivo ?? null,
    created_at: r.created_at,
    nome: r.hospedes?.nome ?? null,
    telefone: r.hospedes?.telefone ?? null,
  }))
}

export async function addOptOut(
  hospedeId: number,
  motivo?: string | null,
): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("opt_outs").insert({ hospede_id: hospedeId, motivo: motivo ?? null })
  if (error) return { success: false, error: error.message }
  // Also lock the conversation
  const travaErr = (await supabase.from("hospedes").update({ trava: true }).eq("id", hospedeId)).error
  if (travaErr) console.error("Falha ao marcar trava=true após opt-out:", travaErr)
  return { success: true }
}

export async function removeOptOut(hospedeId: number): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.from("opt_outs").delete().eq("hospede_id", hospedeId)
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── Audit log ────────────────────────────────────────────────────────────────

export interface AuditLogEntry {
  id: number
  at: string
  actor_id: string | null
  actor_email: string | null
  action: string
  resource_type: string | null
  resource_id: string | null
  ip: string | null
  user_agent: string | null
  details: Record<string, unknown> | null
}

export async function listAuditLog(limit = 200): Promise<AuditLogEntry[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from("audit_log")
    .select("*")
    .order("at", { ascending: false })
    .limit(limit)
  if (error) { console.warn("audit_log read denied or failed:", error.message); return [] }
  return (data || []) as AuditLogEntry[]
}
