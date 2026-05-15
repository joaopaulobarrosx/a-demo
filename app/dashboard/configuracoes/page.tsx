"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  getCurrentUser,
  listUserProfiles,
  upsertUserProfile,
  getResortSettings,
  upsertResortSettings,
  getMessageTemplates,
  addMessageTemplate,
  updateMessageTemplate,
  deleteMessageTemplate,
  createClient,
  type UserProfile,
  type UserRole,
  type ResortSettings,
  type MessageTemplate,
  USER_ROLE_LABEL,
} from "@/lib/supabase"
import { useUserRole } from "@/lib/user-role-context"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  ArrowLeft,
  Settings,
  Users,
  Check,
  UserPlus,
  Copy,
  X,
  Trash2,
  KeyRound,
  Eye,
  EyeOff,
  Hotel,
  MessageSquareText,
  Plus,
  Pencil,
  HelpCircle,
  BookOpen,
  BellOff,
  ShieldCheck,
} from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { useToast } from "@/hooks/use-toast"
import { SettingsTopicCard } from "@/components/settings-topic-card"
import { SettingsTopicModal } from "@/components/settings-topic-modal"
import {
  User as UserIcon,
  KeyRound as KeyIcon,
  Building2,
} from "lucide-react"
import { ResortAutomationManager } from "@/components/resort-automation-manager"
import { ResortFaqManager } from "@/components/resort-faq-manager"
import { ResortKnowledgeBaseManager } from "@/components/resort-knowledge-base-manager"
import { ResortOptOutsManager } from "@/components/resort-opt-outs-manager"
import { AuditLogViewer } from "@/components/audit-log-viewer"

type TopicId =
  | "profile"
  | "password"
  | "team"
  | "resort"
  | "templates"
  | "automacao"
  | "faqs"
  | "knowledge"
  | "optouts"
  | "auditlog"

const ROLE_COLORS: Record<UserRole, string> = {
  admin: "bg-red-500/10 text-red-500 border border-red-500/20",
  funcionario: "bg-green-500/10 text-green-500 border border-green-500/20",
}

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "funcionario", label: "Funcionário(a)" },
]

