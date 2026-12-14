/// <reference path="../pb_data/types.d.ts" />
// Liest eine handschriftlich gerechnete Aufgabe (Foto des Rechenblatts) mit einem Bild-Modell
// über OpenRouter und prüft das Ergebnis. Liegt auf julie unter /root/lernspiele/pb_hooks/.
//
// POST /api/lernen/bild-pruefen   (nur angemeldete Kinder)
//   { aufgabe: "15,5 : 5", loesung: "3,1", bild: "data:image/jpeg;base64,…" }
// -> { gelesen: "3,1", richtig: true, rechenweg_ok: true|false|null, hinweis, rueckmeldung, modell }
//
// Das Modell liest nur ab und beschreibt den Rechenweg; ob das Ergebnis stimmt, rechnet der
// Server selbst nach (Zahlvergleich), damit ein Lesefehler nicht als „richtig“ durchgeht.
// An OpenRouter gehen nur Aufgabe, Lösung und das Bild des Rechenblatts – kein Name.
routerAdd("POST", "/api/lernen/bild-pruefen", (e) => {
  const ki = require(`${__hooks}/ki.js`);
  if (!$os.getenv("OPENROUTER_API_KEY")) return e.json(503, { fehler: "keine Bildprüfung eingerichtet" });
  const body = e.requestInfo().body || {};
  const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
  const aufgabe = kurz(body.aufgabe, 300), loesung = kurz(body.loesung, 30), bild = String(body.bild || "");
  if (!aufgabe || !loesung || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(bild) || bild.length > 3000000)
    return e.json(400, { fehler: "aufgabe, loesung und bild (data-URL, max. 2 MB) nötig" });

  const system = [
    "Du siehst das Rechenblatt eines Kindes der 6. Klasse: kariertes Papier, oben die gedruckte Aufgabe (blau), daneben und darunter handschriftlich mit Stift gerechnet.",
    "1. Lies die Antwort ab, die das Kind geschrieben hat – im orange gestrichelten Antwortkasten oder hinter dem Gleichheitszeichen –, genau so, wie sie dasteht. Dezimalzahlen mit Komma (z. B. 3,1), Brüche als a/b (auch wenn sie übereinander mit Bruchstrich geschrieben sind, z. B. 4/5), Vergleichszeichen als <, > oder =. Einheiten wie € oder km lässt du weg. Rate nicht und rechne nicht selbst: wenn eine Ziffer unleserlich ist, schreibe ? an ihre Stelle. Wenn keine Antwort dasteht, gib leer zurück.",
    "2. Schau dir den Rechenweg an, falls einer da ist (z. B. schriftliche Division, Nebenrechnungen). rechenweg_ok: true, wenn er stimmt; false, wenn ein Fehler drin ist; null, wenn kein Rechenweg zu sehen ist.",
    "3. hinweis: wenn etwas falsch ist, beschreibe in einem kurzen Satz, wo der Fehler steckt (z. B. „Beim zweiten Schritt: 15 minus 15 ist 0, nicht 1.“). Sonst leer. Verrate NIE das richtige Endergebnis – das Kind soll es selbst verbessern.",
    "4. rueckmeldung: ein bis zwei kurze, freundliche Sätze an das Kind (duzen), die vorgelesen werden. Nicht übertreiben, keine Emojis, und auch hier nicht das richtige Endergebnis nennen.",
  ].join("\n");
  const schema = {
    type: "object",
    properties: {
      gelesen: { type: "string" },
      rechenweg_ok: { type: ["boolean", "null"] },
      hinweis: { type: "string" },
      rueckmeldung: { type: "string" },
    },
    required: ["gelesen", "rechenweg_ok", "hinweis", "rueckmeldung"],
    additionalProperties: false,
  };
  let out;
  try {
    out = ki.frage({ system: system, text: "Aufgabe: " + aufgabe + "\nRichtiges Ergebnis (nur zum Vergleich des Rechenwegs, nicht abschreiben): " + loesung, bild: bild, schema: schema, art: "bild" });
  } catch (err) {
    console.log("bild-pruefen: " + err);
    return e.json(502, { fehler: "Bildprüfung fehlgeschlagen" });
  }
  // selbst nachrechnen: Zahlen nach Wert ("3,10" == "3,1", "13,5 €" == "13,5"),
  // Brüche und Vergleichszeichen genau (beim Kürzen zählt nur der vollständig gekürzte Bruch)
  const glatt = (t) => String(t).replace(/\s/g, "").replace(/\./g, ",").replace(/[÷]/g, "/");
  const zahl = (t) => { const s = glatt(t).replace(/^[^0-9]+/, "").replace(/[^0-9]+$/, ""); return /^\d+(,\d+)?$/.test(s) ? parseFloat(s.replace(",", ".")) : NaN; };
  const gelesen = glatt(kurz(out.gelesen, 30));
  let richtig;
  if (/^[<>=]$/.test(loesung) || loesung.includes("/")) richtig = gelesen === glatt(loesung);
  else richtig = !isNaN(zahl(gelesen)) && Math.abs(zahl(gelesen) - zahl(loesung)) < 1e-9;
  // Sicherung: Hinweis und Rückmeldung dürfen bei falschem Ergebnis die Lösung nicht verraten
  let hinweis = kurz(out.hinweis, 300), rueck = kurz(out.rueckmeldung, 300);
  if (!richtig) {
    const loes = String(loesung).replace(".", ","), loesPunkt = loes.replace(",", ".");
    // Vergleichszeichen kommen in normalen Sätzen nicht vor – nur Zahlen/Brüche prüfen
    const verraet = (t) => !/^[<>=]$/.test(loes) && (t.includes(loes) || t.includes(loesPunkt));
    if (verraet(hinweis)) hinweis = "Rechne den letzten Schritt noch einmal genau nach.";
    if (verraet(rueck)) rueck = "Das stimmt noch nicht ganz. Schau dir deinen Rechenweg noch einmal an.";
  }
  return e.json(200, {
    gelesen: gelesen,
    richtig: richtig,
    rechenweg_ok: out.rechenweg_ok === true || out.rechenweg_ok === false ? out.rechenweg_ok : null,
    hinweis: hinweis,
    rueckmeldung: rueck,
    modell: kurz(out._modell, 60),
  });
}, $apis.requireAuth("kinder"), $apis.bodyLimit(3500000));
