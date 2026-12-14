// Aufgabenarten für „Mathe mit Stift“ – nach den Tagesblättern und Arbeitsblättern Klasse 6
// (Dezimalzahlen, Brüche, Dreisatz/Zuordnungen). Jede Art liefert zufällige Aufgaben und
// eigene Erklärschritte für die animierte Hilfe.
//
// Aufgabe: { zeige: "8/10 = ?", l: "4/5", satz?: "Sachtext …", a?, d? (nur Division) }
//   zeige: Tokens mit Leerzeichen getrennt; "a/b" = Bruch, "?" = Antwortfeld, Zahlen/Zeichen je Kästchen,
//          Wörter (z. B. „Äpfel“, „€“) als normaler Text
//   l: Lösung – Zahl ("0,75"), Bruch ("4/5", muss genau so dastehen) oder Zeichen ("<", ">", "=")
// erklaere(aufgabe) -> [{ text (wird vorgelesen), zeile (Mathe-Zeile wie zeige) }]
(function () {
  const z = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const wahl = (xs) => xs[z(0, xs.length - 1)];
  const ggT = (a, b) => (b ? ggT(b, a % b) : a);
  // Zahl mit k Nachkommastellen aus ganzer Zahl Z: fmt(84, 1) = "8,4"; Nullen am Ende weg
  const fmt = (Z, k) => {
    let s = String(Math.abs(Z)).padStart(k + 1, "0");
    if (k) s = s.slice(0, -k) + "," + s.slice(-k);
    if (s.includes(",")) s = s.replace(/0+$/, "").replace(/,$/, "");
    return (Z < 0 ? "-" : "") + s;
  };
  // Zahlwort (1–999) und Bruchwort: 5 -> „Fünftel“, 20 -> „Zwanzigstel“, 1/2 -> „ein halb“
  const EINER = ["", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"];
  const ZEHNER = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
  const zahlwort = (n) => n < 20 ? EINER[n] : n < 100 ? (n % 10 ? EINER[n % 10] + "und" : "") + ZEHNER[Math.floor(n / 10)]
    : (Math.floor(n / 100) === 1 ? "ein" : EINER[Math.floor(n / 100)]) + "hundert" + (n % 100 ? zahlwort(n % 100) : "");
  const nennerWort = (n) => {
    const besonders = { 2: "halbe", 3: "Drittel", 7: "Siebtel", 8: "Achtel", 100: "Hundertstel", 1000: "Tausendstel" };
    if (besonders[n]) return besonders[n];
    const w = zahlwort(n);
    return w.charAt(0).toUpperCase() + w.slice(1) + (n < 20 ? "tel" : "stel");
  };
  const bruchWort = (a, n) => (n === 2 ? (a === 1 ? "ein halb" : `${a} halbe`) : `${a === 1 ? "ein" : a} ${nennerWort(n)}`);
  const sprich = (t) => String(t).replace(/(\d+)\/(\d+)/g, (m, a, b) => bruchWort(Number(a), Number(b)))
    .replace(/ · /g, " mal ").replace(/ : /g, " geteilt durch ").replace(/ = /g, " gleich ");
  const komma = (x) => String(x).replace(".", ",");

  const ARTEN = [];
  const art = (o) => ARTEN.push(o);

  // ---------------- Dezimalzahlen ----------------
  art({ id: "mult-komma", thema: "Dezimalzahlen", titel: "Mal mit Komma", text: "Rechne ohne Komma, zähle dann die Kommastellen.", bsp: "2,1 · 4 = 8,4",
    neu() { const k = z(1, 2), A = z(k === 1 ? 11 : 101, k === 1 ? 99 : 999), b = z(2, 9); if (A % 10 === 0) return this.neu(); return { zeige: `${fmt(A, k)} · ${b} = ?`, l: fmt(A * b, k), A, k, b }; },
    erklaere(x) {
      const ohne = x.A * x.b;
      return [
        { text: `Wir rechnen ${sprich(fmt(x.A, x.k))} mal ${x.b}.`, zeile: `${fmt(x.A, x.k)} · ${x.b} = ?` },
        { text: `Zuerst ein Überschlag: ungefähr ${Math.round(x.A / 10 ** x.k)} mal ${x.b}, also etwa ${Math.round(x.A / 10 ** x.k) * x.b}.`, zeile: `≈ ${Math.round(x.A / 10 ** x.k)} · ${x.b} = ${Math.round(x.A / 10 ** x.k) * x.b}` },
        { text: `Jetzt rechnen wir ohne Komma: ${x.A} mal ${x.b} ist ${ohne}.`, zeile: `${x.A} · ${x.b} = ${ohne}` },
        { text: `${fmt(x.A, x.k)} hat ${x.k === 1 ? "eine Stelle" : "zwei Stellen"} nach dem Komma. Also bekommt das Ergebnis auch ${x.k === 1 ? "eine Kommastelle" : "zwei Kommastellen"}.`, zeile: `${x.k} Kommastelle${x.k > 1 ? "n" : ""}` },
        { text: `Das Ergebnis ist ${sprich(x.l)}. Passt zum Überschlag!`, zeile: `${fmt(x.A, x.k)} · ${x.b} = ${x.l}`, fertig: true },
      ];
    } });

  art({ id: "div-komma", thema: "Dezimalzahlen", titel: "Geteilt durch Kommazahl", text: "Verschiebe bei beiden Zahlen das Komma.", bsp: "1,8 : 0,3 = 6",
    neu() { const D = z(2, 9), q = wahl([z(2, 12), z(2, 12), z(11, 49) / 10]); const Q = Math.round(q * 10), dividend = Q * D; if (Q % 10 !== 0 && dividend % 10 === 0) return this.neu();
      return { zeige: `${fmt(dividend, 2)} : ${fmt(D, 1)} = ?`, l: fmt(Q, 1), dividend, D, Q }; },
    erklaere(x) {
      const a1 = fmt(x.dividend, 1), d1 = String(x.D);
      return [
        { text: `Wir rechnen ${sprich(fmt(x.dividend, 2))} geteilt durch ${sprich(fmt(x.D, 1))}. Durch eine Kommazahl teilt man nicht gern.`, zeile: `${fmt(x.dividend, 2)} : ${fmt(x.D, 1)} = ?` },
        { text: `Trick: Wir verschieben bei beiden Zahlen das Komma um eine Stelle nach rechts. Das Ergebnis bleibt gleich.`, zeile: `${fmt(x.dividend, 2)} : ${fmt(x.D, 1)} = ${a1} : ${d1}` },
        { text: `Jetzt teilen wir durch ${d1}: ${sprich(a1)} geteilt durch ${d1} ist ${sprich(x.l)}.`, zeile: `${a1} : ${d1} = ${x.l}` },
        { text: `Probe: ${sprich(x.l)} mal ${sprich(fmt(x.D, 1))} ist wieder ${sprich(fmt(x.dividend, 2))}. Fertig!`, zeile: `${x.l} · ${fmt(x.D, 1)} = ${fmt(x.dividend, 2)}`, fertig: true },
      ];
    } });

  // ---------------- Brüche ----------------
  const reduziert = (nmax) => { for (;;) { const n = z(2, nmax), a = z(1, n - 1); if (ggT(a, n) === 1) return [a, n]; } };
  art({ id: "kuerzen", thema: "Brüche", titel: "Kürzen", text: "Teile Zähler und Nenner durch dieselbe Zahl – so weit es geht.", bsp: "8/10 = 4/5",
    neu() { const [a, n] = reduziert(9), k = z(2, 6); return { zeige: `${a * k}/${n * k} = ?`, l: `${a}/${n}`, a, n, k }; },
    erklaere(x) {
      const A = x.a * x.k, N = x.n * x.k;
      return [
        { text: `Wir kürzen ${sprich(A + "/" + N)}. Wir suchen eine Zahl, durch die Zähler und Nenner beide teilbar sind.`, zeile: `${A}/${N} = ?` },
        { text: `${A} und ${N} sind beide durch ${x.k} teilbar. Das ist die größte gemeinsame Zahl.`, zeile: `${A} : ${x.k} = ${x.a}    ${N} : ${x.k} = ${x.n}` },
        { text: `Also ist ${sprich(A + "/" + N)} gleich ${sprich(x.a + "/" + x.n)}. Weiter kürzen geht nicht mehr. Fertig!`, zeile: `${A}/${N} = ${x.a}/${x.n}`, fertig: true },
      ];
    } });

  art({ id: "erweitern", thema: "Brüche", titel: "Erweitern", text: "Ergänze die fehlende Zahl.", bsp: "3/4 = ?/12",
    neu() { const [a, n] = reduziert(8), k = z(2, 6); return Math.random() < 0.6 ? { zeige: `${a}/${n} = ?/${n * k}`, l: String(a * k), a, n, k, oben: true } : { zeige: `${a}/${n} = ${a * k}/?`, l: String(n * k), a, n, k, oben: false }; },
    erklaere(x) {
      return x.oben ? [
        { text: `${sprich(x.a + "/" + x.n)} soll den Nenner ${x.n * x.k} bekommen.`, zeile: `${x.a}/${x.n} = ?/${x.n * x.k}` },
        { text: `Womit wurde der Nenner malgenommen? ${x.n} mal ${x.k} ist ${x.n * x.k}.`, zeile: `${x.n} · ${x.k} = ${x.n * x.k}` },
        { text: `Beim Erweitern nehmen wir den Zähler mit derselben Zahl mal: ${x.a} mal ${x.k} ist ${x.a * x.k}. Fertig!`, zeile: `${x.a}/${x.n} = ${x.a * x.k}/${x.n * x.k}`, fertig: true },
      ] : [
        { text: `${sprich(x.a + "/" + x.n)} soll den Zähler ${x.a * x.k} bekommen.`, zeile: `${x.a}/${x.n} = ${x.a * x.k}/?` },
        { text: `Womit wurde der Zähler malgenommen? ${x.a} mal ${x.k} ist ${x.a * x.k}.`, zeile: `${x.a} · ${x.k} = ${x.a * x.k}` },
        { text: `Also nehmen wir auch den Nenner mal ${x.k}: ${x.n} mal ${x.k} ist ${x.n * x.k}. Fertig!`, zeile: `${x.a}/${x.n} = ${x.a * x.k}/${x.n * x.k}`, fertig: true },
      ];
    } });

  // Brüche mit „schönem“ Dezimalwert
  const SCHOEN = [[1, 2], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [1, 10], [3, 10], [7, 10], [9, 10], [1, 20], [3, 20], [7, 20], [1, 25], [3, 25], [1, 8], [3, 8]];
  const dezWert = (a, n) => { for (const ziel of [10, 100, 1000]) if (ziel % n === 0) return { ziel, zaehler: a * (ziel / n), dez: fmt(a * (ziel / n), String(ziel).length - 1) }; };
  art({ id: "bruch-dezimal", thema: "Brüche", titel: "Bruch → Dezimalzahl", text: "Erweitere auf 10, 100 oder 1000.", bsp: "3/4 = 0,75",
    neu() { const [a, n] = wahl(SCHOEN), w = dezWert(a, n); return { zeige: `${a}/${n} = ?`, l: w.dez, a, n, w }; },
    erklaere(x) {
      const f = x.w.ziel / x.n;
      return [
        { text: `Wir schreiben ${sprich(x.a + "/" + x.n)} als Dezimalzahl.`, zeile: `${x.a}/${x.n} = ?` },
        { text: `Wir erweitern so, dass unten ${x.w.ziel} steht: mal ${f}.`, zeile: `${x.a}/${x.n} = ${x.w.zaehler}/${x.w.ziel}` },
        { text: `${sprich(x.w.zaehler + "/" + x.w.ziel)} – das sind ${x.w.zaehler} ${x.w.ziel === 10 ? "Zehntel" : x.w.ziel === 100 ? "Hundertstel" : "Tausendstel"}, also ${sprich(x.l)}. Fertig!`, zeile: `${x.w.zaehler}/${x.w.ziel} = ${x.l}`, fertig: true },
      ];
    } });

  art({ id: "dezimal-bruch", thema: "Brüche", titel: "Dezimalzahl → Bruch", text: "Schreibe als Bruch und kürze vollständig.", bsp: "0,25 = 1/4",
    neu() { const [a, n] = wahl(SCHOEN.filter(([a, n]) => n !== 8)), w = dezWert(a, n); return { zeige: `${w.dez} = ?`, l: `${a}/${n}`, a, n, w }; },
    erklaere(x) {
      const k = x.w.zaehler / x.a;
      return [
        { text: `Wir schreiben ${sprich(x.w.dez)} als Bruch.`, zeile: `${x.w.dez} = ?` },
        { text: `${sprich(x.w.dez)} sind ${x.w.zaehler} ${x.w.ziel === 10 ? "Zehntel" : x.w.ziel === 100 ? "Hundertstel" : "Tausendstel"}.`, zeile: `${x.w.dez} = ${x.w.zaehler}/${x.w.ziel}` },
        k > 1 ? { text: `Jetzt kürzen: Zähler und Nenner durch ${k}. Das gibt ${sprich(x.a + "/" + x.n)}. Fertig!`, zeile: `${x.w.zaehler}/${x.w.ziel} = ${x.a}/${x.n}`, fertig: true }
              : { text: `Kürzen geht nicht. Fertig!`, zeile: `${x.w.dez} = ${x.a}/${x.n}`, fertig: true },
      ];
    } });

  art({ id: "vergleichen", thema: "Brüche", titel: "Vergleichen", text: "Schreibe <, > oder = in das Kästchen.", bsp: "0,5 ? 7/10",
    neu() {
      const [a, n] = wahl(SCHOEN), w = dezWert(a, n), wert = a / n;
      let d = Math.max(0.05, Math.round((wert + wahl([-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2])) * 100) / 100);
      if (d >= 1) d = 0.95;
      const dez = komma(d), links = Math.random() < 0.5;
      const rel = (x, y) => (Math.abs(x - y) < 1e-9 ? "=" : x < y ? "<" : ">");
      return links ? { zeige: `${dez} ? ${a}/${n}`, l: rel(d, wert), a, n, d, w, links } : { zeige: `${a}/${n} ? ${dez}`, l: rel(wert, d), a, n, d, w, links };
    },
    erklaere(x) {
      const dez = komma(x.d), bdez = x.w.dez;
      const [l, r] = x.links ? [dez, `${x.a}/${x.n}`] : [`${x.a}/${x.n}`, dez];
      const [lw, rw] = x.links ? [dez, bdez] : [bdez, dez];
      return [
        { text: `Was ist größer: ${sprich(l)} oder ${sprich(r)}?`, zeile: `${l} ? ${r}` },
        { text: `Wir schreiben den Bruch als Dezimalzahl: ${sprich(x.a + "/" + x.n)} ist ${sprich(bdez)}.`, zeile: `${x.a}/${x.n} = ${bdez}` },
        { text: `Jetzt vergleichen wir ${sprich(lw)} und ${sprich(rw)}. ${x.l === "=" ? "Sie sind gleich." : x.l === "<" ? "Links ist kleiner." : "Links ist größer."} Fertig!`, zeile: `${l} ${x.l} ${r}`, fertig: true },
      ];
    } });

  art({ id: "anteil", thema: "Brüche", titel: "Anteile berechnen", text: "Erst durch den Nenner, dann mal den Zähler.", bsp: "2/3 von 15 = 10",
    neu() {
      const [a, n] = wahl([[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [5, 6], [3, 8], [7, 10]]);
      // [Einheit, Rest des Satzes, Einheit im Dativ („von 35 Kindern“)]
      const ding = wahl([["km", "Wanderweg", "km"], ["€", "Taschengeld", "€"], ["Kinder", "der Klasse", "Kindern"], ["Minuten", "der Stunde", "Minuten"], ["Seiten", "im Buch", "Seiten"]]);
      const g = ding[0] === "Minuten" && 60 % n === 0 ? 60 : n * z(2, 12);
      return { zeige: `${a}/${n} von ${g} ${ding[0]} = ?`, satz: `Wie viel sind ${a}/${n} von ${g} ${ding[2]} ${ding[1]}?`, l: String((g / n) * a), a, n, g, e: ding[0] };
    },
    erklaere(x) {
      const teil = x.g / x.n;
      return [
        { text: `Wir berechnen ${sprich(x.a + "/" + x.n)} von ${x.g}.`, zeile: `${x.a}/${x.n} von ${x.g} = ?` },
        { text: `Zuerst teilen wir durch den Nenner: ${x.g} geteilt durch ${x.n} ist ${teil}. Das ist ein ${sprich("1/" + x.n).replace("1 ", "")}.`, zeile: `${x.g} : ${x.n} = ${teil}` },
        { text: `Dann nehmen wir mal den Zähler: ${teil} mal ${x.a} ist ${x.l}. Fertig!`, zeile: `${teil} · ${x.a} = ${x.l}`, fertig: true },
      ];
    } });

  // ---------------- Dreisatz und Zuordnungen ----------------
  const DINGE = [["Äpfel", "Apfel", "kosten", "€"], ["Hefte", "Heft", "kosten", "€"], ["Brötchen", "Brötchen", "kosten", "€"], ["Kugeln Eis", "Kugel Eis", "kosten", "€"], ["Liter Saft", "Liter Saft", "kosten", "€"]];
  art({ id: "dreisatz", thema: "Dreisatz", titel: "Dreisatz (je mehr, desto mehr)", text: "Schließe erst auf 1, dann auf die gesuchte Menge.", bsp: "2 Äpfel 4 € → 3 Äpfel ?",
    neu() {
      const [viele, eins, verb, e] = wahl(DINGE), x = z(2, 6), preis1 = wahl([1, 2, 3, 4, 5, 1.5, 2.5]), y = Math.round(x * preis1 * 10) / 10, ziel = z(2, 9);
      if (ziel === x) return this.neu();
      return { satz: `${x} ${viele} ${verb} ${komma(y)} ${e}. Wie viel ${verb} ${ziel} ${viele}?`, zeige: `${ziel} ${viele} = ? ${e}`, l: komma(Math.round(ziel * preis1 * 100) / 100), x, y, ziel, preis1, viele, eins, e };
    },
    erklaere(x) {
      return [
        { text: `${x.x} ${x.viele} kosten ${sprich(komma(x.y))} Euro. Wir suchen den Preis für ${x.ziel} ${x.viele}.`, zeile: `${x.x} → ${komma(x.y)}` },
        { text: `Zuerst rechnen wir aus, was 1 ${x.eins} kostet: ${sprich(komma(x.y))} geteilt durch ${x.x} ist ${sprich(komma(x.preis1))} Euro.`, zeile: `1 → ${komma(x.y)} : ${x.x} = ${komma(x.preis1)}` },
        { text: `Dann mal ${x.ziel}: ${sprich(komma(x.preis1))} mal ${x.ziel} ist ${sprich(x.l)} Euro. Fertig!`, zeile: `${x.ziel} → ${komma(x.preis1)} · ${x.ziel} = ${x.l}`, fertig: true },
      ];
    } });

  art({ id: "antiproportional", thema: "Dreisatz", titel: "Dreisatz (je mehr, desto weniger)", text: "Mehr Helfer, weniger Zeit: erst auf 1 hoch, dann teilen.", bsp: "4 Kinder 6 h → 3 Kinder ?",
    neu() {
      const ganz = wahl([12, 24, 36, 48, 60]), teiler = [2, 3, 4, 6, 12].filter((t) => ganz % t === 0);
      const x = wahl(teiler.filter((t) => ganz / t >= 2)), ziel = wahl(teiler.filter((t) => t !== x && ganz / t >= 2));
      const [wer, was] = wahl([["Kinder", "Stunden zum Aufräumen"], ["Arbeiter", "Tage für die Mauer"], ["Pumpen", "Stunden, um den Pool zu füllen"]]);
      return { satz: `${x} ${wer} brauchen ${ganz / x} ${was}. Wie lange brauchen ${ziel} ${wer}?`, zeige: `${ziel} ${wer} = ? ${was.split(" ")[0]}`, l: String(ganz / ziel), x, ziel, ganz, wer, einheit: was.split(" ")[0] };
    },
    erklaere(x) {
      return [
        { text: `${x.x} ${x.wer} brauchen ${x.ganz / x.x} ${x.einheit}. Je mehr ${x.wer}, desto weniger Zeit.`, zeile: `${x.x} → ${x.ganz / x.x}` },
        { text: `Erst auf 1: Allein bräuchte man ${x.x}-mal so lange. ${x.ganz / x.x} mal ${x.x} ist ${x.ganz}.`, zeile: `1 → ${x.ganz / x.x} · ${x.x} = ${x.ganz}` },
        { text: `Mit ${x.ziel} ${x.wer} geht es ${x.ziel}-mal so schnell: ${x.ganz} geteilt durch ${x.ziel} ist ${x.l}. Fertig!`, zeile: `${x.ziel} → ${x.ganz} : ${x.ziel} = ${x.l}`, fertig: true },
      ];
    } });

  window.MatheAufgaben = { ARTEN, sprich, fmt, nennerWort };
})();