export default function ConfiguracoesPage() {
  const router = useRouter()
  const { toast } = useToast()
  const { isAdmin, loading: roleLoading, profile: myProfile, refresh } = useUserRole()
  const mustChangePassword = false // resort doesn't force password change via context yet

  const [profiles, setProfiles] = useState<UserProfile[]>([])
  const [loadingProfiles, setLoadingProfiles] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)

  const [authUserId, setAuthUserId] = useState<string | null>(null)
  const [myName, setMyName] = useState("")
  const [savingMyProfile, setSavingMyProfile] = useState(false)
  const [myProfileSavedFlash, setMyProfileSavedFlash] = useState(false)

  const [inviteOpen, setInviteOpen] = useState(false)
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null)
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null)
  const [openTopic, setOpenTopic] = useState<TopicId | null>(null)

  const refreshProfiles = async () => {
    const fresh = await listUserProfiles()
    setProfiles(fresh)
  }

  const handleDeleteUser = async (userId: string, label: string) => {
    const res = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      toast({
        title: "Falha ao remover usuário",
        description: json.error ?? "Erro desconhecido",
        variant: "destructive",
      })
      return
    }
    await refreshProfiles()
    toast({ title: "Acesso revogado", description: `${label} foi removido.` })
  }

  useEffect(() => {
    const init = async () => {
      const { user } = await getCurrentUser()
      if (!user) { router.push("/"); return }
      setAuthUserId(user.id)
      const data = await listUserProfiles()
      setProfiles(data)
      setLoadingProfiles(false)
    }
    init()
  }, [router])

  useEffect(() => {
    if (myProfile) {
      setMyName(myProfile.nome || "")
    }
  }, [myProfile])

  const adminCount = profiles.filter((p) => p.role === "admin").length

  const handleUpdateRole = async (userId: string, role: UserRole) => {
    const target = profiles.find((p) => p.id === userId)
    const adminsNow = profiles.filter((p) => p.role === "admin").length
    if (target?.role === "admin" && role !== "admin" && adminsNow <= 1) {
      toast({
        title: "Não é possível remover o último admin",
        description: "Promova outro usuário a Admin antes desta alteração.",
        variant: "destructive",
      })
      return
    }
    setSaving(userId)
    const result = await upsertUserProfile(userId, { role })
    setSaving(null)
    if (!result.success) {
      toast({ title: "Erro ao atualizar função", variant: "destructive" })
      return
    }
    setProfiles((prev) => prev.map((p) => (p.id === userId ? { ...p, role } : p)))
    toast({ title: "Função atualizada" })
  }

  const handleSaveMyProfile = async () => {
    const targetId = myProfile?.id ?? authUserId
    if (!targetId) {
      toast({ title: "Erro ao salvar perfil", variant: "destructive" })
      return
    }
    setSavingMyProfile(true)
    const result = await upsertUserProfile(targetId, {
      nome: myName.trim(),
      role: myProfile?.role ?? "funcionario",
    })
    setSavingMyProfile(false)
    if (!result.success) {
      toast({ title: "Erro ao salvar perfil", variant: "destructive" })
      return
    }
    await refresh()
    const fresh = await listUserProfiles()
    setProfiles(fresh)
    toast({ title: "Perfil salvo" })
    setMyProfileSavedFlash(true)
    setTimeout(() => setMyProfileSavedFlash(false), 2500)
  }

  if (roleLoading || loadingProfiles) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-2xl space-y-8">

        {/* Header */}
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            onClick={() => router.push("/dashboard")}
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Voltar
          </Button>
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-muted-foreground" />
            <h1 className="text-xl font-bold">Configurações</h1>
          </div>
        </div>

        {/* ── Sua conta ─────────────────────────────────────────── */}
        <SettingsSection title="Sua conta">
          <SettingsTopicCard
            icon={UserIcon}
            iconColor="text-[var(--whatsapp-green)]"
            title="Meu perfil"
            description="Nome de exibição e informações da sua conta."
            onClick={() => setOpenTopic("profile")}
          />
          <SettingsTopicCard
            icon={KeyIcon}
            iconColor="text-blue-500"
            title="Alterar senha"
            description="Defina uma nova senha para sua conta."
            badge={mustChangePassword ? { label: "Obrigatório", tone: "warning" } : null}
            onClick={() => setOpenTopic("password")}
          />
        </SettingsSection>

        {/* ── Automação WhatsApp (admin only) ───────────────────── */}
        {isAdmin && (
          <SettingsSection title="Automação WhatsApp">
            <SettingsTopicCard
              icon={MessageSquareText}
              iconColor="text-[var(--whatsapp-green)]"
              title="Mensagens automáticas"
              description="Follow-ups, janela silenciosa e templates."
              onClick={() => setOpenTopic("automacao")}
            />
            <SettingsTopicCard
              icon={HelpCircle}
              iconColor="text-[var(--accent-blue)]"
              title="Perguntas frequentes"
              description="Respostas que a assistente usa para tirar dúvidas dos clientes."
              onClick={() => setOpenTopic("faqs")}
            />
            <SettingsTopicCard
              icon={BookOpen}
              iconColor="text-[var(--accent-purple)]"
              title="Documento do resort"
              description="Texto narrativo sobre o resort, áreas externas, atividades e regras."
              onClick={() => setOpenTopic("knowledge")}
            />
            <SettingsTopicCard
              icon={BellOff}
              iconColor="text-[var(--accent-orange)]"
              title="Opt-outs WhatsApp"
              description="Clientes que optaram por não receber mensagens automáticas."
              onClick={() => setOpenTopic("optouts")}
            />
          </SettingsSection>
        )}

        {/* ── Resort (admin only) ────────────────────────────────── */}
        {isAdmin && (
          <>
            <SettingsSection title="Resort">
              <SettingsTopicCard
                icon={Building2}
                iconColor="text-[var(--accent-purple)]"
                title="Dados do resort"
                description="Nome, endereço, WhatsApp, chave PIX, horários de check-in/out e política de cancelamento."
                onClick={() => setOpenTopic("resort")}
              />
              <SettingsTopicCard
                icon={Users}
                iconColor="text-[var(--accent-blue)]"
                title="Equipe"
                description="Convidar membros, atribuir funções e redefinir senhas."
                onClick={() => setOpenTopic("team")}
              />
              <SettingsTopicCard
                icon={MessageSquareText}
                iconColor="text-[var(--whatsapp-green)]"
                title="Templates de mensagem"
                description="Mensagens padrão para WhatsApp (confirmação, check-in, pagamento, etc.)."
                onClick={() => setOpenTopic("templates")}
              />
              <SettingsTopicCard
                icon={ShieldCheck}
                iconColor="text-[var(--accent-blue)]"
                title="Log de auditoria"
                description="Histórico de ações privilegiadas: convites, remoções e redefinições de senha."
                onClick={() => setOpenTopic("auditlog")}
              />
            </SettingsSection>
          </>
        )}
      </div>

      {/* ── Topic modals ───────────────────────────────────────────── */}
      {openTopic === "profile" && (
        <SettingsTopicModal
          icon={UserIcon}
          title="Meu perfil"
          size="md"
          onClose={() => setOpenTopic(null)}
        >
          <div className="space-y-4">
            {!myProfile && (
              <p className="text-sm text-muted-foreground">
                Você ainda não tem um perfil. Preencha abaixo para criar o seu.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                  Nome
                </label>
                <input
                  type="text"
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  placeholder="Seu nome"
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                  Função
                </label>
                <div className="h-9 flex items-center">
                  {myProfile ? (
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${ROLE_COLORS[myProfile.role]}`}>
                      {USER_ROLE_LABEL[myProfile.role]}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Aguardando atribuição por um admin</span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Sua função é definida por um admin na seção Equipe.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              {myProfileSavedFlash && (
                <span className="text-xs text-[var(--whatsapp-green)] flex items-center gap-1">
                  <Check className="h-3.5 w-3.5" /> Salvo
                </span>
              )}
              <Button
                size="sm"
                disabled={savingMyProfile}
                className="cursor-pointer"
                onClick={handleSaveMyProfile}
              >
                Salvar perfil
              </Button>
            </div>
          </div>
        </SettingsTopicModal>
      )}

      {openTopic === "password" && (
        <SettingsTopicModal
          icon={KeyIcon}
          title="Alterar senha"
          size="md"
          flush
          onClose={() => setOpenTopic(null)}
        >
          <ChangeMyPasswordCard onChanged={() => { setOpenTopic(null); refresh() }} mustChange={mustChangePassword} />
        </SettingsTopicModal>
      )}

      {openTopic === "team" && isAdmin && (
        <SettingsTopicModal
          icon={Users}
          title="Equipe"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-muted-foreground">Gerencie os membros da equipe, funções e senhas.</p>
              <Button
                size="sm"
                className="flex items-center gap-1.5 cursor-pointer flex-shrink-0"
                onClick={() => setInviteOpen(true)}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Convidar Membro</span>
              </Button>
            </div>
            {profiles.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Nenhum membro cadastrado.</p>
            ) : (
              <div className="space-y-2">
                {profiles.map((p) => {
                  const isLastAdmin = p.role === "admin" && adminCount <= 1
                  const isSelf = p.id === authUserId
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium truncate">{p.nome || "—"}</p>
                          {isSelf && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">você</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${ROLE_COLORS[p.role]}`}>
                            {USER_ROLE_LABEL[p.role]}
                          </span>
                          <p className="text-xs text-muted-foreground truncate">{p.email || "—"}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                        <select
                          value={p.role}
                          disabled={saving === p.id || (isLastAdmin && p.role === "admin")}
                          onChange={(e) => handleUpdateRole(p.id, e.target.value as UserRole)}
                          className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                          title={isLastAdmin ? "Único admin — promova outro antes de alterar" : undefined}
                        >
                          {ROLE_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                        {saving === p.id ? (
                          <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-primary" />
                        ) : (
                          <>
                            <button
                              className="p-1.5 rounded cursor-pointer text-muted-foreground hover:text-blue-500 hover:bg-blue-500/10"
                              onClick={() => setResetTarget(p)}
                              title="Redefinir senha"
                              aria-label="Redefinir senha"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <button
                                  className="p-1.5 rounded cursor-pointer text-red-500 hover:text-red-600 hover:bg-red-500/10 disabled:opacity-40 disabled:cursor-not-allowed"
                                  disabled={isLastAdmin || isSelf}
                                  title={isSelf ? "Você não pode remover a si mesmo" : isLastAdmin ? "Único admin — não pode ser removido" : "Revogar acesso"}
                                  aria-label="Revogar acesso"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Revogar acesso?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    <strong>{p.nome || p.email || p.id.slice(0, 8)}</strong> não poderá mais acessar o sistema.
                                    Esta ação não pode ser desfeita.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-red-500 hover:bg-red-600 text-white"
                                    onClick={() => handleDeleteUser(p.id, p.nome || p.email || "Usuário")}
                                  >
                                    Revogar
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </SettingsTopicModal>
      )}

      {openTopic === "resort" && isAdmin && (
        <SettingsTopicModal
          icon={Building2}
          title="Dados do resort"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <ResortSettingsForm onSaved={() => toast({ title: "Dados do resort salvos" })} />
        </SettingsTopicModal>
      )}

      {openTopic === "templates" && isAdmin && (
        <SettingsTopicModal
          icon={MessageSquareText}
          title="Templates de mensagem"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <MessageTemplatesManager />
        </SettingsTopicModal>
      )}

      {openTopic === "automacao" && isAdmin && (
        <SettingsTopicModal
          icon={MessageSquareText}
          title="Mensagens automáticas"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <ResortAutomationManager />
        </SettingsTopicModal>
      )}

      {openTopic === "faqs" && isAdmin && (
        <SettingsTopicModal
          icon={HelpCircle}
          title="Perguntas frequentes"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <ResortFaqManager />
        </SettingsTopicModal>
      )}

      {openTopic === "knowledge" && isAdmin && (
        <SettingsTopicModal
          icon={BookOpen}
          title="Documento do resort"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <ResortKnowledgeBaseManager />
        </SettingsTopicModal>
      )}

      {openTopic === "optouts" && isAdmin && (
        <SettingsTopicModal
          icon={BellOff}
          title="Opt-outs WhatsApp"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <ResortOptOutsManager />
        </SettingsTopicModal>
      )}

      {openTopic === "auditlog" && isAdmin && (
        <SettingsTopicModal
          icon={ShieldCheck}
          title="Log de auditoria"
          size="lg"
          onClose={() => setOpenTopic(null)}
        >
          <AuditLogViewer />
        </SettingsTopicModal>
      )}

      {inviteOpen && (
        <InviteMemberModal
          onClose={() => setInviteOpen(false)}
          onInvited={async (creds) => {
            setInviteOpen(false)
            setCredentials(creds)
            await refreshProfiles()
          }}
        />
      )}
      {resetTarget && (
        <ResetPasswordModal
          target={resetTarget}
          onClose={() => setResetTarget(null)}
          onReset={(password) => {
            setCredentials({ email: resetTarget.email || "—", password })
            setResetTarget(null)
          }}
        />
      )}
      {credentials && (
        <CredentialsDialog
          credentials={credentials}
          onClose={() => setCredentials(null)}
        />
      )}
    </div>
  )
}


// ─── Resort Settings Form ────────────────────────────────────────────────────

function ResortSettingsForm({ onSaved }: { onSaved: () => void }) {
  const { toast } = useToast()
  const [settings, setSettings] = useState<Partial<ResortSettings>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getResortSettings().then((s) => {
      if (s) setSettings(s)
      setLoading(false)
    })
  }, [])

  const handleSave = async () => {
    setSaving(true)
    const { id: _id, updated_at: _ua, ...patch } = settings as ResortSettings
    const result = await upsertResortSettings(patch)
    setSaving(false)
    if (!result.success) {
      toast({ title: "Erro ao salvar", description: result.error, variant: "destructive" })
      return
    }
    onSaved()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
      </div>
    )
  }

  const field = (label: string, key: keyof ResortSettings, placeholder = "", type = "text") => (
    <div>
      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
        {label}
      </label>
      <input
        type={type}
        value={(settings[key] as string) ?? ""}
        onChange={(e) => setSettings((prev) => ({ ...prev, [key]: e.target.value }))}
        placeholder={placeholder}
        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
      />
    </div>
  )

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field("Nome do resort", "nome_resort", "Resort Demo")}
        {field("Telefone / WhatsApp", "telefone_whatsapp", "+55 31 99999-0000")}
      </div>
      {field("Endereço", "endereco", "Rua das Flores, 123 — Nova Lima, MG")}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field("Chave PIX", "pix_chave", "CNPJ ou CPF")}
        {field("Titular PIX", "pix_titular", "Nome do titular")}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field("Horário check-in", "check_in_hora", "14:00", "time")}
        {field("Horário check-out", "check_out_hora", "12:00", "time")}
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
          Descrição
        </label>
        <textarea
          value={settings.descricao ?? ""}
          onChange={(e) => setSettings((prev) => ({ ...prev, descricao: e.target.value }))}
          placeholder="Breve descrição do resort..."
          rows={3}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
          Política de cancelamento
        </label>
        <textarea
          value={settings.politica_cancelamento ?? ""}
          onChange={(e) => setSettings((prev) => ({ ...prev, politica_cancelamento: e.target.value }))}
          placeholder="Descreva a política de cancelamento..."
          rows={3}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
          Informações adicionais
        </label>
        <textarea
          value={settings.informacoes_adicionais ?? ""}
          onChange={(e) => setSettings((prev) => ({ ...prev, informacoes_adicionais: e.target.value }))}
          placeholder="Informações extras para o agente de IA..."
          rows={3}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
        />
      </div>
      <div className="flex justify-end pt-2">
        <Button size="sm" disabled={saving} className="cursor-pointer" onClick={handleSave}>
          {saving ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </div>
  )
}


