# AGENT.md — Home Automation Repo

Guide for AI agents (and humans) working in this repo. **This file must be kept up to date — see [Maintenance rules](#maintenance-rules-keep-this-file-current).**

_Last reviewed: 2026-12-24 (added HomeAssistant/, OpenCode MCP connection)_

## What this repo is

A personal collection of home-automation / electronics experiments, mostly **ESP8266 (Adafruit Feather HUZZAH)** firmware that reads sensors (DHT11 temperature/humidity) and publishes them over WiFi/MQTT to different platforms, plus notes on the owner's running **Home Assistant** instance. Each top-level folder is one *approach/platform*, not a single product. Much of it is learning material: tutorials, basic tests, and "hello world" nodes.

No root build system — each project builds on its own (Arduino IDE sketch or PlatformIO project).

## Hardware (common to all projects)

| Item | Detail |
|---|---|
| Board | Adafruit Feather HUZZAH ESP8266 (https://www.adafruit.com/product/2821). PlatformIO `board = huzzah` |
| Sensor | DHT11 (temp + humidity), data pin on **GPIO 14** in every sketch |
| Serial | 9600 baud in Arduino sketches (Cayenne, DHT11, ESP8266/sketches), 115200 in PlatformIO projects |

## Project inventory

| Folder | Platform / Tool | What it does | Status |
|---|---|---|---|
| [`Cayenne/`](Cayenne/) | Arduino IDE + myDevices Cayenne MQTT | `ESP8266-DHT11.ino` reads DHT11 (Adafruit Unified Sensor `DHT_Unified`) and sends temp (channel 1, `celsiusWrite`) and humidity (channel 2, `virtualWrite` rel_hum/%) to Cayenne. `README.md` is only a list of reference links. | Working sketch; credentials are placeholders (`xyz`/`xxx`) |
| [`DHT11/`](DHT11/) | Arduino IDE | `DHT11-Basic-Test.ino` — Adafruit's stock Unified Sensor example, prints temp/humidity to Serial. Use to verify wiring. | Done (test) |
| [`ESP8266/`](ESP8266/) | Arduino IDE + PlatformIO | Board notes + general ESP8266 sketches. See sub-items below. | Mixed |
| ↳ `ESP8266/sketches/BasicWifiTest.ino` | Arduino IDE | Connects to WiFi, does HTTP GET against `wifitest.adafruit.com`. Placeholder SSID/password. | Done (test) |
| ↳ `ESP8266/sketches/DeepSleep.ino` | Arduino IDE | Counts 5 s then `ESP.deepSleep(5e6)`. Needs GPIO16 wired to RST to wake. | Done (test) |
| ↳ `ESP8266/sketches/DHT11/` | PlatformIO (`espressif8266`/`huzzah`) | Same DHT11 reading using the `DHTesp` library (`lib_deps = DHT_ESP8266`), prints status + heat index. 115200 baud. | Done (test) |
| ↳ `ESP8266/Tutorials.md` | docs | Link to a deep-sleep tutorial (circuitcrush.com). | — |
| [`Homie/DHT11espHomieNode/`](Homie/DHT11espHomieNode/) | PlatformIO + Homie v3 (MQTT convention) | Real DHT11 via `DHTesp`; publishes `temperature/degrees` and `humidity/humidity` every 30 s. Firmware name `awesome-temperature` 1.0.0. | Working |
| [`Homie/LEDNode/`](Homie/LEDNode/) | PlatformIO + Homie v3 | **Misnamed**: despite the name there is no LED code. It publishes a *fake* temperature (hardcoded 22 °C) every 30 s using `Adafruit DHT Unified` (DHT object created but unused). Template/getting-started node. Builds with `-D PIO_FRAMEWORK_ARDUINO_LWIP2_LOW_MEMORY`. | Skeleton / template |
| [`HomeAssistant/`](HomeAssistant/) | Home Assistant (running instance) + MCP Server integration | Notes on the live HA at `http://homeassistant.local:8123/` (resolved to 192.168.178.23 on 2026-12-24) and how AI clients connect through its MCP endpoint `/api/mcp` (OAuth 2.0 + PKCE). MCP integration is installed; OpenCode is connected (project `opencode.json` -> `http://127.0.0.1:8123/api/mcp` through the loopback relay `HomeAssistant/tools/ha-local-relay.mjs`). Relay runs at logon via scheduled task `HA-Local-Relay` (`tools/install-relay-task.ps1`). Write access authorized. A `SessionStart` hook runs `tools/check-mcp.mjs` to validate the chain every session. 4 IKEA KAJPLATS Matter bulbs added and grouped as `light.dining`; dashboard reviewed and Dining Room card fixed. Docs plus small relay/installer/check/matter/bridge scripts. | In progress |
| [`Homie/docs/`](Homie/docs/) | docs | Step-by-step guide to flashing Homie on ESP8266 (upload `ui_bundle.gz` to SPIFFS → upload firmware → configure via AP `Homie-xxxxxxxxxxxx` at http://192.168.123.1). Screenshots in `images/`. | Done |

## Per-platform notes

### Cayenne (Arduino IDE)
- Libraries: Adafruit Unified Sensor, DHT sensor library (incl. `DHT_U.h`), CayenneMQTT (`CayenneMQTTESP8266.h`).
- Fill in `ssid`, `wifiPassword`, and Cayenne `username`/`password`/`clientID` (from the Cayenne dashboard) before flashing.
- Data is sent from `CAYENNE_OUT_DEFAULT()`; `CAYENNE_IN_DEFAULT()` only logs actuator commands.
- Note: `delayMS` is computed in `setup()` but never used in this sketch (Cayenne controls the send interval).

### Homie (PlatformIO)
- Homie projects **require** `data/homie/ui_bundle.gz` (committed in each project) uploaded to SPIFFS **before** the firmware: `platformio run --target uploadfs`, then upload firmware. See [`Homie/docs/README.md`](Homie/docs/README.md).
- Device configuration (WiFi, MQTT broker) is done through the Homie config AP, **not** in code — no secrets live in these sketches.
- Standard PlatformIO scaffolding (`include/`, `lib/`, `test/`, `.travis.yml`, `.vscode/`) is auto-generated; ignore it unless the project actually uses it.
- Two copies of near-identical `platformio.ini` exist; `DHT11espHomieNode` uses `DHT_ESP8266` (DHTesp), `LEDNode` uses Adafruit DHT libs.

### Home Assistant (live system — handle with care)
- This is the owner's **running** home system, not a sandbox. Read [`HomeAssistant/README.md`](HomeAssistant/README.md) before touching it.
- Francois **authorized write access** via MCP on 2026-12-24 (read-only mode is intentionally off). Agents may change automations, entities and settings, but must report every change and ask first before hard-to-undo actions (removing entities/devices/integrations, core config changes, bulk edits).
- Use `homeassistant.local`, not hard-coded IPs. Never store tokens or personal cloud URLs in the repo.
- Keep verified facts and unverified items separate in that README; mark anything not checked as unverified.
- The Hermes server (192.168.178.94) is a separate machine and is not part of this repo.
- HA's MCP server has **read-only mode off on purpose**, so write tools (`call_action`, `remove_entity`, `update_core_config`, ...) are live. Look before you change: read current state first.
- **Session-start check:** a `SessionStart` hook (`.claude/settings.json` -> `HomeAssistant/tools/check-mcp.mjs`) validates HA, the relay and the OpenCode MCP login at the start of every session and starts the relay task if it is down. If its output reports a FAIL, tell Francois first thing and do not use HA write tools until it is fixed. Keep the script and hook in sync if the connection setup changes.
- **Dashboards / group helpers:** how the dashboard is built and how to edit it (WebSocket via `HomeAssistant/tools/ha-ws-bridge.mjs`; groups via MCP options flows) is in the HA README ("Dashboard and light groups"). Back up the dashboard JSON to `HomeAssistant/backups/` before editing, and stop the bridge when done.
- **Lights Out** is `script.lights_out` (turns off every light natively in HA); the dashboard badge, the remote, `keep_lights_off` and the 08:00 automation all call it. Do not reintroduce the MQTT topic `homeassistant/lights-out/action` / Node-RED handler (its "Lights Out" and "Timers" tabs are disabled, kept for rollback). When testing, never switch `light.dining` on between 21:59 and 06:00 unless you want everything turned off.
- **Editing HA via the browser:** the preview browser (user signs in) works well: from the page, `document.querySelector('home-assistant').hass.callApi / callWS` act as the signed-in user (automations, scripts, dashboards), and the Node-RED editor is reachable at `window.RED` inside the ingress iframe.
- **Matter pairing codes** (from Apple Home etc.) are secrets: never write them into the repo or commit them; they expire in minutes. Commissioning notes and the helper script are in the HA README ("Matter / Apple Home lights").
- OpenCode reaches HA through a loopback relay because OpenCode rejects non-https OAuth hosts other than localhost. The relay runs as the per-user scheduled task `HA-Local-Relay` (started at logon). Details in the HA README.

### Build / flash cheat-sheet
```
# PlatformIO project (from the project folder)
pio run                      # build
pio run -t upload            # flash firmware
pio run -t uploadfs          # upload data/ to SPIFFS (Homie UI) — do this first for Homie
pio device monitor -b 115200 # serial monitor

# Arduino sketches: open the .ino in Arduino IDE, board "Adafruit Feather HUZZAH ESP8266"
```

## Conventions

- **One folder per platform/approach** at the root; sub-projects inside. Put reusable docs in a `docs/` folder of that platform.
- **PlatformIO** for anything beyond a single-file test; **Arduino `.ino`** for quick tests/tutorial sketches.
- **Never commit real secrets** (WiFi passwords, Cayenne credentials, MQTT creds, API keys). Keep placeholders (`xyz`, `xxx`, `SSID`, `PASSWORD`). If a project needs real values, load from an untracked header (e.g. `secrets.h`, add it to `.gitignore`) rather than editing placeholders in place.
- Default DHT data pin is GPIO 14 unless the wiring for a project differs — document any deviation in that project's README.
- Commit messages in history are terse (`init`, `Update README.md`); no enforced format.

## Known quirks / TODOs

- Claude Code itself is not connected to HA's MCP (needs https, e.g. Nabu Casa); only OpenCode is. The session-start check validates the OpenCode path.

- `Homie/LEDNode` is not an LED node — either implement an LED (Homie `OnOff` property on a GPIO) or rename it to reflect that it's a template.
- `ESP8266/Readme.md` says "ESP8622" — typo for ESP8266.
- `Homie/docs/README.md` titles itself "LEDNode" and has typos (`platformio ru n`, "Onc"); it's a generic Homie flashing guide.
- Repo has no root `.gitignore`; PlatformIO `.pio/` is ignored per-project only.
- Git history: root `README.md` was removed in an early commit; a root `README.md` (overview) now exists again.

## Maintenance rules (keep this file current)

**Any agent that adds, renames, moves, or removes a project, sketch, or doc in this repo MUST update this file in the same change.** Specifically:

1. **New project/sketch** → add a row to [Project inventory](#project-inventory) (folder link, platform/tool, one-line description, status) and, if it introduces a new platform or library set, add a short note under *Per-platform notes*.
2. **Changed hardware** (new board, sensor, pin, relay, etc.) → update the [Hardware](#hardware-common-to-all-projects) table.
3. **Resolved or discovered quirks** → edit [Known quirks / TODOs](#known-quirks--todos) (delete fixed items, add new ones).
4. **New convention or lesson learned** (e.g. a flashing pitfall, a library version that breaks) → add it to *Conventions* or the relevant platform notes.
5. Bump the `_Last reviewed:_` date at the top.
6. Keep [`README.md`](README.md)'s project list in sync with the inventory above.
7. Every new top-level project folder should get its own `README.md` (what it is, wiring, libraries, how to flash); the inventory row should link to it.

Before finishing any task in this repo, quickly check: *"Did the set of projects or hardware change? If yes, did I update AGENT.md?"*

`CLAUDE.md` simply imports this file so Claude Code picks these instructions up automatically; do not duplicate content there.
