// Authenticated bridge to Home Assistant's WebSocket API, for things the MCP server cannot do
// (dashboards/lovelace, entity registry edits, matter/*, ...).
//
// Flow: browser OAuth login (approve ON THIS PC; redirect goes to 127.0.0.1) -> token kept in MEMORY only
// -> local HTTP endpoint 127.0.0.1:53690 that forwards one HA WebSocket command per POST.
//   POST http://127.0.0.1:53690/   header  x-bridge-key: <key printed at startup>
//   body   {"type":"lovelace/config","url_path":"dashboard-dashboard"}   -> {"success":true,"result":...}
// Loopback only, requires the random key, exits after 60 min idle. Stop it when done.
// Usage: node HomeAssistant/tools/ha-ws-bridge.mjs
import http from "node:http";
import crypto from "node:crypto";

const HA = "http://homeassistant.local:8123";
const CB_PORT = 53682, BRIDGE_PORT = 53690;
const clientId = `http://127.0.0.1:${CB_PORT}/`;
const redirect = `http://127.0.0.1:${CB_PORT}/callback`;
const state = crypto.randomBytes(6).toString("hex");
const key = crypto.randomBytes(12).toString("hex");
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

log("AUTH_URL", `${HA}/auth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirect)}&state=${state}`);

const authCode = await new Promise((resolve, reject) => {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, clientId);
    if (u.pathname !== "/callback") { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": "text/html" }).end("<h3>Authorized. You can close this tab.</h3>");
    srv.close();
    if (u.searchParams.get("state") !== state) return reject(new Error("state mismatch"));
    resolve(u.searchParams.get("code"));
  }).listen(CB_PORT, "127.0.0.1");
  setTimeout(() => reject(new Error("login timeout")), 15 * 60 * 1000);
});

async function tokenRequest(params) {
  const r = await (await fetch(`${HA}/auth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, ...params }) })).json();
  if (!r.access_token) throw new Error("token request failed: " + JSON.stringify(r));
  return r;
}
let tok = await tokenRequest({ grant_type: "authorization_code", code: authCode });
log("authorized");

let ws = null, wsReady = null, id = 0;
const pending = new Map();
function connect() {
  if (wsReady) return wsReady;
  wsReady = new Promise(async (resolve, reject) => {
    try {
      if (tok.refresh_token && ws) tok = { ...tok, ...(await tokenRequest({ grant_type: "refresh_token", refresh_token: tok.refresh_token })) };
    } catch (e) { wsReady = null; return reject(e); }
    const s = new WebSocket(`${HA.replace("http", "ws")}/api/websocket`);
    s.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "auth_required") s.send(JSON.stringify({ type: "auth", access_token: tok.access_token }));
      else if (m.type === "auth_ok") { ws = s; resolve(s); }
      else if (m.type === "auth_invalid") { wsReady = null; reject(new Error("auth invalid")); }
      else if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    s.onclose = () => { ws = null; wsReady = null; for (const [, f] of pending) f({ success: false, error: { message: "socket closed" } }); pending.clear(); };
    s.onerror = () => {};
  });
  return wsReady;
}
await connect();
log("websocket authenticated");

let lastUse = Date.now();
http.createServer(async (req, res) => {
  const reply = (code, obj) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(obj));
  if (req.method !== "POST" || req.headers["x-bridge-key"] !== key) return reply(403, { error: "forbidden" });
  let body = ""; for await (const c of req) body += c;
  try {
    const msg = JSON.parse(body);
    const s = await connect();
    lastUse = Date.now();
    const out = await new Promise((resolve) => {
      const i = ++id; pending.set(i, resolve); s.send(JSON.stringify({ ...msg, id: i }));
      setTimeout(() => { if (pending.delete(i)) resolve({ success: false, error: { message: "timeout" } }); }, 120000);
    });
    reply(200, out);
  } catch (e) { reply(500, { error: String(e.message ?? e) }); }
}).listen(BRIDGE_PORT, "127.0.0.1", () => log("BRIDGE_READY", `127.0.0.1:${BRIDGE_PORT}`, "KEY", key));

setInterval(() => { if (Date.now() - lastUse > 60 * 60 * 1000) { log("idle 60 min, exiting"); process.exit(0); } }, 60000);