// ─── Message Templates Manager ───────────────────────────────────────────────

function MessageTemplatesManager() {
  const { toast } = useToast()
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<number | "new" | null>(null)
  const [form, setForm] = useState({ nome: "", conteudo: "" })
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const data = await getMessageTemplates()
    setTemplates(data)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const handleSave = async () => {
    if (!form.nome.trim() || !form.conteudo.trim()) {
      toast({ title: "Nome e conteúdo são obrigatórios", variant: "destructive" })
      return
    }
    setSaving(true)
    if (editingId === "new") {
      const result = await addMessageTemplate({
        nome: form.nome.trim(),
        canal: "whatsapp",
        conteudo: form.conteudo.trim(),
        variaveis: [],
        ativo: true,
      })
      if (!result.success) {
        toast({ title: "Erro ao criar template", description: result.error, variant: "destructive" })
      } else {
        toast({ title: "Template criado" })
        await load()
        setEditingId(null)
      }
    } else if (typeof editingId === "number") {
      const result = await updateMessageTemplate(editingId, {
        nome: form.nome.trim(),
        conteudo: form.conteudo.trim(),
      })
      if (!result.success) {
        toast({ title: "Erro ao atualizar template", description: result.error, variant: "destructive" })
      } else {
        toast({ title: "Template atualizado" })
        await load()
        setEditingId(null)
      }
    }
    setSaving(false)
  }

  const handleDelete = async (id: number, nome: string) => {
    const result = await deleteMessageTemplate(id)
    if (!result.success) {
      toast({ title: "Erro ao remover template", description: result.error, variant: "destructive" })
    } else {
      toast({ title: `"${nome}" removido` })
      await load()
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Templates de mensagem para WhatsApp.</p>
        <Button
          size="sm"
          className="flex items-center gap-1.5 cursor-pointer"
          onClick={() => { setForm({ nome: "", conteudo: "" }); setEditingId("new") }}
        >
          <Plus className="h-3.5 w-3.5" />
          Novo
        </Button>
      </div>

      {editingId !== null && (
        <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
          <h3 className="text-sm font-semibold">
            {editingId === "new" ? "Novo template" : "Editar template"}
          </h3>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Nome
            </label>
            <input
              type="text"
              value={form.nome}
              onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
              placeholder="Ex: Confirmação de reserva"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Conteúdo
            </label>
            <textarea
              value={form.conteudo}
              onChange={(e) => setForm((f) => ({ ...f, conteudo: e.target.value }))}
              placeholder="Olá {{nome}}, sua reserva foi confirmada..."
              rows={4}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              Use {"{{variavel}}"} para campos dinâmicos (ex: {"{{nome}}"}, {"{{check_in}}"}, {"{{quarto}}"}).
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditingId(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button size="sm" disabled={saving} className="cursor-pointer" onClick={handleSave}>
              {saving ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        </div>
      )}

      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">Nenhum template cadastrado.</p>
      ) : (
        <div className="space-y-2">
          {templates.map((t) => (
            <div key={t.id} className="flex items-start justify-between p-3 rounded-lg border border-border bg-muted/20 gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.nome}</p>
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{t.conteudo}</p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  className="p-1.5 rounded cursor-pointer text-muted-foreground hover:text-foreground hover:bg-muted"
                  onClick={() => { setForm({ nome: t.nome, conteudo: t.conteudo }); setEditingId(t.id) }}
                  title="Editar"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <button
                      className="p-1.5 rounded cursor-pointer text-red-500 hover:text-red-600 hover:bg-red-500/10"
                      title="Remover"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Remover template?</AlertDialogTitle>
                      <AlertDialogDescription>
                        O template <strong>{t.nome}</strong> será removido permanentemente.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-red-500 hover:bg-red-600 text-white"
                        onClick={() => handleDelete(t.id, t.nome)}
                      >
                        Remover
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}


// ─── Invite Member Modal ─────────────────────────────────────────────────────

function generateTempPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  let out = ""
  const arr = new Uint32Array(12)
  crypto.getRandomValues(arr)
  for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length]
  return out
}

function InviteMemberModal({
  onClose,
  onInvited,
}: {
  onClose: () => void
  onInvited: (creds: { email: string; password: string }) => void
}) {
  const { toast } = useToast()
  const [email, setEmail] = useState("")
  const [nome, setNome] = useState("")
  const [role, setRole] = useState<UserRole>("funcionario")
  const [password, setPassword] = useState(() => generateTempPassword())
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [onClose])

  const handleSubmit = async () => {
    setErrorMsg(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg("Email inválido")
      return
    }
    if (password.trim().length < 8) {
      setErrorMsg("Senha deve ter pelo menos 8 caracteres")
      return
    }
    setSubmitting(true)
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        nome: nome.trim(),
        role,
        password: password.trim(),
      }),
    })
    setSubmitting(false)
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setErrorMsg(json.error ?? "Falha ao criar usuário")
      toast({ title: "Falha ao convidar", description: json.error, variant: "destructive" })
      return
    }
    onInvited({ email: email.trim().toLowerCase(), password: password.trim() })
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div
        className="relative z-10 w-full max-w-md mx-4 lg-glass-panel rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">Convidar Membro</h2>
          </div>
          <button
            className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="funcionario@resort.com"
              autoFocus
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Nome
            </label>
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome completo (opcional)"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Função
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
            >
              <option value="funcionario">Funcionário(a)</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Senha temporária
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPassword(generateTempPassword())}
              >
                Gerar
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Compartilhe essa senha com o novo membro. Ele poderá alterar depois.
            </p>
          </div>

          {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}
        </div>

        <div className="px-6 py-4 border-t border-border flex justify-end gap-3">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button size="sm" disabled={submitting} onClick={handleSubmit}>
            Convidar
          </Button>
        </div>
      </div>
    </div>
  )
}


