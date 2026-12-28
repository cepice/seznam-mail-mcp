import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

export const SERVER_NAME = "seznam-mail-mcp"
export const SERVER_VERSION = "1.0.0"
export const PROTOCOL_VERSION = "2025-06-18"

export const HOME = homedir()
export const DEFAULT_PASS_FILE = join(HOME, ".config", "opencode", "secrets", "seznam-mail.key")

export const IMAP_HOST = process.env.SEZNAM_IMAP_HOST || "imap.seznam.cz"
export const IMAP_PORT = Number.parseInt(process.env.SEZNAM_IMAP_PORT || "993", 10) || 993
export const IMAP_SECURE = String(process.env.SEZNAM_IMAP_SECURE ?? "true").toLowerCase() !== "false"
export const MAIL_USER = (process.env.SEZNAM_MAIL_USER || "").trim()
export const PASS_FILE = process.env.SEZNAM_MAIL_PASS_FILE || DEFAULT_PASS_FILE
export const DEFAULT_FOLDER = process.env.SEZNAM_MAIL_FOLDER || "INBOX"

export const HTTP_PORT = Number.parseInt(process.env.MCP_HTTP_PORT || "8767", 10) || 8767
export const HTTP_HOST = "127.0.0.1"
export const TUNNEL_HEALTH_PORT = Number.parseInt(process.env.SEZNAM_TUNNEL_HEALTH_PORT || "8768", 10) || 8768
export const MAX_OUTPUT_CHARS = 400000

const secrets = new Set()

export function rememberSecret(value) {
  if (typeof value === "string" && value.length >= 4) secrets.add(value)
}

export function knownSecrets() {
  return [...secrets]
}

export function credentialStatus() {
  let pass = process.env.SEZNAM_MAIL_PASS || ""
  let source = pass ? "env" : "none"
  if (!pass && existsSync(PASS_FILE)) {
    try {
      pass = readFileSync(PASS_FILE, "utf8").trim()
      if (pass) source = "file"
    } catch {
      pass = ""
    }
  }
  if (pass) rememberSecret(pass)
  return { user: MAIL_USER, pass, source }
}

export function getCredentials() {
  const status = credentialStatus()
  const missing = []
  if (!status.user) missing.push("SEZNAM_MAIL_USER (e-mailová adresa)")
  if (!status.pass) missing.push("heslo pro aplikace v SEZNAM_MAIL_PASS_FILE (" + PASS_FILE + ") nebo v SEZNAM_MAIL_PASS")
  if (missing.length) {
    throw new Error("Chybí přihlášení k Seznam Email: " + missing.join(" a ") + ".")
  }
  return { user: status.user, pass: status.pass }
}
