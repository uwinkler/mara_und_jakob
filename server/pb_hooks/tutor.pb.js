/// <reference path="../pb_data/types.d.ts" />
// Tutor: misst den Lernstand aus den gespielten Runden (Tabelle sitzungen = Ereignisprotokoll)
// und empfiehlt, was als Nächstes dran ist. Regeln, keine KI.
//
// GET /api/lernen/tutor            – angemeldetes Kind: eigener Stand
// GET /api/lernen/tutor?kind=<id>  – Eltern-Konto: Stand eines Kindes
// -> { ziele: [{id, titel, link, runden, beherrschung, zuletzt, faellig: [keys], schwach: [keys]}],
//      empfehlungen: [{ziel, art, titel, grund, link}] }
//
// Beherrschung je Lernziel: gewichteter Schnitt der letzten Runden (neuere zählen mehr).
// Wiederholung je Aufgabe (Maschine, Wort, Karte): Leitner-Kästen 1–5 mit 1/2/4/8/16 Tagen Abstand.
// Selbst bewertete Antworten zählen weniger (bringen eine Aufgabe höchstens in Kasten 2).
routerAdd("GET", "/api/lernen/tutor", (e) => {
  const ZIELE = [
    { id: "maschinen:sortieren", titel: "Maschinen sortieren", link: "maschinen/?modus=sortieren" },
    { id: "maschinen:richtigfalsch", titel: "Maschinen: Stimmt das?", link: "maschinen/?modus=richtigfalsch", vor: "maschinen:sortieren" },
    { id: "maschinen:elemente", titel: "Funktionselemente", link: "maschinen/?modus=elemente", vor: "maschinen:sortieren" },
    { id: "maschinen:karten", titel: "Maschinen-Lernkarten", link: "maschinen/?modus=karten" },
    { id: "englisch:en-de", titel: "Englisch → Deutsch", link: "englisch/?modus=en-de" },
    { id: "englisch:de-en", titel: "Deutsch → Englisch", link: "englisch/?modus=de-en", vor: "englisch:en-de" },
    { id: "englisch:verben", titel: "Unregelmäßige Verben", link: "englisch/?modus=verben" },
    { id: "rechnen:division-1", titel: "Dividieren ohne Komma", link: "rechnen/?modus=division-1" },
    { id: "rechnen:division-2", titel: "Dividieren mit Komma", link: "rechnen/?modus=division-2", vor: "rechnen:division-1" },
    { id: "rechnen:division-3", titel: "Dividieren: Nullen anhängen", link: "rechnen/?modus=division-3", vor: "rechnen:division-2" },
    { id: "rechnen:mult-komma", titel: "Mal mit Komma", link: "rechnen/?modus=mult-komma" },
    { id: "rechnen:div-komma", titel: "Geteilt durch Kommazahl", link: "rechnen/?modus=div-komma", vor: "rechnen:mult-komma" },
    { id: "rechnen:kuerzen", titel: "Brüche kürzen", link: "rechnen/?modus=kuerzen" },
    { id: "rechnen:erweitern", titel: "Brüche erweitern", link: "rechnen/?modus=erweitern" },
    { id: "rechnen:bruch-dezimal", titel: "Bruch → Dezimalzahl", link: "rechnen/?modus=bruch-dezimal", vor: "rechnen:erweitern" },
    { id: "rechnen:dezimal-bruch", titel: "Dezimalzahl → Bruch", link: "rechnen/?modus=dezimal-bruch", vor: "rechnen:kuerzen" },
    { id: "rechnen:vergleichen", titel: "Brüche und Dezimalzahlen vergleichen", link: "rechnen/?modus=vergleichen", vor: "rechnen:bruch-dezimal" },
    { id: "rechnen:anteil", titel: "Anteile berechnen", link: "rechnen/?modus=anteil" },
    { id: "rechnen:dreisatz", titel: "Dreisatz", link: "rechnen/?modus=dreisatz" },
    { id: "rechnen:antiproportional", titel: "Dreisatz (je mehr, desto weniger)", link: "rechnen/?modus=antiproportional", vor: "rechnen:dreisatz" },
  ];
  const TAG = 86400000, ABSTAND = [0, 1, 2, 4, 8, 16];
  const tag = (t) => Math.floor((t + 3600000) / TAG); // Kalendertag (MEZ)

  // wer fragt?
  const auth = e.auth;
  if (!auth) throw new UnauthorizedError("Anmeldung nötig");
  let kindId = auth.id;
  if (auth.collection().name === "eltern") kindId = e.request.url.query().get("kind");
  else if (auth.collection().name !== "kinder") throw new ForbiddenError("");
  if (!kindId) throw new BadRequestError("kind fehlt");

  const seit = new Date(Date.now() - 180 * TAG).toISOString().replace("T", " ");
  const recs = e.app.findRecordsByFilter("sitzungen", "kind = {:k} && created >= {:s}", "created", 5000, 0, { k: kindId, s: seit });
  const json = (r, f) => { try { const t = r.getString(f); return t ? JSON.parse(t) : null; } catch (err) { return null; } };
  const runden = recs.map((r) => ({
    ziel: r.getString("spiel") + ":" + r.getString("modus"),
    t: new Date(r.getString("start") || r.getString("created")).getTime() || new Date(r.getString("created")).getTime(),
    fragen: r.getInt("fragen"), richtig: r.getInt("richtig"), abgebrochen: r.getBool("abgebrochen"),
    fehler: json(r, "fehler") || [], antworten: json(r, "antworten"),
  })).sort((a, b) => a.t - b.t);

  const jetzt = Date.now();
  const stand = {};
  for (const z of ZIELE) stand[z.id] = { runden: 0, beherrschung: null, zuletzt: null, items: {} };

  for (const r of runden) {
    const s = stand[r.ziel];
    if (!s || r.fragen <= 0) continue;
    // Selbstbewertung zählt halb
    let quote = r.richtig / r.fragen, gewicht = Math.min(1, r.fragen / 8);
    if (r.antworten && r.antworten.length) {
      let summe = 0, gw = 0;
      for (const a of r.antworten) { const w = a.q === "selbst" ? 0.5 : 1; summe += (a.ok ? 1 : 0) * w; gw += w; }
      if (gw) quote = summe / gw;
    }
    if (r.abgebrochen && r.fragen < 4) gewicht *= 0.5;
    s.beherrschung = s.beherrschung === null ? quote : s.beherrschung * (1 - 0.4 * gewicht) + quote * 0.4 * gewicht;
    s.runden++;
    s.zuletzt = r.t;
    // Leitner je Aufgabe
    const ereignisse = r.antworten && r.antworten.length
      ? r.antworten.map((a) => ({ k: a.k, ok: !!a.ok, selbst: a.q === "selbst" }))
      : r.fehler.map((k) => ({ k: k, ok: false, selbst: false })); // alte Runden: nur Fehler bekannt
    for (const ev of ereignisse) {
      if (!ev.k || ev.k.startsWith("div:") || ev.k.startsWith("auf:")) continue; // Rechenaufgaben sind zufällig – nur je Art
      const it = s.items[ev.k] || { kasten: 0, zuletzt: 0, falsch: 0, richtig: 0 };
      if (ev.ok) { it.kasten = ev.selbst ? Math.min(Math.max(it.kasten, 1) + 1, Math.max(it.kasten, 2)) : Math.min(5, it.kasten + 1); it.richtig++; }
      else { it.kasten = 1; it.falsch++; }
      it.zuletzt = r.t;
      s.items[ev.k] = it;
    }
  }

  const ziele = ZIELE.map((z) => {
    const s = stand[z.id];
    const faellig = [], schwach = [];
    for (const k in s.items) {
      const it = s.items[k];
      if (tag(it.zuletzt) + ABSTAND[Math.max(1, it.kasten)] <= tag(jetzt)) faellig.push(k); // in Kalendertagen
      if (it.kasten <= 1 && it.falsch > 0) schwach.push(k);
    }
    return { id: z.id, titel: z.titel, link: z.link, vor: z.vor || null, runden: s.runden,
      beherrschung: s.beherrschung === null ? null : Math.round(s.beherrschung * 100) / 100,
      zuletzt: s.zuletzt ? new Date(s.zuletzt).toISOString() : null, faellig, schwach };
  });

  // Empfehlungen (Reihenfolge = Wichtigkeit)
  const tage = (t) => tag(jetzt) - tag(new Date(t).getTime());
  const wann = (t) => { const n = tage(t); return n <= 0 ? "heute" : n === 1 ? "gestern" : `vor ${n} Tagen`; };
  const prozent = (b) => Math.round(b * 100) + " %";
  const kand = [];
  for (const z of ziele) {
    if (z.faellig.length >= 3) kand.push({ ziel: z.id, art: "wiederholen", wert: 100 + z.faellig.length,
      titel: z.titel + " wiederholen", grund: `${z.faellig.length} Aufgaben sind wieder dran (zuletzt ${wann(z.zuletzt)} geübt).`, link: z.link + "&wiederholen=1" });
    else if (z.runden && z.beherrschung < 0.7) kand.push({ ziel: z.id, art: "ueben", wert: 80 + (0.7 - z.beherrschung) * 50,
      titel: z.titel + " üben", grund: `Zuletzt ${prozent(z.beherrschung)} richtig – da geht noch mehr.`, link: z.link });
    else if (z.runden && tage(z.zuletzt) >= 7) kand.push({ ziel: z.id, art: "auffrischen", wert: 60 + Math.min(20, tage(z.zuletzt)),
      titel: z.titel + " auffrischen", grund: `Schon ${tage(z.zuletzt)} Tage nicht mehr geübt.`, link: z.link });
  }
  for (const z of ziele) {
    if (z.runden) continue;
    const v = z.vor && ziele.find((x) => x.id === z.vor);
    if (v && !(v.runden >= 2 && v.beherrschung >= 0.8)) continue; // Voraussetzung noch nicht sicher
    kand.push({ ziel: z.id, art: "neu", wert: v ? 55 : 40, titel: "Neu: " + z.titel,
      grund: v ? `Du kannst „${v.titel}“ schon gut – jetzt kommt der nächste Schritt.` : "Das hast du noch nicht ausprobiert.", link: z.link });
  }
  // je Fach höchstens eine Empfehlung, insgesamt drei
  const gesehen = {}, empfehlungen = [];
  for (const k of kand.sort((a, b) => b.wert - a.wert)) {
    const fach = k.ziel.split(":")[0];
    if (gesehen[fach]) continue;
    gesehen[fach] = true;
    delete k.wert;
    empfehlungen.push(k);
    if (empfehlungen.length >= 3) break;
  }
  return e.json(200, { ziele, empfehlungen });
}, $apis.requireAuth("kinder", "eltern"));
