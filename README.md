# Lernspiele

Kleine statische Lernseiten zum Üben für die Schule – ohne Anmeldung, ohne Server.
Online: https://lernen.juliejulie.duckdns.org/ (auf julie, seit 2026-12-14; die alte Adresse uwinkler.github.io/mara_und_jakob leitet nur noch dorthin weiter, Branch `weiterleitung`).

**Nur im Heimnetz** (seit 2026-12-14): Caddy lässt nur private Adressen und die eigene öffentliche IP/das eigene IPv6-Präfix durch (Anfragen aus dem WLAN kommen per Hairpin-NAT mit der öffentlichen IP an). Die Freigabe pflegt `server/julie/lernen-heimnetz` (auf julie `/usr/local/sbin/lernen-heimnetz`, systemd-Timer alle 5 Min., schreibt `caddy/config/heimnetz.caddy`). Von außen: 403. Deshalb melden sich Mara und Jakob **ohne Geheimwort** an (`POST /api/lernen/anmelden`, `server/pb_hooks/anmelden.pb.js`); die Eltern-Übersicht behält ihr Passwort.

Ausliefern: `./deploy.sh live` (Branch `main`) bzw. `./deploy.sh test [branch]` → https://lernen-test.juliejulie.duckdns.org/. Ausgeliefert wird der committete Stand, `version.txt` zeigt welcher.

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

- Nach außen offen sind nur Login (`kinder`) und die eigenen Spielstände (`spielstaende`); Seite und API liegen auf derselben Adresse; CORS braucht nur noch die Testseite (und uwinkler.github.io für die Übergangszeit).
- Admin-Oberfläche: `ssh -L 8090:localhost:8090 julie`, dann http://localhost:8090/_/
- Geheimwörter und Admin-Zugang: `ssh julie sudo cat /root/lernspiele/zugang.txt`

## Eltern-Übersicht

https://lernen.juliejulie.duckdns.org/eltern/ – Anmeldung mit dem Eltern-Konto (`eltern`, Name „Uli“, Passwort in `zugang.txt`).
Jede gespielte Runde (auch abgebrochene) landet als Datensatz in `sitzungen` (Modus, Dauer, richtig/Fragen, falsche Aufgaben).
Die Seite zeigt je Kind: zuletzt aktiv / „spielt gerade“, Runden und Zeit heute und in 7 Tagen, Übungszeit der letzten 14 Tage,
Sterne und Trefferquote je Modus, Lernkartei-Fächer, die häufigsten Fehler und die letzten Runden. Sie aktualisiert sich jede Minute.
Kinder sehen nur ihre eigenen Daten; nur das Eltern-Konto darf beide lesen, ändern darf es nichts.

## Tutor (Lernstand + Empfehlungen, Branch `sprache`)

`GET /api/lernen/tutor` (`server/pb_hooks/tutor.pb.js`) rechnet aus der Tabelle `sitzungen` – jede Runde speichert ihre Einzelantworten `antworten: [{k, ok, q}]` (q: tippen, sprache, ki, selbst) – den Lernstand: Beherrschung je Lernziel (gewichteter Schnitt, Selbstbewertung zählt halb) und Leitner-Kästen je Aufgabe (1/2/4/8/16 Tage, in Kalendertagen). Empfehlungen: fällige Wiederholungen → schwache Ziele → lange nicht geübt → neue Ziele, deren Voraussetzung sitzt (Lernziele und Voraussetzungen stehen oben im Hook). Anzeige: „Dein Tutor empfiehlt heute“ auf der Startseite (`assets/tutor.js`), Direktlinks `spiel/?modus=…&wiederholen=1` markieren den Modus und bieten die fälligen Aufgaben zuerst an; die Eltern-Übersicht zeigt Empfehlungen und Lernstand je Kind.

## Mathe mit Stift (`rechnen/`)

13 Aufgabenarten nach den Tagesblättern und Arbeitsblättern Klasse 6 (Stand 2026-12-14): schriftlich dividieren (3 Stufen), Mal mit Komma, Geteilt durch Kommazahl, Kürzen, Erweitern, Bruch ↔ Dezimalzahl, Vergleichen, Anteile, Dreisatz (proportional und antiproportional). Generatoren und Erklärschritte: `rechnen/aufgaben.js` (neue Art = ein `art({...})`-Block mit `neu()` und `erklaere()`; dann in `server/pb_hooks/tutor.pb.js` und `eltern/index.html` eintragen). Das Blatt setzt Brüche übereinander und zeigt orange Antwortkästchen; die Prüfung liest Zahlen, Brüche (müssen genau so dastehen, z. B. gekürzt) und Vergleichszeichen.

### Schriftlich dividieren

Vollbild-Kästchenpapier fürs iPad (Apple Pencil; sobald ein Stift benutzt wurde, zählen Finger/Handballen nicht). 3 Stufen (ohne Komma, mit Komma, Nullen anhängen), je 5 Aufgaben aus einem Generator. „💡 Hilfe“ spielt ein ähnliches Beispiel als Animation mit Stimme ab (`rechnen/hilfe.js`, Schritte selbst berechnet). „✓ Fertig“ schickt ein zugeschnittenes JPEG (~15 KB) an `POST /api/lernen/bild-pruefen`: ein Bild-Modell über OpenRouter liest das Ergebnis und den Rechenweg (`server/pb_hooks/bild-pruefen.pb.js`), **ob es stimmt, rechnet der Server selbst nach**. Ohne Schlüssel oder als Gast: Lösung zeigen, Kind bewertet selbst.

