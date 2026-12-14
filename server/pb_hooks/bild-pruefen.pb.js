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
  const aufgabe = kurz(body.aufgabe, 60), loesung = kurz(body.loesung, 30), bild = String(body.bild || "");
  if (!aufgabe || !loesung || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(bild) || bild.length > 3000000)
    return e.json(400, { fehler: "aufgabe, loesung und bild (data-URL, max. 2 MB) nötig" });

  const system = [
    "Du siehst das Rechenblatt eines Kindes der 6. Klasse: kariertes Papier, oben die gedruckte Aufgabe (schriftliche Division), darunter handschriftlich mit Stift gerechnet.",
    "1. Lies das Ergebnis ab, das das Kind hinter das Gleichheitszeichen geschrieben hat – genau so, wie es dasteht (Ziffern und Komma, z. B. 3,1). Rate nicht und rechne nicht selbst: wenn eine Ziffer unleserlich ist, schreibe ? an ihre Stelle. Wenn kein Ergebnis dasteht, gib leer zurück.",
    "2. Schau dir den Rechenweg darunter an (Subtraktionen, heruntergeholte Ziffern). rechenweg_ok: true, wenn er stimmt; false, wenn ein Fehler drin ist; null, wenn kein Rechenweg zu sehen ist.",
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
  // selbst nachrechnen: "3,10" == "3,1", "03,1" == "3,1"
  const zahl = (t) => { const s = String(t).replace(/\s/g, "").replace(".", ","); return /^\d+(,\d+)?$/.test(s) ? parseFloat(s.replace(",", ".")) : NaN; };
  const gelesen = kurz(out.gelesen, 30).replace(/\s/g, "");
  const richtig = !isNaN(zahl(gelesen)) && Math.abs(zahl(gelesen) - zahl(loesung)) < 1e-9;
  // Sicherung: Hinweis und Rückmeldung dürfen bei falschem Ergebnis die Lösung nicht verraten
  let hinweis = kurz(out.hinweis, 300), rueck = kurz(out.rueckmeldung, 300);
  if (!richtig) {
    const loes = String(loesung).replace(".", ","), loesPunkt = loes.replace(",", ".");
    const verraet = (t) => t.includes(loes) || t.includes(loesPunkt);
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
