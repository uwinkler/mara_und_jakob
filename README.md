# Lernspiele

Kleine statische Lernseiten zum Üben für die Schule – ohne Anmeldung, ohne Server.
Online: https://uwinkler.github.io/mara_und_jakob/

## Aufbau

```
index.html            Startseite mit allen Spielen
assets/style.css      gemeinsames Aussehen (hell/dunkel)
assets/fortschritt.js Spielerwahl + Spielstand (localStorage, später Server)
maschinen/            Maschinen-Detektiv (Technik & Computer, Klasse 6)
```

## Neues Spiel anlegen

1. Ordner anlegen, z. B. `brueche/index.html`, darin `../assets/style.css` und `../assets/fortschritt.js` einbinden.
2. Spielstand mit `Fortschritt.laden("brueche")` / `Fortschritt.speichern("brueche", stand)` sichern.
3. Kachel auf `index.html` ergänzen.

## Maschinen-Daten

`maschinen/daten.js` wird aus `../maschine/daten.json` erzeugt (dort: `make web`).
Dieselben Daten nutzen das Typst-Arbeitsblatt und die Lernkarten.

## Fortschritt auf dem Server

Mara und Jakob melden sich einmal pro Gerät mit ihrem Geheimwort an. Danach wird der Spielstand
zusätzlich auf julie gespeichert (PocketBase, `/root/lernspiele`, https://lernen.juliejulie.duckdns.org)
und auf allen Geräten abgeglichen – der neuere Stand gewinnt. Als Gast oder ohne Netz bleibt alles im Browser.

- Nach außen offen sind nur Login (`kinder`) und die eigenen Spielstände (`spielstaende`); CORS nur für uwinkler.github.io.
- Admin-Oberfläche: `ssh -L 8090:localhost:8090 julie`, dann http://localhost:8090/_/
- Geheimwörter und Admin-Zugang: `ssh julie sudo cat /root/lernspiele/zugang.txt`
