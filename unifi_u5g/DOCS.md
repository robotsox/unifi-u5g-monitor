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

## Dynamische Modem-IP ab 0.4.0-5

Öffne **Settings → Connection → IP-Erkennung einrichten**. Die automatische Erkennung ist optional und unabhängig von der Wahl der SSH-Zugangsdaten. Speichere Änderungen an den SSH-Zugangsdaten vorher über **Save settings**. Bei einem separaten Network Server verwende die manuellen SSH-Gerätedaten. Das Feld **Host (manuell)** bleibt für den manuellen Betrieb gespeichert.

1. Prüfe bei bestehender Verbindung die vorgeschlagene Modem-MAC und den SSH-Fingerabdruck (SHA256) anhand des vertrauten U5G. Bei einem neuen Hostschlüssel nach einem Reset die Identität erneut prüfen. Bei fehlender Verbindung kannst du beide Werte selbst eintragen.
2. Wähle eine Quelle.
   - **Gateway** liest die IPv4-Nachbartabelle über den bereits eingerichteten SSH-Zugang. **MAC vom Gateway lesen** übernimmt bei laufender Verbindung die Ethernet-MAC zur derzeitigen Modem-IP. Diese kann von der Geräte-MAC abweichen. Die Tabelle muss das U5G enthalten. Bei mehreren Adressen wird ein einziger aktuell erreichbarer Eintrag bevorzugt.
   - **UniFi Network · API** verwendet die Geräte-MAC aus UniFi und einen lokalen HTTPS-Controller mit API-Key. Lege unter **UniFi Network → Integrations** einen Schlüssel mit möglichst geringen Leserechten für Standorte und Geräte an. Trage den Schlüssel ausschließlich hier in der App ein. Gib den lokalen Host und ggf. Port an, z. B. `https://unifi.lan`. Mit UniFi OS nutzt die App `/proxy/network/integration/v1`, sonst `/integration/v1`. Optional kannst du den Standort per Name oder ID auswählen. Die API muss das adoptierte U5G mit Status ONLINE und seiner IPv4-Adresse liefern. Bei einem selbst signierten Zertifikat den separat überprüften SHA256-Fingerabdruck des Serverzertifikats eintragen. Bei Zertifikatswechsel erneut prüfen und den Key neu eingeben.
3. **IP ermitteln** liest nur die Zuordnung. Prüfe das Ergebnis in der UniFi-Geräteliste beim U5G. Die WAN-Adresse des Routers kann abweichen.
4. **Prüfen und aktivieren** testet den SSH-Hostschlüssel, die Anmeldung und das Gerätemodell. Erst danach wird die Einstellung getrennt von **Save settings** gespeichert. Die Seitenleiste zeigt die erkannte IP nach der nächsten Abfrage. Die automatische Bandfixierung verwendet dieselbe Erkennung.

Bei jeder Verbindung prüft die App das Alter der Zuordnung (15–900 Sekunden, standardmäßig 60). Bei fehlgeschlagenem Tunnelaufbau fragt sie sofort erneut ab und versucht bei einer anderen IP einmal, die Verbindung aufzubauen. Bereits gestartete Modembefehle werden dabei nie wiederholt. Bei abgewiesener Anmeldung pausiert die automatische Statusabfrage. Bei fehlender Zuordnung oder falschem SSH-Schlüssel bleibt das Gerät offline. Es gibt keinen automatischen Wechsel auf den manuellen Host.

**Automatik deaktivieren** löscht die gespeicherte Zuordnung samt API-Key und verwendet wieder die bisherige manuelle Konfiguration. Prüfe deren Host vor dem Deaktivieren. Der API-Key liegt bei der API-Variante im privaten App-Datenbereich in `/data/u5g/discovery.json` und kann Bestandteil einer Sicherung sein. Die App liefert den gespeicherten Key nicht an den Browser zurück.

## Bänder am U5G Max auswählen

Öffne **UniFi U5G → Bänder**. Oben siehst du das aktuell genutzte Band. **Am Modem eingestellt** zeigt die erlaubten Bänder. **Neu einlesen** aktualisiert diese Werte und verwirft den Entwurf. Die Anzeige allein ändert keine Funkparameter.

**Eine Änderung kann die Datenverbindung unterbrechen.** Teste möglichst im lokalen Netzwerk oder mit einem unabhängigen zweiten Zugang. Für die automatische Rückkehr müssen die App laufen, die gleiche SIM aktiv sein und das Modem über SSH erreichbar bleiben.

