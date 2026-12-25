// Validates the Home Assistant MCP chain. Run by the SessionStart hook in .claude/settings.json,
// and safe to run by hand:  node HomeAssistant/tools/check-mcp.mjs [--json]
//
// Chain: Home Assistant (homeassistant.local:8123) <- relay (127.0.0.1:8123) <- OpenCode MCP login.
// Self-heals one thing: if the relay is down it starts the 'HA-Local-Relay' scheduled task.
// Never fails the session: always exits 0. With --json it prints hook JSON (systemMessage for the
// user + additionalContext for the agent); otherwise plain text.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
const run = promisify(execFile);

const HA = "http://homeassistant.local:8123";
const RELAY = "http://127.0.0.1:8123";
const TASK = "HA-Local-Relay";
const asJson = process.argv.includes("--json");

const results = []; // {name, ok, detail}
const add = (name, ok, detail) => results.push({ name, ok, detail });

async function http(url, init = {}) {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(6000) });
    return r.status;
  } catch {
    return null;
  }
}
// Probe a PUBLIC endpoint: the MCP server's OAuth metadata (HTTP 200 only if the MCP Server integration is
// installed). Do NOT POST to /api/mcp without credentials: every 401 is logged by HA as a failed login and
// raises a "Login attempt failed" notification on every session start.
const mcpPost = (base) => http(`${base}/.well-known/oauth-protected-resource/api/mcp`);

// 1. Home Assistant itself
const haStatus = await http(`${HA}/`);
add("Home Assistant reachable", haStatus === 200, haStatus ? `HTTP ${haStatus} at ${HA}` : `no response from ${HA}`);

// 2. Relay (self-heal once)
let relayStatus = await mcpPost(RELAY);
let healed = false;
if (relayStatus === null && haStatus === 200) {
  try {
    await run("schtasks", ["/run", "/tn", TASK], { timeout: 10000 });
    for (let i = 0; i < 6 && relayStatus === null; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      relayStatus = await mcpPost(RELAY);
    }
    healed = relayStatus !== null;
  } catch {}
}
const relayOk = relayStatus === 200;
add(
  "Relay 127.0.0.1:8123",
  relayOk,
  relayStatus === null
    ? `not listening and could not start task '${TASK}' (run HomeAssistant/tools/install-relay-task.ps1)`
    : `MCP endpoint answered HTTP ${relayStatus}${healed ? ` (was down; started task '${TASK}')` : ""}`
);

// 3. OpenCode login state
if (relayOk) {
  try {
    // Always run from the repo root (derived from this file's location), not from env vars or the
    // hook's cwd (the OpenCode config is global now, but a stray project opencode.json in a parent folder can still override it).
    const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
    let line = "", raw = "";
    for (let attempt = 0; attempt < 2 && !line; attempt++) {
      const { stdout, stderr } = await run("opencode", ["mcp", "list"], { timeout: 25000, shell: true, cwd: repoRoot });
      raw = `${stdout}${stderr}`.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").trim();
      line = raw.split("\n").find((l) => l.includes("home-assistant")) ?? "";
    }
    if (/connected/.test(line) && !/not connected/.test(line)) add("OpenCode MCP login", true, "home-assistant connected");
    else if (/needs authentication/.test(line)) add("OpenCode MCP login", false, "needs authentication: run `opencode mcp auth home-assistant` (and approve in the browser)");
    else add("OpenCode MCP login", false, line.trim() || `home-assistant not listed by 'opencode mcp list' in ${repoRoot} (output: ${JSON.stringify(raw.slice(0, 200))})`);
  } catch (e) {
    add("OpenCode MCP login", false, `could not run 'opencode mcp list' (${String(e.message ?? e).split("\n")[0]})`);
  }
} else {
  add("OpenCode MCP login", false, "skipped, relay is not working");
}

const allOk = results.every((r) => r.ok);
const lines = results.map((r) => `${r.ok ? "OK  " : "FAIL"} ${r.name}: ${r.detail}`);
const headline = allOk ? "Home Assistant MCP: all checks passed" : "Home Assistant MCP: PROBLEM detected";
const text = [headline, ...lines].join("\n");

if (asJson) {
  const agentNote = allOk
    ? text
    : `${text}\nTell the user about the failed check(s) above at the start of the session and offer to fix them. Do not call Home Assistant write tools until the chain is healthy.`;
  console.log(JSON.stringify({
    systemMessage: text,
    hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: agentNote },
  }));
} else {
  console.log(text);
}
process.exit(0);
