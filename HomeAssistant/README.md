# Home Assistant

The running Home Assistant (HA) instance for the home, and how AI clients connect to it via the MCP Server integration.

Owner: Francois (Frankfurt, Germany). Prefers short, direct answers and wants a check before any advice or change touching home infrastructure.

_Last verified: 2026-12-24 (from Francois's Windows PC on the home LAN)_

## Verified facts

| Fact | How verified |
|---|---|
| Web UI works at http://homeassistant.local:8123/ (HTTP 200) | Francois, and `curl` from the PC on 2026-12-24 |
| `homeassistant.local` resolves to **192.168.178.23** | DNS lookup from the PC, 2026-12-24 |
| The PC is on 192.168.178.x, so it is on the **same subnet** as HA | `Get-NetIPAddress` on the PC, 2026-12-24 |
| **MCP Server integration is installed and enabled** | `POST http://homeassistant.local:8123/api/mcp` returns `401` with an OAuth `WWW-Authenticate` header; a nonexistent `/api/...` path returns `404` |
| OAuth metadata is served at `/.well-known/oauth-protected-resource/api/mcp` (resource `http://homeassistant.local:8123/api/mcp`, authorization server `http://homeassistant.local:8123`) | `curl` from the PC |
| HA is not reachable from Claude's cloud workspace; only LAN devices can reach it | Handoff from Francois |
| **OpenCode connects to the MCP server** (OAuth login completed, `opencode mcp list` shows connected) via the loopback relay below | Done 2026-12-24 |
| An OpenCode read-only call (`GetLiveContext`) returned 25 entities; the server exposes 65 tools | OpenCode test run 2026-12-24 |
| **Read-only mode is OFF**: write tools are exposed (`call_action`, `HassTurnOn/Off`, `remove_entity`, `update_core_config`, `update_*_settings`, `create/delete_area`, ...) | Tool list from the same test |
| OpenCode (v2.4.2) refuses OAuth token requests over plain `http://` unless the host is `localhost`/`127.0.0.1`/`::1` (error: "Refusing to send credentials to non-https token endpoint") | Reproduced 2026-12-24 |

## Not yet verified / contradictions

- **Subnet conflict:** the original handoff said HA is on 192.168.2.x. A lookup from the PC shows 192.168.178.23. Treat 192.168.178.23 as current, but prefer `homeassistant.local` since the IP may change (DHCP). Reserve a DHCP lease if a fixed IP is needed.
- **192.168.2.66:8123** did not load earlier. Do not use it.
- Home Assistant lights seen as `unavailable` in the live context (not investigated).
- Whether Claude Code accepts a plain `http://` MCP URL: the handoff says HTTPS is required; not tested.
- Hermes server (192.168.178.94) is a separate machine. Its SSH details are in the `home-infrastructure` memory file, which is not in this repo's memory.

## MCP setup

Official guide: https://www.home-assistant.io/integrations/mcp_server/#configuration

- Integration: Settings > Devices & services > Model Context Protocol (done).
- MCP URL (local): `http://homeassistant.local:8123/api/mcp`
- Auth: OAuth 2.0 with PKCE; Francois signs in through the browser. No long-lived token or client secret. **Do not put tokens in this repo.**
- Options (Settings > System > AI > Configure on the Main URL):
  - Read-only: default off. **Off on purpose**: Francois explicitly wants agents to have write access (decided 2026-12-24).
  - Require administrator account: keep **on** (default).
  - Expose all AI tools: default on; turn off to pick individual tool sets.
- Control only reaches entities exposed to voice assistants: https://my.home-assistant.io/redirect/voice_assistants

### Client commands

| Client | Command | Status |
|---|---|---|
| OpenCode (on the PC) | **Working.** Config is `opencode.json` in this repo (project scope), URL `http://127.0.0.1:8123/api/mcp`. Needs the relay running, see below. Login: `opencode mcp auth home-assistant` (re-run if credentials expire). | Verified 2026-12-24 |
| Codex (not installed on the PC) | `codex mcp add homeassistant --url http://homeassistant.local:8123/api/mcp` | Proposed, not run |
| Claude Code | `claude mcp add --transport http home-assistant <url>`, then `claude mcp login home-assistant` | Handoff says HTTPS required; untested with the local http URL |
| Claude web / Desktop (custom connector) | Needs an `https://` URL reachable from Anthropic's cloud, e.g. Home Assistant Link (Nabu Casa) `https://<id>.ui.nabu.casa/api/mcp` (format unconfirmed; copy from Settings > System > AI). `http://homeassistant.local...` was rejected. | Blocked until remote access is set up |

Cloud clients expose HA to the internet. Only enable remote access deliberately.

### Loopback relay (needed for OpenCode)

OpenCode will not send OAuth credentials to a non-https host unless it is localhost. Home Assistant builds its OAuth endpoints from the address it is called on, so reaching it as `127.0.0.1` fixes this. [`tools/ha-local-relay.mjs`](tools/ha-local-relay.mjs) is a tiny Node TCP relay `127.0.0.1:8123` -> `homeassistant.local:8123`. It listens on loopback only (nothing exposed to the network) and has no dependencies.

```
node HomeAssistant/tools/ha-local-relay.mjs        # manual run, only if the scheduled task is not installed
```

- **Autostart is installed** (2026-12-24): per-user scheduled task `HA-Local-Relay` starts it hidden at every logon and restarts it every minute if it dies (set up by [`tools/install-relay-task.ps1`](tools/install-relay-task.ps1), no admin needed). Check: `Get-ScheduledTask HA-Local-Relay`. Remove: `Unregister-ScheduledTask -TaskName HA-Local-Relay -Confirm:$false`.
- It runs when Francois is logged in, not before login. It is a user task, not a Windows service.
- If it ever fails, check that nothing else holds `127.0.0.1:8123`: `Get-NetTCPConnection -LocalPort 8123 -State Listen`.
- Port 8123 must be free locally. If this PC ever runs its own HA on 8123, pass a different listen port (third argument) and update `opencode.json` and re-run the login.
- If OpenCode later accepts http for LAN hosts, the relay can be dropped and the URL switched back to `homeassistant.local`.

## Automatic connectivity check (every session)

A `SessionStart` hook in [`/.claude/settings.json`](../.claude/settings.json) (matcher `startup|resume|clear`) runs [`tools/check-mcp.mjs`](tools/check-mcp.mjs) whenever a session starts in this project. It takes about 1-2 s when healthy and never blocks the session (always exits 0). It checks, in order:

1. Home Assistant answers at `http://homeassistant.local:8123/` (HTTP 200).
2. The relay answers on `127.0.0.1:8123` (`/api/mcp` returns 401 or 200). **If the relay is down it starts the `HA-Local-Relay` scheduled task and re-checks** (the only thing it auto-fixes).
3. `opencode mcp list` shows `home-assistant connected`. If it says "needs authentication", the fix is `opencode mcp auth home-assistant` plus browser approval; the check does not do this itself because it needs Francois's login.

The result is shown to the user as a session message and handed to the agent as context. On failure the agent is told to report it at the start of the session, offer a fix, and not use Home Assistant write tools until the chain is healthy. Run it by hand any time: `node HomeAssistant/tools/check-mcp.mjs`.

Notes:
- Claude Code asks to trust project hooks the first time a session opens in this folder; approve it for the check to run.
- This validates the **OpenCode** path. Claude Code itself is not connected to Home Assistant's MCP (it would need an https URL, see the client table).
- Tested 2026-12-24: healthy run, and relay-killed run (self-healed). The "needs authentication" and "Home Assistant down" failure messages were not exercised.

## Safety rules for agents

1. Keep admin-required on.
2. **Write access is authorized** (Francois, 2026-12-24): agents may change automations, entities, devices, areas and settings through MCP. Still tell Francois what you changed, and prefer reversible changes. Ask first only for hard-to-undo actions (removing entities/devices/integrations, changing core config, bulk edits), since one bad call affects the live house.
3. Never commit tokens, OAuth codes, or cloud URLs containing a personal Nabu Casa ID.
4. Prefer `homeassistant.local` over hard-coded IPs.

## Open items

1. ~~Pick a client and complete the OAuth login~~ Done for OpenCode (2026-12-24). Codex not set up.
2. ~~Read-only mode~~ Decided: **stays off on purpose**; Francois wants agents to have write access (2026-12-24).
2b. ~~Autostart the relay~~ Done (scheduled task). Still open: move the OpenCode config to global scope (`--global`) so it works outside this repo.
3. Decide whether to set up Home Assistant Link (Nabu Casa) for Claude web / Desktop / Code.
4. Settle the IP question: confirm 192.168.178.23 is the HA host and consider a DHCP reservation.
5. Review which entities are exposed to voice assistants, since that is the limit of what MCP can control.
6. Connect the existing ESP8266/Homie/MQTT work in this repo to HA (see [AGENT.md](../AGENT.md)): HA's MQTT integration can auto-discover Homie devices. Not started; needs an MQTT broker (unverified whether one exists).
