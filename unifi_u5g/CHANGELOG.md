## 0.4.0-5

- Automatische Modem-IP über die lokale UniFi Network API oder die Nachbartabelle des SSH-Gateways. Aktivierung unter **Settings → Connection → IP-Erkennung einrichten**.
- Die App sucht per MAC-Adresse, prüft den SSH-Fingerabdruck und fragt bei einem Verbindungsfehler sofort erneut ab. Standardintervall 60 Sekunden.
- Bestehende Installationen behalten ihre bisherigen Einstellungen. Die automatische Erkennung wird erst nach erfolgreicher Prüfung aktiviert.

## 0.4.0-4

- Bandwahl auch bei erweiterten oder leeren Modusangaben des U5G Max auslesen. Die App sichert den gemeldeten Modus unverändert für die Wiederherstellung.
- Weiterhin sind nur **LTE + 5G** und **Nur LTE** als neue Profile wählbar.

## 0.4.0-3

- Neuer Reiter **Bänder** für U5G Max mit getrennter Auswahl für LTE, 5G NSA und 5G SA.
- Dreiminütiger Test mit Rückkehr zur vorherigen Bandwahl, sofern die App das Modem erreicht.
- Einmalige Übernahme oder automatische Prüfung alle zwei Minuten mit erneuter Anwendung bei Abweichungen.
- Rückleseprüfung, Bindung an Modem und SIM sowie Wiederherstellung der ursprünglichen Bandwahl.
- Die Installation aktiviert keine Fixierung.
