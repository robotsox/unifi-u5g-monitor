# UniFi U5G Monitor einrichten

## Voraussetzungen

- Home Assistant OS mit aktuellem Supervisor, 64-Bit-ARM oder x86-64.
- Ein UniFi-Gateway mit eingerichtetem U5G, U5G Max oder U5G Max Outdoor. Home Assistant muss das Gateway im eigenen Netz über SSH erreichen können. Das Gateway muss das Modem erreichen.
- Einen lokalen SSH-Zugang zur Konsole. Das UniFi-Cloud-Passwort gehört nicht hierher. SSH nur im eigenen Netz nutzen und keine Ports ins Internet weiterleiten.

## Erster Start

1. Starte die App und aktiviere **In der Seitenleiste anzeigen**. Öffne **UniFi U5G** als Administrator. Bei älteren Versionen heißt der Menüpunkt für Apps **Add-ons**.
2. Nutze eine geschützte Verbindung zu Home Assistant. Gib die lokale IP des Gateways, den SSH-Benutzer und das SSH-Passwort ein. Falls vorhanden, trage den unabhängig überprüften SHA256-Fingerabdruck ein. Ohne diesen Wert prüft die App den SSH-Hostschlüssel nicht gegen einen gespeicherten Wert.
3. Wähle **Speichern und Dashboard öffnen**. Die App fragt das Gateway standardmäßig alle zehn Sekunden ab. Warte auf **Connected** und die Signalwerte. **Live** allein bestätigt nur die Verbindung zwischen Browser und App.
4. Bei **Offline** öffne **Settings → Connection**. Prüfe IP, Port und Benutzer des Gateways. Das U5G wird über das Gateway angesprochen. Bei **UniFi managed credentials** versucht der Monitor die Geräteverbindung über den lokalen UniFi-Controller zu ermitteln. Das hängt vom Gateway und seiner Firmware ab. Falls nötig, unter **U5G device** die Modem-IP und die eigenen **Manual SSH credentials** des Geräts eintragen. Änderungen erst über **Save settings** speichern, dann **Test connection** wählen.

## Zugriff und Daten

Alle Home-Assistant-Administratoren mit Zugriff auf diese App können Einstellungen ändern. Das SSH-Passwort wird im Klartext in der privaten Datei `/data/u5g/settings.json` gespeichert. Verlauf und gegebenenfalls Nachrichten liegen in `/data/u5g/u5g-monitor.sqlite`. Backups der App können diese Daten enthalten. Bewahre sie verschlüsselt auf. Zugangsdaten gehören weder in GitHub noch in Supportanfragen.

**SMS-Funktionen** sind im Reiter **Konfiguration** der Home-Assistant-App ausgeschaltet. Aktivieren und App neu starten erlaubt automatischen Abruf, Speicherung, Versand und Automationen. SMS können Kosten verursachen. Abschalten löscht bereits gespeicherte Nachrichten nicht. MQTT und Benachrichtigungen sind für die Seitenleiste unnötig und standardmäßig aus.

Die App lädt das Gerätebild im Browser von Ubiquiti. Die manuelle Versionsprüfung in **Settings → About** bezieht sich auf das Originalprojekt. Installiere App-Updates über Home Assistant.

## Fehlerbehebung

- **App fehlt** — Repository im App-Store prüfen, nach Updates suchen, Seite neu laden. HACS verwaltet diesen App-Typ nicht.
- **Installation fehlgeschlagen** — Unter **Einstellungen → System → Protokolle** die Quelle **Supervisor** wählen. Prüfe freien Speicher, DNS und Zugriff auf Docker Hub, Debian, GitHub und npm.
- **403 oder leere Seite** — App über die Seitenleiste im aktuellen Administrator-Konto neu öffnen. Der direkte Port ist gesperrt. Aktualisiere bei Bedarf Home Assistant und Supervisor.
- **SSH-Fehler** — Gateway-SSH im lokalen Netz, Port, Benutzer und Zugangsdaten prüfen. Ein geänderter Fingerabdruck sollte unabhängig am Gerät überprüft werden. Bei einem separaten Controller kann der manuelle Modus für das Modem erforderlich sein.
