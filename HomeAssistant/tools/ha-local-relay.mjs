// Local TCP relay: 127.0.0.1:8123 -> Home Assistant on the LAN.
//
// Why: OpenCode refuses OAuth token requests to non-https hosts unless the host is
// localhost / 127.0.0.1 / ::1. Home Assistant builds its OAuth endpoints from the
// address it is called on, so reaching it as http://127.0.0.1:8123 makes OpenCode accept it.
// The relay only listens on loopback; nothing is exposed to the network.
//
// Usage:  node HomeAssistant/tools/ha-local-relay.mjs [targetHost] [targetPort] [listenPort]
// Default target: homeassistant.local:8123, listening on 127.0.0.1:8123.
import net from "node:net";

const targetHost = process.argv[2] ?? "homeassistant.local";
const targetPort = Number(process.argv[3] ?? 8123);
const listenPort = Number(process.argv[4] ?? 8123);

const server = net.createServer((client) => {
  const upstream = net.connect(targetPort, targetHost);
  client.pipe(upstream);
  upstream.pipe(client);
  const close = () => { client.destroy(); upstream.destroy(); };
  client.on("error", close);
  upstream.on("error", close);
  client.on("close", close);
  upstream.on("close", close);
});

server.listen(listenPort, "127.0.0.1", () => {
  console.log(`relay: 127.0.0.1:${listenPort} -> ${targetHost}:${targetPort}`);
});
