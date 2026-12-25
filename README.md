# Home Automation

Personal home-automation and electronics experiments, mainly ESP8266 (Adafruit Feather HUZZAH) boards reading DHT11 temperature/humidity sensors and publishing over WiFi/MQTT.

| Folder | What's in it |
|---|---|
| [`Cayenne/`](Cayenne/) | DHT11 → myDevices Cayenne dashboard (Arduino IDE) |
| [`DHT11/`](DHT11/) | Basic DHT11 wiring/serial test (Arduino IDE) |
| [`ESP8266/`](ESP8266/) | Board notes, WiFi test, deep sleep, DHT11 on PlatformIO |
| [`HomeAssistant/`](HomeAssistant/) | Notes on the running Home Assistant and its MCP (AI client) connection |
| [`Homie/`](Homie/) | Homie v3 MQTT nodes (DHT11 node, template node) + flashing guide in [`Homie/docs/`](Homie/docs/README.md) |

Each folder builds independently (Arduino IDE sketch or PlatformIO project). Never commit real WiFi/MQTT credentials — the sketches use placeholders.

**Backlog:** open work, deferred items and ideas are tracked as [GitHub issues](https://github.com/fvsgit/home-automation/issues); nothing is kept in to-do lists in the docs.

For the detailed inventory, hardware, conventions and known issues, see [AGENT.md](AGENT.md). That file is also the instruction set for AI agents and is kept up to date whenever a project is added or changed.
