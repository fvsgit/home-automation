# FRITZ!Box (router) - how agents configure it

The home router is a **FRITZ!Box 7530 AX** (FRITZ!OS 8.50 at the time of writing) at `http://fritz.box` (192.168.178.1). The owner asked that agents do all FRITZ!Box configuration (2026-12-25). Rules: read first, report every change, ask before anything hard to undo or that could cut the network (WLAN, internet, port forwarding, firewall, updates, password changes); write the rollback into `HomeAssistant/backups/ROLLBACK-*.md`.

## Credentials

- The FRITZ!Box password is stored **encrypted (Windows DPAPI) outside the repo**: `%LOCALAPPDATA%\home-automation\secrets\fritzbox.dpapi`, read with `tools/secrets.ps1` (`Get-LocalSecret -Name fritzbox`). Never print it or put it in chat, issues, commits or logs. If it was changed, ask the owner with the `request_secret` tool (delivery `file`) and run `Set-LocalSecret -Name fritzbox -FromFile <path>`.
- The box has one user (`fritz8731`, shown on the login page). The stored password is that user's; it has full rights (BoxAdmin).
- Wrong passwords trigger a login block of several seconds; do not retry in a loop.

## Tool: `HomeAssistant/tools/fritzbox.mjs`

Logs in with the stored password (modern challenge/response login, PBKDF2-SHA256), keeps the session id in memory only and redacts it from output. Needs Node 18+. In Git Bash set `MSYS_NO_PATHCONV=1`, otherwise `/paths` get rewritten.

```
node HomeAssistant/tools/fritzbox.mjs login
node HomeAssistant/tools/fritzbox.mjs data page=netDev xhr=1 xhrId=all useajax=1 lang=en --raw      # all known devices (JSON: data.active / data.passive)
node HomeAssistant/tools/fritzbox.mjs data page=edit_device dev=<UID> xhr=1 xhrId=all useajax=1 lang=en --raw   # one device's settings
```

`data.lua` is the web UI's own (undocumented) API, so field names can change with firmware updates. **Always read the record before and after a change and diff it** (that is how the Wake-on-LAN side effect below was caught). The browser UI (`http://fritz.box`, preview browser) also works; the owner can sign in there and the session persists.

## Procedure: fixed IP address (DHCP reservation) for a device

Used for Home Assistant on 2026-12-25 (issue #9).

1. Find the device: `page=netDev` and look in `data.active` / `data.passive` for the name, MAC or IP; note its `UID` (e.g. `landevice2863`).
2. Read its settings (`page=edit_device dev=<UID>`); the flag is `data.vars.dev.ipv4.dhcp.alwaysSameIp`.
3. Apply, using the device's **current** address so nothing moves:
   `data page=edit_device dev=<UID> back_to_page=netDev dev_name=<name> static_dhcp=on dev_ip0=192 dev_ip1=168 dev_ip2=178 dev_ip3=<last octet> apply= xhr=1 useajax=1 lang=en` -> response contains `"apply":"ok"`.
4. Read it again and diff: `alwaysSameIp` must be `true` and the IP unchanged. Check the service on that device still works.
5. Undo: in the browser UI, Home Network > Network > Network Connections > the device > edit (pencil) > untick "Always assign this network device the same IPv4 address" > Apply. (Via the API, sending the form without `static_dhcp` did **not** turn it off, so use the UI to undo.)

### Home Assistant (done)

| Item | Value |
|---|---|
| Device name in the box | `homeassistant`, UID `landevice2863` |
| MAC | `E0:4F:43:21:B4:0D` (wired, LAN 4) |
| Reserved address | `192.168.178.23` (since 2026-12-25) |

Known side effect: the same save set **Wake-on-LAN (`wakeOnLan.checked`) from false to true** for this device; the field name could not be found via the API to switch it off again. It does no harm for an always-on machine; to switch it off use the UI (device > edit > Wake on LAN). Home Assistant, MQTT, Zigbee2MQTT and the lights were checked afterwards and are unaffected.

## Not done / ideas

Nothing else on the FRITZ!Box has been changed by an agent. Possible later items (file an issue first): fixed addresses for other always-on devices (Hermes server 192.168.178.94, printers), a DNS name for Home Assistant.
