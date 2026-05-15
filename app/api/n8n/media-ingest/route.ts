import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase-admin"

const BUCKET = "wpp-media"

/**
 * Called by n8n right after it downloads a binary from Meta WhatsApp.
 * Uploads the binary to Supabase Storage and returns the storage path.
 *
 * Auth: shared secret in `Authorization: Bearer <N8N_SHARED_SECRET>`.
 *
 * Multipart form fields:
 *   - file:         binary (required)
 *   - kind:         "audio" | "image" | "document" (required)
 *   - message_id:   WhatsApp message id, used as filename stem (required)
 *   - mime_type:    optional (used to pick extension if needed)
 *   - filename:     optional (preserved for documents)
 *
 * Response: { storage_path, mime_type, filename }
 */
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization") ?? ""
  const expected = process.env.N8N_SHARED_SECRET
  if (!expected) {
    return NextResponse.json(
      { error: "N8N_SHARED_SECRET not configured" },
      { status: 500 },
    )
  }
  if (authHeader !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const form = await req.formData().catch(() => null)
  if (!form) {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 })
  }

  const file = form.get("file")
  const kind = String(form.get("kind") ?? "")
  const messageId = String(form.get("message_id") ?? "")
  const mimeType = (form.get("mime_type") ? String(form.get("mime_type")) : "") || undefined
  const filename = (form.get("filename") ? String(form.get("filename")) : "") || undefined

  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 })
  }
  if (!["audio", "image", "document"].includes(kind)) {
    return NextResponse.json({ error: "kind must be audio|image|document" }, { status: 400 })
  }
  if (!messageId) {
    return NextResponse.json({ error: "message_id is required" }, { status: 400 })
  }

  const ext = pickExtension({ kind, mimeType, filename })
  const datePrefix = new Date().toISOString().slice(0, 10) // YYYY-MM-DD
  const safeId = messageId.replace(/[^a-zA-Z0-9_.-]/g, "_")
  const storagePath = `${datePrefix}/${safeId}${ext}`

  const admin = createAdminClient()
  const arrayBuf = await file.arrayBuffer()
  const { error: upErr } = await admin
    .storage
    .from(BUCKET)
    .upload(storagePath, arrayBuf, {
      contentType: mimeType ?? file.type ?? "application/octet-stream",
      upsert: true,
    })
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 })
  }

  return NextResponse.json({
    storage_path: storagePath,
    mime_type: mimeType ?? file.type ?? null,
    filename: filename ?? null,
  })
}

function pickExtension({
  kind, mimeType, filename,
}: { kind: string; mimeType?: string; filename?: string }): string {
  if (filename && filename.includes(".")) {
    const e = filename.slice(filename.lastIndexOf("."))
    if (e.length <= 6) return e
  }
  if (mimeType) {
    if (mimeType.includes("ogg")) return ".ogg"
    if (mimeType.includes("mpeg")) return ".mp3"
    if (mimeType.includes("mp4") && kind === "audio") return ".m4a"
    if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return ".jpg"
    if (mimeType.includes("png")) return ".png"
    if (mimeType.includes("webp")) return ".webp"
    if (mimeType.includes("pdf")) return ".pdf"
  }
  if (kind === "audio") return ".ogg"
  if (kind === "image") return ".jpg"
  return ".bin"
}
