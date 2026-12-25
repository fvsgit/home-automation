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
| OpenCode (on the PC) | **Working in every folder.** Config is **global**: `~/.config/opencode/opencode.json` (`opencode mcp add --global --url http://127.0.0.1:8123/api/mcp home-assistant`), URL `http://127.0.0.1:8123/api/mcp`. Needs the relay running, see below. Login: `opencode mcp auth home-assistant` (re-run if credentials expire). **Pitfall:** OpenCode also merges any `opencode.json` it finds in parent folders, so a stale `opencode.json` somewhere under the home folder that points at `http://homeassistant.local:8123/...` overrides the global entry and makes the login fail (https-only rule); `opencode debug config` lists every source. Such a file in the home folder (from the first attempt) was renamed to `opencode.json.replaced-2026-12-25`; the repo no longer has its own `opencode.json` (#24). | Verified 2026-12-25 (from the repo and from another folder) |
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
- Port 8123 must be free locally. If this PC ever runs its own HA on 8123, pass a different listen port (third argument) and update the global `opencode.json` and re-run the login.
- If OpenCode later accepts http for LAN hosts, the relay can be dropped and the URL switched back to `homeassistant.local`.

## Connectivity check (manual since 2026-12-25)

**The automatic `SessionStart` hook was removed on 2026-12-25** (owner's decision: agents edit HA through the signed-in browser, `hass.callApi / callWS`, which is more consistent than the MCP chain, and the check once reported a transient failure that cleared by itself). The script [`tools/check-mcp.mjs`](tools/check-mcp.mjs) is kept; run it by hand when you need to use OpenCode's MCP connection: `node HomeAssistant/tools/check-mcp.mjs`. To bring the hook back, add a `SessionStart` command `node "$CLAUDE_PROJECT_DIR/HomeAssistant/tools/check-mcp.mjs" --json` (matcher `startup|resume|clear`) to [`/.claude/settings.json`](../.claude/settings.json). The relay still starts at logon through the `HA-Local-Relay` scheduled task, so nothing else depends on the hook.

What it checks, in order (it takes about 1-2 s when healthy and always exits 0):

1. Home Assistant answers at `http://homeassistant.local:8123/` (HTTP 200).
2. The relay answers on `127.0.0.1:8123` (`/api/mcp` returns 401 or 200). **If the relay is down it starts the `HA-Local-Relay` scheduled task and re-checks** (the only thing it auto-fixes).
3. `opencode mcp list` shows `home-assistant connected`. If it says "needs authentication", the fix is `opencode mcp auth home-assistant` plus browser approval; the check does not do this itself because it needs Francois's login.

When it ran as a hook, a failure was reported at the start of the session and agents did not use HA write tools until it was fixed. That rule now only applies when you use the MCP path on purpose.

Notes:
- Claude Code asks to trust project hooks the first time a session opens in this folder; approve it for the check to run.
- This validates the **OpenCode** path. Claude Code itself is not connected to Home Assistant's MCP (it would need an https URL, see the client table).
- Tested 2026-12-24: healthy run, and relay-killed run (self-healed). The "needs authentication" and "Home Assistant down" failure messages were not exercised.

## Matter / Apple Home lights

State checked 2026-12-24 (read-only, via the MCP):
- Before the pairing below: Matter integration and Matter Server app (v9.4.0) installed and running with **0 nodes**; now 1 node (KAJPLATS bulb); Thread integration is loaded; **no OpenThread Border Router** on the HA side.
- All 19 `light.*` entities are MQTT (Zigbee2MQTT) or groups; none are Matter. 8 are `unavailable` (7 Z2M bulbs + the Dining group), unrelated to Matter.
- Lights added only in Apple Home live on Apple's fabric. HA must be added as a second controller (multi-admin): Apple Home > light > settings > **Turn On Pairing Mode** gives a short-lived code, then HA commissions with it (Companion app: Settings > Devices & services > Matter > Add device). Thread lights additionally need HA to join Apple's Thread network (Companion app > Thread > sync credentials).
- **Agents cannot commission through the MCP server** (no tool), and the Matter Server API (port 5580) is closed. [`tools/matter-commission.mjs`](tools/matter-commission.mjs) does it via HA's WebSocket `matter/commission` after a browser OAuth login. That login redirects to `127.0.0.1` on the machine running the script, so the user must approve **on the PC**, not on a phone. Write the fresh pairing code to `%TEMP%\ha-matter-code.txt` (never into the repo). **Verified 2026-12-24:** the first attempt failed to finish because the login was done from a phone; the second, on the PC, commissioned an IKEA KAJPLATS E27 bulb (Thread device, `light.kajplats_e27_ws_g95_clear_806lm`, Matter node 1) in about 10 s. Approve the login first, then generate the pairing code, since codes last only minutes.
- 2026-12-24 (later): three more of the same bulb were added in one session (the script now stays up after each success; send codes one at a time). Now 4 Matter nodes, all IKEA KAJPLATS E27 WS G95 (tunable white 2202-6535 K, fw 1.0.28, 1.1.0 available): `light.kajplats_e27_ws_g95_clear_806lm`, `..._2`, `..._3`, `..._4`. At the time of writing none had an area or friendly name; the numbering is by commissioning order (node 1-4), not by room.
- Seen after commissioning (cosmetic so far): Matter Server logged a `LegacyDataLoader` BigInt error and two certificate-revocation lookup timeouts; the bulb worked regardless. Firmware: all four bulbs were updated 1.0.28 -> 1.1.0 on 2026-12-24 via `update.install` on their `update.kajplats_..._firmware[_2.._4]` entities (about 2.5 min each, done one at a time, lights stayed available at the 30 s polling interval).

## Dashboard and light groups

How it is built (reviewed 2026-12-24):
- One UI-managed (**storage mode**) dashboard, `url_path` `dashboard-dashboard`, title "Dashboard", one view "Home" of type `sections` (sections = Ground Floor, First Floor, Second Floor, Basement). Header badges: Lights Out (`input_button.lights_out`, publishes MQTT `homeassistant/lights-out/action` = OFF), a temperature sensor, `light.wake_up`.
- Each room is a `custom:mushroom-light-card` bound to a light entity (Mushroom is a custom HACS card). Several rooms point at **UI group helpers** (`light.dining`, `light.tv_lights`, `light.kitchen_wall_lights`, `light.wake_up`), the rest at single MQTT/Zigbee2MQTT lights.
- The MCP has **no dashboard tools**. Dashboards are read/written with the WebSocket commands `lovelace/dashboards/list`, `lovelace/config` and `lovelace/config/save` (`url_path` = `dashboard-dashboard`), via [`tools/ha-ws-bridge.mjs`](tools/ha-ws-bridge.mjs): browser login on the PC, token in memory only, local endpoint `127.0.0.1:53690` guarded by a random key, auto-exit after 60 min idle. Stop it when done.
- Group helpers are edited with an **options flow**, which the MCP can do (`start_flow` with `flow_type: options`, then `configure_flow`); `get_config_entries` does not show members, but opening the options form and aborting does.
- Always back up before editing: `backups/dashboard-dashboard.2026-12-24-before-changes.json` and `backups/ROLLBACK-2026-12-24.md` (committed to the repo as a rollback record; they contain no secrets, only entity IDs, topics and layout).

Dining Room (changed 2026-12-24):
- `light.dining` is a group helper (entry `01JNPK39TVRWQNBWEV1NW7C8NJ`). It was `unavailable` because its members `light.dining1/3/4` no longer existed. Members are now the 4 Matter bulbs (`light.kajplats_e27_ws_g95_clear_806lm`, `_2`, `_3`, `_4`; hide_members off, all off = group is on if any is on). Keeping the entity ID kept the dashboard card, `automation.keep_lights_off` and voice exposure intact. Tested: dim, colour temp and restore applied to all 4 together.
- The "Dining Room" card now also has the colour-temperature slider, `use_light_color`, `collapsible_controls`, `fill_container` (matches the other room cards). Everything else on the dashboard is unchanged. Not visually checked in a browser; refresh the page.
- Naming (2026-12-24): the 4 devices are named **Dining 1-4** (`name_by_user`; order = commissioning order, not physical position) and are in the existing **Dining Room** area (Ground floor). Entity IDs were deliberately left as `light.kajplats_e27_ws_g95_clear_806lm[_2.._4]` so the group is not affected. The group entity `light.dining` itself has no area.
- **Lights Out test, 2026-12-24 22:06 local** (published the same MQTT message as the dashboard button): the 10 other lights that were on switched off within about a second; the **4 Matter bulbs and `light.dining` stayed on**, so Lights Out did not switch them off. 8 Zigbee lights were `unavailable` and could not be judged. Lights were restored afterwards. **Fixed the same evening, see "Lights Out rework" below.**
- **Lights Out rework (2026-12-24, done):** Node-RED is no longer involved. `script.lights_out` ("Lights Out") runs `light.turn_off` on `entity_id: all`, directly in HA, so Zigbee, Matter and groups are all handled. It is called by: the dashboard badge (tap action `perform-action` `script.lights_out`), `automation.remote_lights_out` (extra-remote off/arrow clicks), `automation.keep_lights_off` (dining switched on 21:59-06:00 turns everything off again) and the new `automation.lights_off_in_the_morning` (08:00 daily). The Node-RED tabs **"Lights Out" and "Timers" were only disabled** (not deleted) and deployed; "Francois - Light" (office remote) and "Flow 1" (empty) were not touched. Nothing publishes `homeassistant/lights-out/action` any more. Tested end to end by clicking the real dashboard badge at 22:22: every light that was on went off (including the 4 Dining bulbs), the 8 offline Zigbee lights stayed `unavailable`; the 7 leaf lights were switched back on afterwards, dining left off on purpose (switching it on at night re-triggers `keep_lights_off`). Rollback notes: `backups/ROLLBACK-2026-12-24.md`.
- **Lights Out also switches the TV off (2026-12-25):** after the light loop, `script.lights_out` has a second step: *if* `media_player.samsung_the_frame_75_gq75ls03bguxzg` is `on`, call `media_player.turn_off` on it (`continue_on_error: true`, so a TV problem can never stop the lights part). The `if` matters: the Samsung integration sends a power key, so calling turn_off on a TV that is already off/in standby could do the wrong thing. The dashboard's TV card (Mushroom media-player card, same entity) was the button the owner tested. Because the badge, the remote, `keep_lights_off` and the 08:00 automation all call the script, they now switch the TV off too. Previous script saved as `backups/script.lights_out.2026-12-25-before-tv.json` (rollback = write that JSON back to `config/script/config/lights_out`). Not run live after the change (it would switch off every light, and the TV was already off); the owner tests it from the dashboard badge.
- The sections below that describe the old MQTT/Node-RED handler are kept as history.
- **Dashboard badges now (2026-12-24):** only **Lights Out** (`script.lights_out`) and **Good Morning** (`script.good_morning`, amber, tap action `perform-action`). Removed: the temperature sensor badge and the `light.wake_up` badge. `script.good_morning` only turns on `light.tv_lights` **at 70%** (`brightness_pct: 70`) for now (to be extended). Tested: TV lights went from 100% to 178/255 (70%); state updates from the Zigbee lights can lag 10-40 s.
- **Dining default brightness = 50%:** set on the bulbs themselves (Matter LevelControl): `number.kajplats_e27_ws_g95_clear_806lm_on_level[_2.._4]` and `..._power_on_level[_2.._4]` = 127 of 254. A bulb switched on without a brightness (HA toggle, dashboard, Apple Home, wall switch / power restore with power-on behaviour `on`) should come on at about 50%. **Tested live 2026-12-24 22:30:** `light.turn_on` on `light.dining` with no brightness (what the dashboard toggle does) brought all four bulbs on at 127 (50%) within about 2 s. (To avoid `keep_lights_off` firing at night, that automation was paused for the test and re-enabled right after; verified `on`, last_triggered unchanged.) Not tested: Apple Home and wall-switch power restore (issue #16). Explicit brightness (e.g. slider at 100%) still overrides it. The number writes took a few seconds to show in HA.
- Lovelace resource `/browser_mod.js?automatically-added` (dead, 404) removed; only Mushroom remains.
- **How Lights Out worked BEFORE the rework (read-only review, 2026-12-24; the Node-RED flow itself was NOT read, so this is inferred from HA and Zigbee2MQTT logs):** three things publish `OFF` to MQTT `homeassistant/lights-out/action`: the dashboard badge, `automation.remote_lights_out` (extra-remote `off`/arrow clicks) and `automation.keep_lights_off`. No HA automation/script/scene subscribes. The subscriber is most likely a **Node-RED** flow (Node-RED, Zigbee2MQTT and EMQX are all running add-ons) that lists HA lights and sends an OFF **per light, by its HA display name, to Zigbee2MQTT**. That works for Zigbee bulbs whose HA name equals their Z2M name, and fails with `Entity '...' is unknown` for HA group helpers and Matter bulbs (it did so for "Dining 1-4" at 22:06:43). The same all-off burst also happens **every day at 08:00:00**, apparently from a Node-RED timer (no HA automation does it). `input_button.lights_out` is unused (last pressed 2024-10-05; the badge calls `mqtt.publish` directly). No scripts or scenes exist.
- Other automations seen: `automation.remote_wake_up` (toggle `light.wake_up`), `automation.kitchen` (kitchen remote toggles `light_psu_01/02`), `automation.post_box` (notifies two phones).
- `automation.keep_lights_off`: when `light.dining` goes off to on between 21:59 and 06:00 it publishes the MQTT lights-out OFF message. Caution when testing: turning the Dining group on at night triggers it. The MQTT lights-out handler (probably Node-RED, unverified) may not know about the Matter bulbs.

## Zigbee lights that show "unavailable" (reviewed 2026-12-24 night)

- Zigbee2MQTT 2.14.4 is healthy (add-on started, bridge online, coordinator = Sonoff Zigbee 3.0 USB Dongle Plus on ttyUSB0). Z2M has 16 devices: 9 online, 13 routers, 3 end devices; 6 had last-known LQI under 50. Z2M's `last_seen` is **disabled**, so there are no last-seen timestamps (could be enabled in Z2M settings).
- **Offline in Z2M (7):** `master-bedroom` (LQI 102), `francois` (117), `stean` (99), `kitchen-light` (33), `entrance` (42), `first-floor` (42) and the battery motion sensor `muti-sensor-01` (Develco MOSZB-140, 138, probably a flat battery; it is not a light). The owner confirmed the six bulbs are **switched off at the wall**, which fits: three of them had strong links when last seen. `entrance`, `first-floor` and `kitchen-light` had weak last-known links (33-42), so they may stay flaky even when powered; if so, add a mains-powered Zigbee router near the hallway/kitchen. Switching bulbs off at the wall also removes them as routers from the mesh. **Result 2026-12-25 (issue #14):** the owner switched all six on; all six are available in HA and answered a live state request from Zigbee2MQTT within seconds (LQI now: master-bedroom 108, stean 93, first-floor 75, entrance 66, francois 63, kitchen-light 48; dim to 50% and back to 100% worked on each). No repeater needed for now; watch `kitchen-light` (48) with #18 (last_seen).
- Each of the six has a card on the dashboard (Entrance, Master, Stean, Francois, Hallway) and now **Kitchen Light** (`light.kitchen_main`, added 2026-12-24; the existing "Kitchen" card is the wall-light group `light.kitchen_wall_lights`).
- Cleaned up: the stale leftovers `light.stairs_level_2` and `light.diningroom_2` (devices no longer in Z2M) were removed from HA (owner approved). ZHA's discovery of the Sonoff dongle was set to **ignored** (Z2M owns the dongle; never set up ZHA on it).
- `NWK_TABLE_FULL` errors appeared in Z2M during the daily 08:00 all-off burst (the old Node-RED handler sent about 15 commands at once). `script.lights_out` now switches off only the lights that are on, group helpers excluded, **300 ms apart**. Tested: dry run (log only) and one real run at 22:41 with 3 lights on (all off within 1 s, restored afterwards). A full run with many lights on has not been tested yet; check the Z2M log after the 08:00 run tomorrow for `NWK_TABLE_FULL` (issue #15). Dry-run test left a few harmless "would turn off ..." lines in the logbook.

## MQTT broker facts (corrected 2026-12-24)

- The MQTT config entry's **stored broker host is `192.168.178.23`** (port 1883, user `mqtt`). Its *title* used to say `192.168.2.66`, a stale label from an old network (the audit wrongly read it as the host); it was renamed "MQTT (EMQX add-on)". Zigbee2MQTT (`mqtt://192.168.178.23:1883`) and the Node-RED "EMQX" broker node use the same IP. All three break together if DHCP changes HA's address: issue #9. A full backup `PRE-MQTT-HOST-CHANGE 2026-12-24` (id `6b5e9fa6`) exists from that work.

## Remotes (reviewed 2026-12-24)

Two IKEA STYRBAR remotes (E2001/E2002/E2313, battery, both 100%): `kitchen-remote` (ieee 0x90395efffe1871da, LQI 60, area Kitchen) and `extra-remote` (0x90395efffe45ecbb, LQI 48). **Their Zigbee bindings contain only the system clusters (poll control, power config), no on/off or level bindings, so a remote does nothing by itself.** Every button press is published by Zigbee2MQTT to `zigbee2mqtt/<remote>` as an `action`, and only HA automations react to it:

| Button (Z2M `action`) | kitchen-remote | extra-remote |
|---|---|---|
| top `on` (click) | `automation.kitchen`: `light.toggle` on devices light-psu-01 and light-psu-02 (the kitchen wall lights) | `automation.remote_wake_up`: toggles `light.wake_up` (group: tv_lights, kitchen_wall_lights, basement_entrance) |
| bottom `off` (click) | same as `on` (toggle) | `automation.remote_lights_out`: runs `script.lights_out` |
| left arrow click (`arrow_left_click`) | toggle (same as `on`) | `script.lights_out` |
| right arrow click (`arrow_right_click`) | toggle (same as `on`) | `script.lights_out` |
| hold on/off (`brightness_move_up/down`, `brightness_stop`), hold/release arrows (`arrow_*_hold`, `arrow_*_release`) | not mapped | not mapped |

Proof of life: the kitchen remote toggled the PSU lights on 2026-12-24 at 23:02:21 and 23:05:56 (logbook). `automation.remote_wake_up` last ran 2026-03-11 and `automation.remote_lights_out` 2026-11-15 (rarely used). `Good Morning` is not on any remote. The firmware update for both remotes is queued last in #8 (battery devices only update while awake). Ideas and quirks (hold = dim, toggling two lights separately can desync): #26. A Node-RED flow for a third remote `francois-remote-control` that no longer exists in Z2M: #27.

**Cleaned up 2026-12-25 (#27, owner said delete):** the Node-RED tab "Francois - Light" (listened to a remote `francois-remote-control` that is not in Zigbee2MQTT; export in `HomeAssistant/backups/nodered-francois-light-tab.2026-12-25.json`) and the two empty Zigbee2MQTT groups `tv-lights` and `dining` were removed. The HA light groups `light.tv_lights` and `light.dining` are separate helpers and untouched. Node-RED now only has the two disabled rollback tabs "Lights Out" and "Timers" (#19) and an empty "Flow 1"; the shared "EMQX" broker node stays.

## Zigbee firmware update run (started 2026-12-24 23:01, issue #8)

Six Zigbee OTA updates run one after another from the **temporary** HA script `script.zz_firmware_updates` (tv_left, tv_right, light_psu_02, francois_office, kitchen_remote, extra_remote). Each takes about 30-40 minutes; results go to the logbook under the name `FWUPDATE`. **The script must be deleted when the run is over** (tracked in #8). Battery remotes only update while awake: press a button on them if they stall.

## Voice assistant / MCP exposure (reviewed 2026-12-25, issue #25)

HA's MCP server (and Assist) can only control entities exposed to the `conversation` assistant (Settings > Voice assistants > Expose). Only `conversation` is used; no Alexa/Google Assistant is connected. Intended set (28): all 21 lights (including the groups `light.dining`, `light.tv_lights`, `light.wake_up`, `light.kitchen_wall_lights`), the 4 media players (3 HomePods, Samsung The Frame), the read-only `sensor.muti_sensor_01_temperature`, and the scripts `script.lights_out` and `script.good_morning`.

Deliberately **not** exposed: `switch.zigbee2mqtt_bridge_permit_join` (would let an assistant open the Zigbee network for pairing; un-exposed 2026-12-25), buttons (identify/restart), automations, `script.zz_firmware_updates`. HA has no locks, covers, cameras, alarm panels or climate entities. New entity types that could be sensitive (locks, garage doors, alarms) should stay un-exposed unless the owner asks.

## Safety rules for agents

1. Keep admin-required on.
2. **Write access is authorized** (Francois, 2026-12-24): agents may change automations, entities, devices, areas and settings through MCP. Still tell Francois what you changed, and prefer reversible changes. Ask first only for hard-to-undo actions (removing entities/devices/integrations, changing core config, bulk edits), since one bad call affects the live house.
3. Never commit tokens, OAuth codes, or cloud URLs containing a personal Nabu Casa ID.
4. Prefer `homeassistant.local` over hard-coded IPs.

## Open items = GitHub issues

Open work for Home Assistant is **not** listed in this file any more. The backlog is the repo's GitHub issues (https://github.com/fvsgit/home-automation/issues; process in [AGENT.md](../AGENT.md#backlog--github-issues)). Quick pointers: post box sensor #2, firmware #8, phones #12, sensor battery #13, relay reboot test #17, Node-RED tab cleanup #19, browser_mod folder #23, backups vs Zigbee lights #28.

Decided (2026-12-24, not open): OpenCode connection done; read-only mode stays **off on purpose** (the owner wants agents to have write access); relay autostart done (scheduled task).