KI-Zugang für alle Prüfungen: `server/pb_hooks/ki.js` – `OPENROUTER_API_KEY` in `/root/lernspiele/.env` (Bild: `LERNEN_BILD_MODELLE`, Standard `google/gemini-3.8-flash,anthropic/claude-haiku-5.5`; Text: `LERNEN_TEXT_MODELLE`, Standard `anthropic/claude-haiku-5.5`), sonst `ANTHROPIC_API_KEY` (nur Text).

## Englisch-Vokabeln (`englisch/`, Branch `sprache`)

Unit 1 (Klasse 6): 76 Wörter und 36 unregelmäßige Verben in `englisch/vokabeln.js` – Wortschatz wie im Lehrbuch, die Beispielsätze sind selbst geschrieben (keine Verlagsinhalte auf der Seite). Modi: Deutsch → Englisch, Englisch → Deutsch, unregelmäßige Verben; Tippen (4 Möglichkeiten) oder Sprache. Englische Wörter liest eine englische Stimme (im Text als «…» markiert), gesprochene englische Antworten erkennt Whisper mit `language: english`. Kurze Wörter verhört Whisper öfter – das Spiel nimmt dann die klanglich nächste der vier Möglichkeiten, wenn sie klar vorn liegt.

## Sprachmodus (Branch `sprache`, im Test)

Fragen werden vorgelesen, die Kinder antworten laut. Erkennung und Stimme laufen **im Browser**, nur die Bewertung freier Antworten geht an den Server.

| Teil | Was | Wo |
|---|---|---|
| Hören | Whisper über Transformers.js 4.3.2 – `whisper-base` mit WebGPU, sonst `whisper-tiny` (CPU) | `assets/sprache/hoeren-worker.js` |
| Sprechen | Piper (Thorsten, Thorsten emotional; englisch: Jenny, Cori, Alan …) oder die eingebauten Stimmen des Geräts | `assets/sprache/sprechen-worker.js`, `assets/vendor/piper/` |
| Ablauf | Mikrofon, Pausenerkennung (Pegel), Vorlesen satzweise, Vorab-Erzeugen, Gerätestimmen | `assets/sprache/sprache.js` |
| Spiel-Bausteine | Schalter/Stimmwahl, Sprachleiste, Zuhör-Schleife, Prüfen, Klangvergleich | `assets/sprache/sprachspiel.js` |
| Prüfen | Claude Haiku 5.5 über PocketBase-Hook `POST /api/lernen/pruefen` (nur angemeldete Kinder, 30/min) | `server/pb_hooks/pruefen.pb.js` → julie `/root/lernspiele/pb_hooks/` |

- Eindeutige Antworten bei den Sortier-Spielen („Arbeitsmaschine“, „stimmt nicht“) erkennt das Spiel selbst, ohne Server. Haiku kommt bei Lernkarten und bei unklaren Antworten dran.
- An Anthropic gehen nur Frage, Musterlösung, Antwortmöglichkeiten und der erkannte Text – kein Name. Schlüssel: `/root/lernspiele/.env` (`ANTHROPIC_API_KEY=…`, chmod 600). Ohne Schlüssel bewerten die Kinder ihre Lernkarten selbst („Hast du es gewusst?“).
- Sitzungen mit Sprache haben `sprache: true` und tragen in der Eltern-Übersicht ein 🎙️.
- Man kann jederzeit dazwischenreden: Während des Vorlesens hört das Spiel mit (höhere Schwelle gegen Echo) und verstummt, sobald das Kind antwortet. Abschalten zum Vergleich: `?nichtunterbrechen`.
- Die immer gleichen Antwortmöglichkeiten werden nur bei der ersten Frage und dann ab und zu vorgelesen.
- An/aus: Knopf „🔊 Sprache an / 🔇 Sprache aus“ oben rechts (`SprachSpiel.knopf()`); die frühere Sprachmodus-Karte mit Stimmwahl ist nicht mehr eingebunden (`SprachSpiel.schalter()` gibt es noch). Englisch: einzelne Wörter einmal normal, Wortgruppen und Sätze erst langsam, 0,5 s Pause, dann normal.
- Stimmen: Thorsten / Jenny (gemerkte Wahl gilt weiter). Die älteren Piper-„low“-Stimmen (Kerstin, Ramona, Eva, Karlsson, Pavoque) laufen mit dieser Bibliothek nicht.
- URL-Schalter zum Ausprobieren: `?asr=tiny|base|small`, `?geraet=wasm`, `?stimme=de_DE-mls-medium#104`, `?debug=1` (Zeiten in der Konsole).

**Testseite:** https://lernen-test.juliejulie.duckdns.org (Caddy auf julie, Ordner `/root/home-assistant/caddy/config/lernen-test`). Aktualisieren:

```sh
rsync -az --delete --exclude .git --exclude server --exclude _clips --exclude _spike.html --exclude .gitignore ./ julie:/tmp/lernen-test/ && ssh julie 'sudo rsync -a --delete /tmp/lernen-test/ /root/home-assistant/caddy/config/lernen-test/ && rm -rf /tmp/lernen-test'
```
