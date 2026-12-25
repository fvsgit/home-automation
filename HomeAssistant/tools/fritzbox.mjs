// FRITZ!Box helper for agents. Logs in with the password stored in the local DPAPI store (tools/secrets.ps1, name
// "fritzbox"), keeps the session id (SID) in memory only, never prints the password or SID.
//
//   node HomeAssistant/tools/fritzbox.mjs login                    check the login works, print box + user rights
//   node HomeAssistant/tools/fritzbox.mjs data key=value ...       POST /data.lua (the web UI's own API) with the form fields
//        e.g. data page=netDev xhr=1 xhrId=all useajax=1 lang=en   (list of known network devices as JSON)
//   node HomeAssistant/tools/fritzbox.mjs get /net/edit_device.lua?dev=landevice1234   GET a UI page (to read its form field names)
//   add --raw to print the full response, otherwise it is cut at 6000 chars.
//
// The web UI endpoints are undocumented by AVM and can change with FRITZ!OS updates; see HomeAssistant/FRITZBOX.md.
import { pbkdf2Sync } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.FRITZBOX_URL || "http://fritz.box";
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function storedPassword() {
  const ps = `. '${resolve(repo, "tools", "secrets.ps1")}'; [Console]::Out.Write((Get-LocalSecret -Name fritzbox))`;
  return execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8" });
}

const tag = (xml, name) => (xml.match(new RegExp(`<${name}>([^<]*)</${name}>`)) || [])[1] ?? "";

export async function login() {
  const ch = await (await fetch(`${BASE}/login_sid.lua?version=2`)).text();
  const challenge = tag(ch, "Challenge");
  const user = (ch.match(/<User[^>]*>([^<]+)<\/User>/) || [])[1] || "";
  const [v, i1, s1, i2, s2] = challenge.split("$");
  if (v !== "2") throw new Error("unexpected login challenge format: " + challenge.slice(0, 20));
  const pw = storedPassword();
  const h1 = pbkdf2Sync(Buffer.from(pw, "utf8"), Buffer.from(s1, "hex"), +i1, 32, "sha256");
  const h2 = pbkdf2Sync(h1, Buffer.from(s2, "hex"), +i2, 32, "sha256");
  const response = `${s2}$${h2.toString("hex")}`;
  const body = new URLSearchParams({ username: user, response });
  const res = await (await fetch(`${BASE}/login_sid.lua?version=2`, { method: "POST", body })).text();
  const sid = tag(res, "SID");
  if (!sid || /^0+$/.test(sid)) throw new Error(`login failed (block time ${tag(res, "BlockTime")} s)`);
  return { sid, user, rights: [...res.matchAll(/<Name>([^<]+)<\/Name>\s*<Access>(\d)<\/Access>/g)].map((m) => `${m[1]}=${m[2]}`) };
}

const redact = (text, sid) => text.split(sid).join("<SID>");

export async function data(sid, fields) {
  const body = new URLSearchParams({ sid, ...fields });
  return redact(await (await fetch(`${BASE}/data.lua`, { method: "POST", body })).text(), sid);
}

// GET a page of the web UI (e.g. /net/edit_device.lua?dev=landevice1234) with the session id appended.
export async function get(sid, path) {
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}sid=${sid}`;
  return redact(await (await fetch(url)).text(), sid);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  const [cmd, ...rest] = process.argv.slice(2);
  const raw = rest.includes("--raw");
  const s = await login();
  if (cmd === "login") {
    console.log(`OK: logged in as ${s.user}; rights: ${s.rights.join(", ")}`);
  } else if (cmd === "data") {
    const fields = Object.fromEntries(rest.filter((a) => a.includes("=")).map((a) => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]));
    const out = await data(s.sid, fields);
    console.log(raw || out.length <= 6000 ? out : out.slice(0, 6000) + `\n...[cut, ${out.length} chars]`);
  } else if (cmd === "get") {
    const out = await get(s.sid, rest.find((a) => a.startsWith("/")));
    console.log(raw || out.length <= 6000 ? out : out.slice(0, 6000) + `\n...[cut, ${out.length} chars]`);
  } else {
    console.log("usage: fritzbox.mjs login | data key=value ... [--raw] | get /path?query [--raw]");
    process.exitCode = 2;
  }
}
