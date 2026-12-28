import { handleMessage, handleJsonRpcPayload, startStdio, startHttp } from "./server.js"
import { SERVER_NAME, SERVER_VERSION, PROTOCOL_VERSION, MAIL_USER, credentialStatus, HTTP_PORT } from "./config.js"
import { tools, toolByName } from "./tools.js"
import { safeError } from "./redact.js"

const args = process.argv.slice(2)

function hasFlag(flag) {
  return args.includes(flag)
}

async function selftest(live) {
  const results = []
  const check = (name, condition, detail) => {
    results.push({ name, ok: Boolean(condition), detail })
  }

  const init = await handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL_VERSION } })
  check("initialize", init && init.result && init.result.serverInfo && init.result.serverInfo.name === SERVER_NAME, init && init.result && init.result.serverInfo)

  const list = await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" })
  const names = (list && list.result && list.result.tools || []).map((t) => t.name)
  const expected = ["list_folders", "search_emails", "read_email", "read_thread", "read_attachment", "create_draft"]
  check("tools/list", expected.every((n) => names.includes(n)) && names.length === expected.length, names)
  check("unique tool names", new Set(names).size === names.length)
  check("no send/delete tool", !names.some((n) => /send|delete|remove|move|mark/i.test(n)))

  const unknown = await handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "neexistuje" } })
  check("unknown tool is an error", unknown && unknown.error && unknown.error.code === -32602)

  const missingArg = await handleMessage({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "read_email", arguments: {} } })
  const missingText = JSON.stringify(missingArg)
  check("missing required arg", missingText.includes('"isError":true') && missingText.includes("uid"), missingText.slice(0, 160))

  const emptyBody = await handleMessage({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "create_draft", arguments: { body: "   " } } })
  check("empty draft body rejected", JSON.stringify(emptyBody).includes('"isError":true'))

  const unknownArg = await handleMessage({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "list_folders", arguments: { x: 1 } } })
  check("unknown arg rejected", JSON.stringify(unknownArg).includes('"isError":true'))

  const batch = await handleJsonRpcPayload([
    { jsonrpc: "2.0", id: 7, method: "ping" },
    { jsonrpc: "2.0", id: 8, method: "ping" },
  ])
  check("batch payload", Array.isArray(batch) && batch.length === 2)

  for (const t of tools) {
    check("schema: " + t.name, t.inputSchema && t.inputSchema.type === "object" && typeof t.description === "string" && t.description.length > 20)
  }

  const status = credentialStatus()
  check("credentials present (required for --live)", !live || Boolean(status.user && status.source !== "none"), { user: status.user || null, passwordSource: status.source, live })

  if (live) {
    const foldersResp = await handleMessage({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "list_folders", arguments: {} } })
    const folders = safeParse(foldersResp)
    check("live: list_folders", folders && Array.isArray(folders.folders), folders ? folders.folders.map((f) => f.path + " [" + (f.role || "-") + "] " + f.messages + "/" + f.unseen) : foldersResp)
    const searchResp = await handleMessage({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "search_emails", arguments: { limit: 3 } } })
    const search = safeParse(searchResp)
    check("live: search_emails", search && typeof search.total_matches === "number", search ? { total: search.total_matches, returned: search.returned } : searchResp)
    if (search && search.emails && search.emails.length) {
      const first = search.emails[0]
      const readResp = await handleMessage({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "read_email", arguments: { uid: first.uid, folder: search.folder, max_chars: 600 } } })
      const mail = safeParse(readResp)
      check("live: read_email", mail && typeof mail.text === "string" && mail.uid === first.uid, mail ? { subject: mail.subject, from: mail.from, textLength: mail.text.length, attachments: mail.attachments.length } : readResp)
    }
  }

  let failed = 0
  for (const r of results) {
    if (!r.ok) failed++
    process.stdout.write((r.ok ? "PASS" : "FAIL") + "  " + r.name + (r.ok ? "" : "  -> " + JSON.stringify(r.detail).slice(0, 400)) + "\n")
  }
  process.stdout.write("\n" + (results.length - failed) + "/" + results.length + " checks passed\n")
  if (failed) process.exitCode = 1
}

function safeParse(response) {
  try {
    if (response && response.result && response.result.isError) return { __error: response.result.content[0].text }
    return JSON.parse(response.result.content[0].text)
  } catch {
    return null
  }
}

async function main() {
  if (hasFlag("--help") || hasFlag("-h")) {
    process.stdout.write(SERVER_NAME + " " + SERVER_VERSION + "\n")
    process.stdout.write("Usage: node src/main.js [--stdio | --http | --selftest [--live]]\n")
    process.stdout.write("Env: SEZNAM_MAIL_USER, SEZNAM_MAIL_PASS_FILE or SEZNAM_MAIL_PASS, SEZNAM_IMAP_HOST, MCP_HTTP_PORT (default " + HTTP_PORT + "), MCP_HTTP_TOKEN\n")
    process.stdout.write("Account: " + (MAIL_USER || "(SEZNAM_MAIL_USER not set)") + "\n")
    return
  }
  if (hasFlag("--selftest")) {
    await selftest(hasFlag("--live"))
    return
  }
  if (hasFlag("--http")) {
    startHttp()
    return
  }
  startStdio()
}

main().catch((error) => {
  process.stderr.write("Fatal: " + safeError(error) + "\n")
  process.exit(1)
})
