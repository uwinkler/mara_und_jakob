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

## Eltern-Übersicht

https://uwinkler.github.io/mara_und_jakob/eltern/ – Anmeldung mit dem Eltern-Konto (`eltern`, Name „Uli“, Passwort in `zugang.txt`).
Jede gespielte Runde (auch abgebrochene) landet als Datensatz in `sitzungen` (Modus, Dauer, richtig/Fragen, falsche Aufgaben).
Die Seite zeigt je Kind: zuletzt aktiv / „spielt gerade“, Runden und Zeit heute und in 7 Tagen, Übungszeit der letzten 14 Tage,
Sterne und Trefferquote je Modus, Lernkartei-Fächer, die häufigsten Fehler und die letzten Runden. Sie aktualisiert sich jede Minute.
Kinder sehen nur ihre eigenen Daten; nur das Eltern-Konto darf beide lesen, ändern darf es nichts.
