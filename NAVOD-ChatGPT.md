# Připojení k ChatGPT (samostatný tunel, varianta B)

Tímhle se MCP server `seznam-mail` připojí k ChatGPT jako samostatný konektor **Seznam Mail**. Používá vlastní tunel a vlastní runtime klíč, takže se nemíchá s konektorem OpenCode.

## 1. Vytvoř tunel a klíč v OpenAI (v prohlížeči)

1. Otevři https://platform.openai.com/settings/organization/tunnels a vytvoř nový tunel, pojmenuj ho například `Seznam Mail`. Zkopíruj `tunnel_id` (tvar `tunnel_0123...`).
2. Otevři https://platform.openai.com/settings/organization/api-keys a vytvoř **Restricted** runtime klíč jen s oprávněním **Tunnels: Read + Use**. Klíč nikam neukládej do souborů v repozitáři.

## 2. Lokální nastavení (jednou)

V PowerShellu v adresáři projektu:

```powershell
powershell -ExecutionPolicy Bypass -File bin\tunnel-setup.ps1
```

Skript ověří a použije už stažený `tunnel-client` (jinak ho stáhne z GitHubu a ověří SHA256) a zeptá se na `tunnel_id` a runtime klíč. Klíč se nikdy nevypíše. Uloží uživatelské proměnné prostředí:

- `SEZNAM_TUNNEL_ID`
- `SEZNAM_TUNNEL_API_KEY`
- `SEZNAM_TUNNEL_CLIENT_BIN`
- `SEZNAM_MCP_URL=http://127.0.0.1:8767/mcp`
- `SEZNAM_TUNNEL_HEALTH_PORT=8768`
- `SEZNAM_MAIL_USER` (když ještě není nastavená)

## 3. Autostart a spuštění

```powershell
powershell -ExecutionPolicy Bypass -File bin\install-autostart.ps1
```

Do složky Startup přibude zástupce `Seznam-Mail-ChatGPT.lnk`, který po přihlášení spustí nejdřív MCP server na `127.0.0.1:8767` a pak tunelový klient. Bez restartu to spusť ručně:

```powershell
powershell -ExecutionPolicy Bypass -File bin\start-stack.ps1
```

Kontrola:

```powershell
curl http://127.0.0.1:8767/healthz    # {"ok":true,"tools":6,...}
curl http://127.0.0.1:8768/readyz     # 200, tunel je připravený
```

## 4. Konektor v ChatGPT

1. Otevři https://chatgpt.com/#settings/Connectors (nebo Plugins, podle aktuálního UI).
2. Přidej vlastní konektor (Add custom MCP server / New connector).
3. Jako typ připojení vyber **Tunnel** a vyber tunel `Seznam Mail` (nebo vlož jeho `tunnel_id`).
4. Pojmenuj konektor `Seznam Mail` a ulož. V seznamu nástrojů by mělo být 6 nástrojů: `list_folders`, `search_emails`, `read_email`, `read_thread`, `read_attachment`, `create_draft`.
5. V novém chatu konektor zapni přes **+** a **Connectors**.

## 5. Zkušební dotaz

```
Použij konektor Seznam Mail. Ukaž mi složky schránky a tři nejnovější e-maily z INBOX (jen hlavičky).
```

Potom třeba:

```
Najdi e-maily od Zuzany Navarra ve vlákně o kavárně Jasmína, přečti celé vlákno a připrav koncept odpovědi.
```

ChatGPT koncept jen uloží do složky drafts. Odeslat ho musíš sám v Seznam Emailu.

## 6. Časté problémy

| Problém | Řešení |
| --- | --- |
| Tunel se neobjeví v ChatGPT | Zkontroluj, že je klíč Restricted s Tunnels Read + Use, že tunel patří do stejného workspace a počkej 25 až 30 s po vytvoření. |
| `/readyz` na portu 8768 nevrací 200 | Zkontroluj `SEZNAM_TUNNEL_ID` a `SEZNAM_TUNNEL_API_KEY`, podívej se do `logs\tunnel.err.log` a spusť `bin\start-stack.ps1` znovu. |
| `/healthz` na portu 8767 nevrací 200 | Spusť `node src\main.js --http`, chyba bude vidět v `logs\mcp.err.log`. |
| Nástroj vrátí chybu přihlášení | Heslo pro aplikace vypršelo nebo bylo zneplatněné. Vygeneruj nové na https://ucet.seznam.cz/protocol-password a přepiš soubor `seznam-mail.key`. |
| Chci autostart vypnout | `powershell -ExecutionPolicy Bypass -File bin\install-autostart.ps1 -Uninstall` |

## Soukromí

Tunel je jen odchozí HTTPS spojení na OpenAI, lokální server poslouchá pouze na `127.0.0.1`. Co ChatGPT z pošty uvidí, závisí na tom, jaké nástroje v chatu zavoláš; server sám posílá jen odpovědi na volání nástrojů.
