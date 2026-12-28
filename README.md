# seznam-mail-mcp

Lokální MCP server pro e-mailovou schránku na Seznamu (Seznam Email, Email Profi, Email.cz). Přihlašuje se přes IMAP a umí poštu vypsat, hledat, číst, číst vlákna a přílohy a ukládat koncepty. E-maily **neodesílá**, **nemaže** a nic neoznačuje jako přečtené.

Server jde použít v OpenCode / Rune, Claude Desktop, Claude Code, Cursoru a dalších MCP klientech. Do ChatGPT (web) se dostane přes OpenAI Secure MCP Tunnel (viz [NAVOD-ChatGPT.md](NAVOD-ChatGPT.md)).

## Nástroje

| Nástroj | Co dělá |
| --- | --- |
| `list_folders` | Vypíše složky s počty zpráv a nepřečtených (role inbox, drafts, sent, trash, junk, archive) |
| `search_emails` | Hledá ve složce podle odesílatele, příjemce, předmětu, textu, data, nepřečtených, hvězdičky a přílohy. Vrací hlavičky, nejnovější první |
| `read_email` | Přečte zprávu podle UID a složky (HTML převede na text), vypíše přílohy. Neoznačí jako přečtené |
| `read_thread` | Poskládá vlákno z hlaviček Message-ID, References a In-Reply-To, včetně zpráv ve složce sent |
| `read_attachment` | Vrátí přílohu podle indexu: textové jako text, ostatní jako base64 (max 300 kB) |
| `create_draft` | Uloží koncept do složky drafts, případně koncept odpovědi s citací (`reply_to_uid`). Neodesílá |

Obsah e-mailů jsou data třetích stran. Server je jen vrací jako text, nevykonává žádné pokyny z nich.

## Bezpečnost a soukromí

- Jediná oprávněná operace mimo čtení je `APPEND` zprávy do složky drafts. Žádný nástroj neumí odeslat, smazat, přesunout ani změnit příznaky zpráv.
- Přihlašovací údaje se načítají z prostředí nebo ze souboru mimo repozitář. Heslo se nikdy neloguje, chybové hlášky ho nahrazují za `[REDACTED]`.
- HTTP režim poslouchá jen na `127.0.0.1`, volitelně s `Authorization: Bearer` přes `MCP_HTTP_TOKEN`. Pro ChatGPT se používá odchozí tunel, žádný port do internetu se neotvírá.
- TLS certifikát serveru Seznam se ověřuje, minimum je TLS 1.2.
- Čtení zpráv používá `BODY.PEEK[]`, takže se zprávy nemění (zůstávají nepřečtené).

## Požadavky

- Node.js 20 a novější
- Účet na Seznamu s e-mailem (funguje pro @seznam.cz, @email.cz i vlastní domény na Seznam Email Profi)
- Heslo pro aplikace z https://ucet.seznam.cz/protocol-password (povinné, pokud má účet dvoufázové ověření; u Seznamu se bez něj IMAP přihlášení odmítne)

## Nastavení přihlášení

Heslo pro aplikace ulož mimo repozitář, například do `%USERPROFILE%\.config\opencode\secrets\seznam-mail.key` (jen samotné heslo, bez uvozovek). Adresu schránky dej do proměnné `SEZNAM_MAIL_USER`.

```powershell
npm install
$env:SEZNAM_MAIL_USER = 'karel@nemamweb.cz'
$env:SEZNAM_MAIL_PASS_FILE = "$env:USERPROFILE\.config\opencode\secrets\seznam-mail.key"
node src/main.js --selftest --live
```

## Použití

### OpenCode / Rune (stdio)

```powershell
powershell -ExecutionPolicy Bypass -File bin\register-rune.ps1
```

Skript zapíše do `~/.config/opencode/opencode.json` server `seznam-mail` a udělá zálohu původního configu. MCP server se používá přes stdio, pro každé volání nástroje se otevře nové IMAP spojení a po dokončení se zavře.

### Claude Desktop (stdio)

Do `claude_desktop_config.json` přidej:

