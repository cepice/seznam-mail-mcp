import { knownSecrets } from "./config.js"

export function redact(value) {
  let out = String(value ?? "")
  for (const secret of knownSecrets()) {
    if (secret && out.includes(secret)) out = out.split(secret).join("[REDACTED]")
  }
  return out
}

export function safeError(error) {
  if (!error) return "Neznámá chyba"
  const parts = []
  const text = error.responseText || error.message || String(error)
  parts.push(String(text))
  if (error.serverResponseCode && !parts[0].includes(String(error.serverResponseCode))) {
    parts.push(String(error.serverResponseCode))
  }
  return redact(parts.join(" · ")).replace(/\s+/g, " ").trim().slice(0, 600)
}
