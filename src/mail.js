import { ImapFlow } from "imapflow"
import { simpleParser } from "mailparser"
import { convert as htmlToText } from "html-to-text"
import {
  IMAP_HOST, IMAP_PORT, IMAP_SECURE, SERVER_NAME, SERVER_VERSION, MAX_OUTPUT_CHARS, getCredentials,
} from "./config.js"

const ROLE_ALIASES = {
  inbox: ["inbox", "doručená pošta", "dorucena posta", "příchozí pošta", "prichozi posta"],
  drafts: ["drafts", "draft", "koncepty", "koncept"],
  sent: ["sent", "sent items", "sent mail", "sent messages", "odeslaná pošta", "odeslana posta", "odeslané", "odeslane"],
  trash: ["trash", "deleted", "deleted items", "koš", "kos", "smeti"],
  junk: ["junk", "spam", "junk email", "nevyžádaná pošta", "nevyzadana posta", "nevyžádané", "nevyzadane"],
  archive: ["archive", "archiv"],
}

export function roleFromSpecialUse(specialUse) {
  const s = String(specialUse || "").toLowerCase()
  if (s === "\\inbox") return "inbox"
  if (s === "\\drafts") return "drafts"
  if (s === "\\sent") return "sent"
  if (s === "\\trash") return "trash"
  if (s === "\\junk") return "junk"
  if (s === "\\archive") return "archive"
  if (s === "\\all") return "all"
  return null
}

export function roleFromAlias(value) {
  const lower = String(value || "").trim().toLowerCase()
  for (const [role, aliases] of Object.entries(ROLE_ALIASES)) {
    if (aliases.includes(lower)) return role
  }
  return null
}

export function folderRole(entry) {
  const fromSpecial = roleFromSpecialUse(entry.specialUse)
  if (fromSpecial) return fromSpecial
  return roleFromAlias(entry.name) || roleFromAlias(entry.path)
}

export async function withImap(fn) {
  const { user, pass } = getCredentials()
  const client = new ImapFlow({
    host: IMAP_HOST,
    port: IMAP_PORT,
    secure: IMAP_SECURE,
    auth: { user, pass },
    logger: false,
    socketTimeout: 90000,
    greetingTimeout: 20000,
    connectionTimeout: 20000,
    tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
    clientInfo: { name: SERVER_NAME, version: SERVER_VERSION },
  })
  let connected = false
  try {
    await client.connect()
    connected = true
    return await fn(client)
  } catch (error) {
    if (error && error.authenticationFailed) {
      const detail = String(error.responseText || error.message || "").replace(/\s+/g, " ").trim()
      throw new Error("Přihlášení k Seznam IMAP selhalo pro " + user + ": " + detail)
    }
    throw error
  } finally {
    try {
      if (client.usable) await client.logout()
      else client.close()
    } catch {
      try { client.close() } catch {}
    }
  }
}

export async function getFolderList(client) {
  let raw = null
  try {
    raw = await client.list({ statusQuery: { messages: true, unseen: true } })
  } catch {
    raw = await client.list()
  }
  const out = []
  for (const m of raw) {
    let status = m.status
    if (!status) {
      try {
        status = (await client.status(m.path, { messages: true, unseen: true })) || undefined
      } catch {
        status = undefined
      }
    }
    out.push({
      path: m.path,
      name: m.name,
      role: folderRole(m),
      special_use: m.specialUse || null,
      messages: status?.messages ?? null,
      unseen: status?.unseen ?? null,
    })
  }
  return out
}

export async function resolveFolder(client, input, preferredRole) {
  const raw = await client.list()
  const wanted = String(input ?? "").trim()
  if (!wanted) {
    if (preferredRole) {
      const hit = raw.find((m) => folderRole(m) === preferredRole)
      if (hit) return hit.path
      throw new Error("Složka s rolí " + preferredRole + " nebyla nalezena. Dostupné složky: " + raw.map((m) => m.path).join(", "))
    }
    return "INBOX"
  }
  const lower = wanted.toLowerCase()
  const byPath = raw.find((m) => m.path.toLowerCase() === lower)
  if (byPath) return byPath.path
  const byName = raw.find((m) => m.name.toLowerCase() === lower)
  if (byName) return byName.path
  const role = roleFromAlias(lower)
  if (role) {
    const hit = raw.find((m) => folderRole(m) === role)
    if (hit) return hit.path
  }
  const available = raw.map((m) => m.path).join(", ")
  throw new Error('Složka "' + wanted + '" nebyla nalezena. Dostupné složky: ' + available)
}

