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
