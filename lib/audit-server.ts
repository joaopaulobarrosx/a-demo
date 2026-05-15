import { createAdminClient } from "./supabase-admin"
import type { NextRequest } from "next/server"

export interface AuditPayload {
  actor_id?: string | null
  actor_email?: string | null
  action: string
  resource_type?: string | null
  resource_id?: string | null
  details?: Record<string, unknown> | null
}

export async function logAudit(req: NextRequest, payload: AuditPayload): Promise<void> {
  try {
    const admin = createAdminClient()
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null
    const user_agent = req.headers.get("user-agent") ?? null
    await admin.from("audit_log").insert({
      actor_id: payload.actor_id ?? null,
      actor_email: payload.actor_email ?? null,
      action: payload.action,
      resource_type: payload.resource_type ?? null,
      resource_id: payload.resource_id ?? null,
      ip,
      user_agent,
      details: payload.details ?? null,
    })
  } catch (err) {
    console.error("[audit] failed to write audit log:", err)
  }
}
