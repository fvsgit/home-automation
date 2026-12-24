// Commission a Matter device into Home Assistant using a pairing code (e.g. from Apple Home > light settings > "Turn On Pairing Mode"). Run on the PC itself; the browser login redirects to 127.0.0.1 on THIS machine.
// Usage: write the code to the OS temp file (or pass its path as argv[2]), then: node HomeAssistant/tools/matter-commission.mjs
// Token stays in memory only. Prints an AUTH_URL to open in a browser on this PC. Pairing codes expire after a few minutes.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const codeFile = process.argv[2] ?? path.join(os.tmpdir(), "ha-matter-code.txt"); // pairing code goes here, never in the repo
const HA = "http://homeassistant.local:8123";
const PORT = 53682;
const clientId = `http://127.0.0.1:${PORT}/`;
const redirect = `http://127.0.0.1:${PORT}/callback`;
const state = Math.random().toString(36).slice(2);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const authUrl = `${HA}/auth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirect)}&state=${state}`;
log("AUTH_URL", authUrl);

const authCode = await new Promise((resolve, reject) => {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, clientId);
    if (u.pathname !== "/callback") { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": "text/html" }).end("<h3>Authorized. You can close this tab.</h3>");
    srv.close();
    if (u.searchParams.get("state") !== state) return reject(new Error("state mismatch"));
    resolve(u.searchParams.get("code"));
  }).listen(PORT, "127.0.0.1");
  setTimeout(() => reject(new Error("login timeout")), 15 * 60 * 1000);
});
log("authorized, exchanging token");
const tok = await (await fetch(`${HA}/auth/token`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "authorization_code", code: authCode, client_id: clientId }),
})).json();
if (!tok.access_token) { log("token exchange failed", JSON.stringify(tok)); process.exit(1); }

const ws = new WebSocket(`${HA.replace("http", "ws")}/api/websocket`);
let id = 0; const pending = new Map();
const send = (msg) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, ...msg })); });
await new Promise((resolve, reject) => {
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: tok.access_token }));
    else if (m.type === "auth_ok") resolve();
    else if (m.type === "auth_invalid") reject(new Error("auth invalid"));
    else if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  ws.onerror = () => reject(new Error("ws error"));
});
log("websocket authenticated");

// Stays up after each success so several devices can be added on one login. Ends after 20 min
// without a new code (or when stopped). Each used code file is deleted so no code lingers on disk.
let lastTried = "";
let deadline = Date.now() + 20 * 60 * 1000;
while (Date.now() < deadline) {
  const code = fs.existsSync(codeFile) ? fs.readFileSync(codeFile, "utf8").trim() : "";
  if (code && code !== lastTried) {
    lastTried = code;
    log("commissioning with a code of length", code.length, "... (can take up to ~60s)");
    const r = await Promise.race([
      send({ type: "matter/commission", code }),
      new Promise((res) => setTimeout(() => res({ timeout: true }), 120000)),
    ]);
    log("RESULT", JSON.stringify(r));
    try { fs.unlinkSync(codeFile); } catch {}
    lastTried = "";
    deadline = Date.now() + 20 * 60 * 1000;
    if (r.success) log("DONE: commissioned. Ready for the next code");
    else log("FAILED, waiting for a new code in " + codeFile + "");
  }
  await new Promise((r) => setTimeout(r, 1500));
}
ws.close();
process.exit(0);