1. Wähle **LTE + 5G** oder **Nur LTE**. Für 5G NSA braucht das Modem ein LTE-Ankerband. Mindestens ein LTE-Band muss ausgewählt bleiben.
2. Um beispielsweise 5G auf n78 zu beschränken, lasse die LTE-Auswahl unverändert. Wähle unter **5G · NSA** zuerst **Leeren** und dann **n78**. Klicke auf **NSA-Auswahl für SA übernehmen**, wenn du auch eigenständiges 5G auf n78 begrenzen willst. Bandwahl und Netzabdeckung bestimmen gemeinsam, ob 5G verfügbar ist. Ein Rückfall auf LTE bleibt möglich.
3. Lasse die automatische Prüfung für eine dauerhafte Fixierung aktiviert. Für eine einmalige Änderung entferne den Haken.
4. Wähle **3 Minuten testen** und bestätige den Hinweis. Die App speichert die vorherige Auswahl, setzt die Bänder und liest sie zur Kontrolle erneut aus. Prüfe während des Tests deine Verbindung.
5. Mit **Dauerhaft fixieren** oder **Einmalig übernehmen** bestätigst du das Ergebnis. **Test zurücknehmen** stellt die vorherige Auswahl wieder her. Ohne Bestätigung versucht die App das nach drei Minuten automatisch, bei einem Neustart nach Wiederherstellung der Verbindung.

Bei dauerhafter Fixierung prüft die App alle zwei Minuten, ob das Profil noch stimmt. Bei einer Abweichung setzt sie es erneut. Bei einem Rückfall auf WCDMA kann sie das Profil auch ohne Abweichung erneut setzen, frühestens zehn Minuten nach dem letzten Schreibvorgang. **Jetzt prüfen** kann ebenfalls die Bandwahl korrigieren. Scheitert eine automatische Korrektur beim Schreiben, prüfe die Anzeige und die Ereignisse, bevor du die Fixierung erneut aktivierst.

**Fixierung stoppen** beendet die laufende Überwachung und belässt die aktuelle Auswahl am Modem. **Ausgangszustand wiederherstellen** beendet die Fixierung und setzt die Einstellung vor dem ersten Test zurück. Nutze diese Funktion vor einem geplanten SIM- oder Modemwechsel. Die App bindet das Profil in `/data/u5g/bands.json` über einen Prüfwert an Modem und SIM. Sie überträgt es nicht auf andere Geräte oder SIM-Karten.

Die Bandsteuerung orientiert sich am Modemprotokoll von [ManuelDrescher/u5gmax-bandfixer](https://github.com/ManuelDrescher/u5gmax-bandfixer). Sie läuft in der Home-Assistant-App über die bestehende SSH-Verbindung. Auf dem Gateway ist kein zusätzliches Skript oder Cronjob nötig. Vermeide parallele Bandsteuerungen.

## Zugriff und Daten

Alle Home-Assistant-Administratoren mit Zugriff auf diese App können Einstellungen ändern. Das SSH-Passwort wird im Klartext in der privaten Datei `/data/u5g/settings.json` gespeichert. Verlauf und gegebenenfalls Nachrichten liegen in `/data/u5g/u5g-monitor.sqlite`. Backups der App können diese Daten enthalten. Bewahre sie verschlüsselt auf. Zugangsdaten gehören weder in GitHub noch in Supportanfragen.

**SMS-Funktionen** sind im Reiter **Konfiguration** der Home-Assistant-App ausgeschaltet. Aktivieren und App neu starten erlaubt automatischen Abruf, Speicherung, Versand und Automationen. SMS können Kosten verursachen. Abschalten löscht bereits gespeicherte Nachrichten nicht. MQTT und Benachrichtigungen sind für die Seitenleiste unnötig und standardmäßig aus.

Die App lädt das Gerätebild im Browser von Ubiquiti. Die manuelle Versionsprüfung in **Settings → About** bezieht sich auf das Originalprojekt. Installiere App-Updates über Home Assistant.

## Fehlerbehebung

- **App fehlt** — Repository im App-Store prüfen, nach Updates suchen, Seite neu laden. HACS verwaltet diesen App-Typ nicht.
- **Installation fehlgeschlagen** — Unter **Einstellungen → System → Protokolle** die Quelle **Supervisor** wählen. Prüfe freien Speicher, DNS und Zugriff auf Docker Hub, Debian, GitHub und npm.
- **403 oder leere Seite** — App über die Seitenleiste im aktuellen Administrator-Konto neu öffnen. Der direkte Port ist gesperrt. Aktualisiere bei Bedarf Home Assistant und Supervisor.
- **SSH-Fehler** — Gateway-SSH im lokalen Netz, Port, Benutzer und Zugangsdaten prüfen. Ein geänderter Fingerabdruck sollte unabhängig am Gerät überprüft werden. Bei einem separaten Controller kann der manuelle Modus für das Modem erforderlich sein.