function formatOneAddress(a) {
  if (!a) return ""
  if (typeof a === "string") return a
  const address = a.address || ""
  const name = String(a.name || "").trim()
  if (name && address) return name + " <" + address + ">"
  return address || name || ""
}

export function formatAddressList(list) {
  if (!list) return ""
  if (typeof list === "string") return list
  if (Array.isArray(list)) return list.map((a) => {
    if (a && Array.isArray(a.group)) return a.group.map(formatOneAddress).filter(Boolean).join(", ")
    return formatOneAddress(a)
  }).filter(Boolean).join(", ")
  if (Array.isArray(list.value)) return formatAddressList(list.value)
  if (typeof list.text === "string" && list.text) return list.text
  return formatOneAddress(list)
}

export function isoDate(value) {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function isAttachmentPart(part) {
  const disposition = String(part.disposition || "").toLowerCase()
  const filename = (part.dispositionParameters && part.dispositionParameters.filename) || (part.parameters && part.parameters.name) || ""
  if (disposition === "attachment") return true
  if (disposition === "inline") return false
  return Boolean(filename)
}

export function countAttachments(part) {
  if (!part) return 0
  const children = Array.isArray(part.childNodes)
    ? part.childNodes
    : part.childNodes && typeof part.childNodes === "object"
      ? Object.values(part.childNodes)
      : null
  if (children) {
    let total = 0
    for (const child of children) total += countAttachments(child)
    return total
  }
  return isAttachmentPart(part) ? 1 : 0
}

export function summarizeEnvelope(msg) {
  const env = msg.envelope || {}
  return {
    uid: msg.uid,
    date: isoDate(env.date || msg.internalDate),
    from: formatAddressList(env.from),
    to: formatAddressList(env.to),
    subject: env.subject || "",
    seen: msg.flags ? msg.flags.has("\\Seen") : null,
    flagged: msg.flags ? msg.flags.has("\\Flagged") : null,
    attachments: countAttachments(msg.bodyStructure),
    size: msg.size ?? null,
  }
}

export async function parseMessage(source) {
  return simpleParser(source)
}

export function truncate(text, maxChars) {
  const s = String(text ?? "")
  const requested = Number(maxChars)
  const limit = Math.max(200, Math.min(Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 20000, MAX_OUTPUT_CHARS))
  if (s.length <= limit) return s
  return s.slice(0, limit) + "\n… (zkráceno, původně " + s.length + " znaků)"
}

export function messageBodyText(parsed, maxChars) {
  let text = parsed.text || ""
  if (!text && parsed.html) {
    text = htmlToText(String(parsed.html), { wordwrap: false })
  }
  text = String(text || "").replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim()
  return truncate(text, maxChars)
}

export function normalizeReferences(value) {
  if (!value) return []
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean)
  return String(value).split(/\s+/).map((v) => v.trim()).filter(Boolean)
}

export function describeParsed(parsed, extra = {}) {
  return {
    ...extra,
    message_id: parsed.messageId || null,
    in_reply_to: parsed.inReplyTo || null,
    references: normalizeReferences(parsed.references),
    date: isoDate(parsed.date),
    from: formatAddressList(parsed.from && parsed.from.value ? parsed.from.value : parsed.from),
    to: formatAddressList(parsed.to && parsed.to.value ? parsed.to.value : parsed.to),
    cc: formatAddressList(parsed.cc && parsed.cc.value ? parsed.cc.value : parsed.cc) || undefined,
    bcc: formatAddressList(parsed.bcc && parsed.bcc.value ? parsed.bcc.value : parsed.bcc) || undefined,
    subject: parsed.subject || "",
    attachments: (parsed.attachments || []).map((a, index) => ({
      index,
      filename: a.filename || null,
      content_type: a.contentType || null,
      size: a.size ?? (a.content ? a.content.length : null),
    })),
  }
}