```json
{
  "mcpServers": {
    "seznam-mail": {
      "command": "node",
      "args": ["C:\\cesta\\k\\seznam-mail-mcp\\src\\main.js", "--stdio"],
      "env": {
        "SEZNAM_MAIL_USER": "karel@nemamweb.cz",
        "SEZNAM_MAIL_PASS_FILE": "C:\\Users\\PC\\.config\\opencode\\secrets\\seznam-mail.key"
      }
    }
  }
}
```

### Claude Code

```powershell
claude mcp add seznam-mail --env SEZNAM_MAIL_USER=karel@nemamweb.cz --env SEZNAM_MAIL_PASS_FILE=C:\Users\PC\.config\opencode\secrets\seznam-mail.key -- node "C:\cesta\k\seznam-mail-mcp\src\main.js" --stdio
```

### HTTP režim (ChatGPT tunel, vzdálené klienty)

```powershell
node src/main.js --http
```

- MCP endpoint: `http://127.0.0.1:8767/mcp` (POST, JSON-RPC, bezstavový)
- Health: `http://127.0.0.1:8767/healthz`
- Volitelná ochrana: `MCP_HTTP_TOKEN` (pak je potřeba hlavička `Authorization: Bearer ...`)

Pro ChatGPT je připravený samostatný tunel (varianta B): `bin\tunnel-setup.ps1`, `bin\install-autostart.ps1` a postup v [NAVOD-ChatGPT.md](NAVOD-ChatGPT.md).

## Konfigurace

| Proměnná | Výchozí | Význam |
| --- | --- | --- |
| `SEZNAM_MAIL_USER` | (povinné) | Celá e-mailová adresa |
| `SEZNAM_MAIL_PASS_FILE` | `~/.config/opencode/secrets/seznam-mail.key` | Soubor s heslem pro aplikace |
| `SEZNAM_MAIL_PASS` | | Heslo přímo v prostředí (má přednost před souborem) |
| `SEZNAM_IMAP_HOST` | `imap.seznam.cz` | IMAP server |
| `SEZNAM_IMAP_PORT` | `993` | IMAP port (SSL) |
| `SEZNAM_MAIL_FOLDER` | `INBOX` | Výchozí složka |
| `MCP_HTTP_PORT` | `8767` | Port HTTP režimu (jen 127.0.0.1) |
| `MCP_HTTP_TOKEN` | | Volitelný Bearer token pro HTTP režim |
| `SEZNAM_TUNNEL_HEALTH_PORT` | `8768` | Health port tunelového klienta |

## Omezení a zvláštnosti Seznamu

- Seznam vyžaduje heslo pro aplikace, běžné heslo k účtu na IMAP nefunguje.
- Seznam uzavře spojení, když dostane `UID SEARCH HEADER IN-REPLY-TO` nebo `UID SEARCH HEADER REFERENCES`. `read_thread` proto předky hledá přes `HEADER MESSAGE-ID` a odpovědi skenuje z hlaviček zpráv od data původní zprávy. Volání může trvat 2 až 5 sekund, u starých vláken déle.
- `search_emails` s `has_attachment` projde až 200 nejnovějších shod a filtruje podle struktury zprávy.
- Čerstvě uložený koncept se může v hledání na Seznamu objevit až po chvíli (indexace). Ve složce drafts je vidět hned.
- Názvy složek bývají anglicky (`INBOX`, `sent`, `drafts`, `archive`, `spam`, `trash`), nástroje ale přijímají i české aliasy (Koncepty, Odeslaná pošta, Koš apod.).

## Testy

```powershell
node src/main.js --selftest          # 16 kontraktních kontrol bez sítě
node src/main.js --selftest --live   # navíc list_folders, search_emails a read_email proti skutečné schránce
```

## Struktura

```
src/main.js      vstupní bod (--stdio, --http, --selftest, --live)
src/server.js    MCP JSON-RPC (initialize, tools/list, tools/call), stdio a HTTP
src/tools.js     definice a obsluha 6 nástrojů
src/mail.js      IMAP připojení, složky, parsování zpráv
src/config.js    konfigurace a načtení hesla
src/redact.js    skrývání tajemství v chybách
bin/             skripty pro Rune, tunel, autostart
```
