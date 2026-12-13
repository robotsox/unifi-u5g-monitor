# UniFi U5G Monitor für Home Assistant OS

Das Dashboard des [UniFi U5G Monitor von Kajkac](https://github.com/Kajkac/unifi-u5g-monitor) in der Seitenleiste von Home Assistant. Unterstützt U5G, U5G Max und U5G Max Outdoor. Die App läuft lokal auf Home Assistant OS mit amd64 oder aarch64. MQTT ist optional.

[**Repository in Home Assistant hinzufügen**](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Frobotsox%2Funifi-u5g-monitor)

1. Öffne den Link als Administrator und bestätige das Repository. Alternativ unter **Einstellungen → Apps → App installieren → ⋮ → Repositories** die URL `https://github.com/robotsox/unifi-u5g-monitor` hinzufügen. Ältere Versionen nennen Apps „Add-ons“.
2. **UniFi U5G Monitor** installieren. Der erste Build braucht einige Minuten, Internetzugang und freien Speicher für das Container-Image.
3. **Starten** und **In der Seitenleiste anzeigen** aktivieren. Dann **UniFi U5G** öffnen.
4. Den lokalen SSH-Zugang des UniFi-Gateways eintragen. Das Gateway muss das U5G verwalten und per SSH von Home Assistant aus erreichbar sein. Zugangsdaten ausschließlich in der App eingeben.

[Einrichtung und Fehlerbehebung](unifi_u5g/DOCS.md) · [HACS unterstützt keine Apps](https://www.hacs.xyz/docs/faq/addons/)

## Betrieb

Home Assistant Ingress übernimmt die Anmeldung. Der Zugriff ist für Administratoren vorgesehen. Es wird kein zusätzlicher Port veröffentlicht. SMS-Funktionen und MQTT sind zunächst aus. Die App speichert das Gateway-Passwort und die Messwerte in den privaten App-Daten. Schütze deine Backups.

## Quellcode und Updates

Die App in `unifi_u5g/` baut eine per SHA-256 geprüfte Kopie von [Version 0.4.0](https://github.com/Kajkac/unifi-u5g-monitor/tree/2585d404ea9bdf248d13ee6dadee3ac27a7d9e69) und wendet `ingress.patch` an. Die Originaldateien im Stammverzeichnis bleiben für den eigenständigen Betrieb erhalten. [Originalanleitung](README-upstream.md) · [MIT-Lizenz](LICENSE).

Für Updates dieses Forks müssen Revision und Prüfsumme im App-Dockerfile geprüft, der Patch angepasst und die App-Version in `config.yaml` erhöht werden. Ein Abgleich mit dem Original allein aktualisiert die App nicht. Der Build prüft Einrichtung, Zugriffsschutz, statische Inhalte, CSV, WebSocket und Persistenz mit Testdaten. Die echte Verbindung zum Modem ist separat zu prüfen.