// ─── Credentials Dialog ──────────────────────────────────────────────────────

function CredentialsDialog({
  credentials,
  onClose,
}: {
  credentials: { email: string; password: string }
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  const copyAll = async () => {
    const text = `Email: ${credentials.email}\nSenha: ${credentials.password}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  return (
    <div className="fixed inset-0 z-[210] flex items-center justify-center" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div
        className="relative z-10 w-full max-w-md mx-4 lg-glass-panel rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Check className="h-5 w-5 text-green-500" />
            Membro criado
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Compartilhe estas credenciais com o novo membro. Esta tela <strong>não vai aparecer novamente</strong>.
          </p>
          <div className="mt-4 rounded-lg border border-border bg-muted/40 px-4 py-3 space-y-2">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Email</p>
              <p className="text-sm font-mono">{credentials.email}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Senha</p>
              <p className="text-sm font-mono">{credentials.password}</p>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={copyAll}
              className={`flex items-center gap-1.5 transition-colors ${copied ? "text-green-500 border-green-500/40" : ""}`}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copiado!" : "Copiar"}
            </Button>
            <Button size="sm" onClick={onClose}>Fechar</Button>
          </div>
        </div>
      </div>
    </div>
  )
}


// ─── Reset Password Modal (admin) ────────────────────────────────────────────

function ResetPasswordModal({
  target,
  onClose,
  onReset,
}: {
  target: UserProfile
  onClose: () => void
  onReset: (password: string) => void
}) {
  const { toast } = useToast()
  const [password, setPassword] = useState(() => generateTempPassword())
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [onClose])

  const handleSubmit = async () => {
    setErrorMsg(null)
    if (password.trim().length < 8) {
      setErrorMsg("Senha deve ter pelo menos 8 caracteres")
      return
    }
    setSubmitting(true)
    const res = await fetch(`/api/admin/users/${target.id}/password`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: password.trim() }),
    })
    setSubmitting(false)
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setErrorMsg(json.error ?? "Falha ao redefinir senha")
      toast({ title: "Falha ao redefinir senha", description: json.error, variant: "destructive" })
      return
    }
    toast({ title: "Senha redefinida", description: "O usuário será forçado a trocar a senha no próximo login." })
    onReset(password.trim())
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center" onClick={onClose}>
      <div className="fixed inset-0 lg-glass-overlay" />
      <div
        className="relative z-10 w-full max-w-md mx-4 lg-glass-panel rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-blue-500" />
            <h2 className="text-lg font-semibold">Redefinir senha</h2>
          </div>
          <button
            className="p-1 rounded hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div className="rounded-md bg-muted/40 border border-border px-3 py-2">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Usuário</p>
            <p className="text-sm font-medium">{target.nome || "—"}</p>
            <p className="text-xs text-muted-foreground">{target.email || target.id.slice(0, 8)}</p>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Nova senha
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPassword(generateTempPassword())}
              >
                Gerar
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              O usuário será obrigado a trocar a senha no próximo login.
            </p>
          </div>

          {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}
        </div>

        <div className="px-6 py-4 border-t border-border flex justify-end gap-3">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button size="sm" disabled={submitting} onClick={handleSubmit}>
            Redefinir
          </Button>
        </div>
      </div>
    </div>
  )
}


// ─── Change My Password (self) ───────────────────────────────────────────────

function ChangeMyPasswordCard({
  onChanged,
  mustChange,
}: {
  onChanged: () => void
  mustChange: boolean
}) {
  const { toast } = useToast()
  const [newPwd, setNewPwd] = useState("")
  const [confirm, setConfirm] = useState("")
  const [show, setShow] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleSubmit = async () => {
    setErrorMsg(null)
    if (newPwd.length < 8) {
      setErrorMsg("A nova senha precisa ter ao menos 8 caracteres")
      return
    }
    if (newPwd !== confirm) {
      setErrorMsg("As senhas não coincidem")
      return
    }
    setSaving(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const prevMeta = user?.user_metadata ?? {}
    const { error } = await supabase.auth.updateUser({
      password: newPwd,
      data: { ...prevMeta, must_change_password: false },
    })
    if (error) {
      setSaving(false)
      setErrorMsg(error.message)
      toast({ title: "Falha ao alterar senha", description: error.message, variant: "destructive" })
      return
    }
    setSaving(false)
    setNewPwd("")
    setConfirm("")
    toast({ title: "Senha alterada com sucesso" })
    onChanged()
  }

  return (
    <Card className={mustChange ? "border-yellow-500/40 bg-yellow-500/5" : ""}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          Alterar Senha
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {mustChange && (
          <div className="text-xs rounded-md border border-yellow-500/40 bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 px-3 py-2">
            Sua senha atual é temporária. Defina uma nova senha para continuar usando o sistema.
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Nova senha
            </label>
            <div className="relative">
              <input
                type={show ? "text" : "password"}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                className="h-9 w-full rounded-md border border-border bg-background pl-3 pr-9 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={show ? "Ocultar" : "Mostrar"}
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
              Confirmar nova senha
            </label>
            <input
              type={show ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repita a senha"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>
        {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={saving || !newPwd || !confirm}
            onClick={handleSubmit}
            className="cursor-pointer"
          >
            Alterar Senha
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}


// ─── Section wrapper ─────────────────────────────────────────────────────────

function SettingsSection({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section>
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 px-1">
        {title}
      </h2>
      <div className="lg-glass-panel rounded-xl overflow-hidden lg-glass-divide-y">
        {children}
      </div>
    </section>
  )
}
