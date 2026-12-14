// Schriftlich dividieren – mit Stift auf Kästchenpapier (Vollbild). „Fertig“ schickt ein Bild des
// Blatts an den Server; ein Bild-Modell (OpenRouter) liest das Ergebnis, der Server rechnet nach.
// Ohne Server (Gast, offline, kein Schlüssel): Lösung zeigen, das Kind bewertet selbst.
(function () {
  const SPIEL = "rechnen";
  const RUNDE = 5;
  const app = document.getElementById("app");
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const zufall = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const stand = () => { const s = Fortschritt.laden(SPIEL); s.sterne ||= {}; s.items ||= {}; return s; };
  const sternText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

  // ---------- Aufgaben ----------
  // Zahl als ganze Zahl Z mit k Nachkommastellen -> "15,5"
  const fmt = (Z, k) => {
    let s = String(Z).padStart(k + 1, "0");
    if (k) s = s.slice(0, -k) + "," + s.slice(-k);
    return s.replace(/,?0+$/, (m) => (m.startsWith(",") || s.includes(",") ? "" : m)).replace(/,$/, "");
  };
  const STUFEN = [
    { id: "division-1", titel: "Ohne Komma", text: "Ganze Zahl geteilt durch eine Ziffer.", bsp: "156 : 4 = 39",
      neu: () => { const d = zufall(2, 9), q = zufall(12, 249); return { a: String(q * d), d, l: String(q) }; } },
    { id: "division-2", titel: "Mit Komma", text: "Das Komma im Ergebnis setzen, wenn du es überschreitest.", bsp: "15,5 : 5 = 3,1",
      neu: () => {
        for (;;) {
          const d = zufall(2, 9), k = zufall(1, 2), Q = zufall(k === 1 ? 11 : 101, k === 1 ? 999 : 999);
          const D = Q * d;
          if (D % 10 === 0 || Q % 10 === 0) continue; // Dividend soll genau k Stellen haben
          return { a: fmt(D, k), d, l: fmt(Q, k) };
        }
      } },
    { id: "division-3", titel: "Nullen anhängen", text: "Es geht nicht auf – hänge Nullen an, bis es aufgeht.", bsp: "13 : 4 = 3,25",
      neu: () => {
        for (;;) {
          const d = [2, 4, 5, 8][zufall(0, 3)], Q = zufall(101, 999); // Ergebnis mit 2 Stellen
          const D = Q * d;
          if (Q % 10 === 0 || D % 10 !== 0) continue; // Dividend hat weniger Stellen als das Ergebnis
          const dk = D % 100 === 0 ? 0 : 1;
          return { a: fmt(dk ? D / 10 : D / 100, dk), d, l: fmt(Q, 2) };
        }
      } },
  ];

  // ---------- Start ----------
  function start() {
    schliesseBlatt();
    const s = stand();
    app.innerHTML = "";
    app.append(h(`<p class="muted">Rechne mit dem Stift auf Kästchenpapier – am besten im Vollbild. Wenn du fertig bist, tippe auf <b>✓ Fertig</b>: Das Spiel liest dein Ergebnis und sagt dir, ob es stimmt.</p>`));
    const liste = h(`<div class="stufen"></div>`);
    STUFEN.forEach((st) => {
      const b = h(`<button class="card modus"><b>${st.titel}</b><span class="muted small">${st.text}</span><div class="bsp">${st.bsp}</div><div style="margin-top:6px"><span class="stars">${sternText(s.sterne[st.id] || 0)}</span></div></button>`);
      b.onclick = () => runde(st);
      liste.append(b);
    });
    app.append(liste);
    const tp = Tutor.param();
    const empf = tp.modus ? STUFEN.findIndex((x) => x.id === tp.modus) : -1;
    if (empf >= 0) liste.children[empf].classList.add("empfohlen");
    if (!Fortschritt.angemeldet()) app.append(h(`<p class="small muted" style="margin-top:14px">Als Gast prüfst du dein Ergebnis selbst. Mit Geheimwort angemeldet liest das Spiel deine Handschrift.</p>`));
  }

  // ---------- Runde ----------
  function runde(stufe) {
    const aufgaben = Array.from({ length: RUNDE }, () => stufe.neu());
    let i = 0, punkte = 0, gemeldet = false;
    const t0 = new Date(), fehler = [], antworten = [];
    const melde = (abgebrochen, endgueltig = true) => {
      if (gemeldet || i === 0) return;
      if (endgueltig) gemeldet = true;
      Fortschritt.sitzung(SPIEL, { modus: stufe.id, start: t0.toISOString(), dauer_s: Math.round((Date.now() - t0) / 1000), fragen: i, richtig: punkte, abgebrochen, fehler, antworten });
    };
    const naechste = () => {
      if (i >= RUNDE) return ende();
      oeffneBlatt(aufgaben[i], i + 1, {
        stufe,
        abbrechen: () => { melde(true); start(); },
        fertig: (ok, q = "ki") => {
          const key = `div:${aufgaben[i].a}:${aufgaben[i].d}`;
          if (ok) punkte++; else fehler.push(key);
          antworten.push({ k: key, ok, q });
          const s = stand(); const it = s.items[key] || { r: 0, f: 0 }; ok ? it.r++ : it.f++; s.items[key] = it; Fortschritt.speichern(SPIEL, s);
          i++;
          if (i < RUNDE) melde(true, false); // Zwischenstand
          naechste();
        },
      });
    };
    const ende = () => {
      melde(false);
      schliesseBlatt();
      const s = stand();
      const st = punkte >= 5 ? 3 : punkte >= 4 ? 2 : punkte >= 3 ? 1 : 0;
      const neu = st > (s.sterne[stufe.id] || 0);
      if (neu) { s.sterne[stufe.id] = st; Fortschritt.speichern(SPIEL, s); }
      app.innerHTML = "";
      const e = h(`<div class="card ende"><div class="stars">${sternText(st)}</div><h2>${punkte} von ${RUNDE} richtig</h2>
        <p class="muted">${punkte === RUNDE ? "Super gerechnet!" : "Weiter so – Übung macht den Meister."}${neu ? "<br><b>Neuer Rekord!</b>" : ""}</p>
        <div class="chips" style="justify-content:center;margin-top:12px"><button class="primary" id="nochmal">Nochmal</button><button id="menue">Zur Übersicht</button></div></div>`);
      app.append(e);
      e.querySelector("#nochmal").onclick = () => runde(stufe);
      e.querySelector("#menue").onclick = start;
    };
    naechste();
  }

  // ---------- Rechenblatt ----------
  let blatt = null;
  function schliesseBlatt() { if (blatt) { blatt.remove(); blatt = null; } }
  const ZELLE = 44; // Kästchengröße in CSS-Pixeln

  function oeffneBlatt(aufgabe, nr, { abbrechen, fertig, stufe }) {
    schliesseBlatt();
    blatt = h(`<div class="blatt">
      <div class="werkzeug">
        <button id="zu" title="Abbrechen">✕</button>
        <span class="titel">Aufgabe ${nr}/${RUNDE}</span>
        <button id="stift" aria-pressed="true" title="Stift">✏️</button>
        <button id="radierer" aria-pressed="false" title="Radierer">🧽</button>
        <button id="zurueck" title="Rückgängig">↶</button>
        <button id="leeren" title="Alles löschen">🗑</button>
        <span class="luecke"></span>
        <button id="hilfe" title="So geht's">💡 Hilfe</button>
        <button id="vollbild" title="Vollbild">⛶</button>
        <button id="fertig" class="fertig">✓ Fertig</button>
      </div>
      <div class="papier"><canvas class="grund"></canvas><canvas class="tinte"></canvas>
        <div class="ergebnis"></div></div>
    </div>`);
    blatt.dataset.aufgabe = `${aufgabe.a}:${aufgabe.d}`; // für automatische Tests
    document.body.append(blatt);
    const papier = blatt.querySelector(".papier"), grund = blatt.querySelector(".grund"), tinte = blatt.querySelector(".tinte");
    const ergebnis = blatt.querySelector(".ergebnis");
    const striche = []; // {radierer, punkte: [[x,y,breite]]}
    let werkzeug = "stift", stiftGesehen = false, aktiv = null, hilfeGenutzt = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    const zeichneGrund = (ctx, w, hgt, fuerBild) => {
      ctx.fillStyle = "#fffdf8"; ctx.fillRect(0, 0, w, hgt);
      ctx.strokeStyle = fuerBild ? "#c9d8e8" : "#cfe0f1"; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0.5; x < w; x += ZELLE) { ctx.moveTo(x, 0); ctx.lineTo(x, hgt); }
      for (let y = 0.5; y < hgt; y += ZELLE) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();
      // Aufgabe in die Kästchen setzen (Zeile 1, ab Spalte 1); Komma unten rechts am Kästchen davor
      ctx.fillStyle = "#1c3d8f"; ctx.font = `600 ${Math.round(ZELLE * 0.68)}px ui-rounded, "Comic Sans MS", system-ui`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      let spalte = 1;
      for (const z of `${aufgabe.a} : ${aufgabe.d} =`.replace(/\s+/g, "")) {
        if (z === ",") { ctx.fillText(",", spalte * ZELLE + 2, ZELLE * 1.5 + ZELLE * 0.28); continue; }
        ctx.fillText(z, spalte * ZELLE + ZELLE / 2, ZELLE * 1.5 + 2);
        spalte++;
      }
    };
    const strich = (ctx, s) => {
      ctx.save();
      ctx.globalCompositeOperation = s.radierer ? "destination-out" : "source-over";
      ctx.strokeStyle = "#111"; ctx.lineCap = "round"; ctx.lineJoin = "round";
      const p = s.punkte;
      if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], p[0][2] / 2, 0, 7); ctx.fillStyle = "#111"; ctx.fill(); }
      for (let k = 1; k < p.length; k++) { ctx.lineWidth = p[k][2]; ctx.beginPath(); ctx.moveTo(p[k - 1][0], p[k - 1][1]); ctx.lineTo(p[k][0], p[k][1]); ctx.stroke(); }
      ctx.restore();
    };
    const tctx = () => tinte.getContext("2d");
    const neuZeichnen = () => { const c = tctx(); c.clearRect(0, 0, tinte.width, tinte.height); striche.forEach((s) => strich(c, s)); };
    const groesse = () => {
      const r = papier.getBoundingClientRect();
      for (const c of [grund, tinte]) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0); }
      zeichneGrund(grund.getContext("2d"), r.width, r.height);
      neuZeichnen();
    };
    groesse();
    const beiGroesse = () => blatt && groesse();
    window.addEventListener("resize", beiGroesse);

    // Stift und Finger: hat das Gerät einen Stift benutzt, zählen Finger/Handballen nicht mehr
    const pos = (ev) => { const r = tinte.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    const breite = (ev) => werkzeug === "radierer" ? 26 : ev.pointerType === "pen" ? 1.8 + (ev.pressure || 0.5) * 3.2 : 3.4;
    tinte.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "pen") stiftGesehen = true;
      if (stiftGesehen && ev.pointerType === "touch") return;
      ergebnis.classList.remove("zeigen");
      tinte.setPointerCapture(ev.pointerId);
      const [x, y] = pos(ev);
      aktiv = { id: ev.pointerId, radierer: werkzeug === "radierer", punkte: [[x, y, breite(ev)]] };
      striche.push(aktiv);
      strich(tctx(), aktiv);
      ev.preventDefault();
    });
    tinte.addEventListener("pointermove", (ev) => {
      if (!aktiv || ev.pointerId !== aktiv.id) return;
      const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
      const c = tctx();
      for (const e2 of evs) {
        const [x, y] = pos(e2), p = aktiv.punkte, l = p[p.length - 1];
        p.push([x, y, breite(e2)]);
        strich(c, { radierer: aktiv.radierer, punkte: [l, p[p.length - 1]] });
      }
      ev.preventDefault();
    });
    const ende = (ev) => { if (aktiv && ev.pointerId === aktiv.id) aktiv = null; };
    tinte.addEventListener("pointerup", ende);
    tinte.addEventListener("pointercancel", ende);

    const knopf = (id) => blatt.querySelector("#" + id);
    const setzeWerkzeug = (w) => { werkzeug = w; knopf("stift").setAttribute("aria-pressed", String(w === "stift")); knopf("radierer").setAttribute("aria-pressed", String(w === "radierer")); };
    knopf("stift").onclick = () => setzeWerkzeug("stift");
    knopf("radierer").onclick = () => setzeWerkzeug("radierer");
    knopf("zurueck").onclick = () => { striche.pop(); neuZeichnen(); };
    knopf("leeren").onclick = () => { striche.length = 0; neuZeichnen(); ergebnis.classList.remove("zeigen"); };
    knopf("zu").onclick = () => { window.removeEventListener("resize", beiGroesse); abbrechen(); };
    // Hilfe: ähnliches Beispiel derselben Stufe (andere Zahlen) als Animation mit Stimme
    knopf("hilfe").onclick = () => {
      let bsp = stufe.neu();
      for (let k = 0; k < 20 && (bsp.a === aufgabe.a || bsp.d === aufgabe.d && k < 10); k++) bsp = stufe.neu();
      Hilfe.zeige(bsp);
      hilfeGenutzt = true;
    };
    knopf("vollbild").onclick = () => {
      const d = document.documentElement;
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else (d.requestFullscreen || d.webkitRequestFullscreen || (() => {})).call(d);
    };

    // Bild für den Server: weißes Papier + Kästchen + Aufgabe + Tinte, auf den beschriebenen Bereich zugeschnitten
    function bild() {
      const r = papier.getBoundingClientRect();
      let x0 = ZELLE * 0.5, y0 = ZELLE * 0.5, x1 = ZELLE * (String(aufgabe.a).length + String(aufgabe.d).length + 4), y1 = ZELLE * 2.5;
      for (const s of striche) if (!s.radierer) for (const [x, y] of s.punkte) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      x0 = Math.max(0, x0 - ZELLE); y0 = Math.max(0, y0 - ZELLE / 2); x1 = Math.min(r.width, x1 + ZELLE); y1 = Math.min(r.height, y1 + ZELLE);
      const voll = document.createElement("canvas");
      voll.width = Math.round(r.width * dpr); voll.height = Math.round(r.height * dpr);
      const v = voll.getContext("2d"); v.setTransform(dpr, 0, 0, dpr, 0, 0);
      zeichneGrund(v, r.width, r.height, true);
      v.setTransform(1, 0, 0, 1, 0, 0); v.drawImage(tinte, 0, 0);
      const w = (x1 - x0) * dpr, hh = (y1 - y0) * dpr, f = Math.min(1, 1400 / Math.max(w, hh));
      const aus = document.createElement("canvas"); aus.width = Math.round(w * f); aus.height = Math.round(hh * f);
      aus.getContext("2d").drawImage(voll, x0 * dpr, y0 * dpr, w, hh, 0, 0, aus.width, aus.height);
      return aus.toDataURL("image/jpeg", 0.85);
    }

    const zeige = (klasse, html, knoepfe) => {
      ergebnis.className = "ergebnis zeigen " + klasse;
      ergebnis.innerHTML = html;
      const leiste = h(`<div class="chips"></div>`);
      knoepfe.forEach(([text, fn, primaer]) => { const b = h(`<button class="${primaer ? "primary" : ""}">${text}</button>`); b.onclick = fn; leiste.append(b); });
      ergebnis.append(leiste);
    };
    const weiter = (ok, q = "ki") => { window.removeEventListener("resize", beiGroesse); fertig(ok, q); };

    knopf("fertig").onclick = async () => {
      if (!striche.some((s) => !s.radierer)) return zeige("nein", `<div class="gross">Schreib zuerst dein Ergebnis hinter das =</div>`, [["OK", () => ergebnis.classList.remove("zeigen"), true]]);
      knopf("fertig").disabled = true;
      zeige("", `<div class="gross">Ich schaue mir dein Ergebnis an …</div><div class="muted">einen Moment</div>`, []);
      const t0 = performance.now();
      const r = await Fortschritt.pruefeBild({ aufgabe: `${aufgabe.a} : ${aufgabe.d}`, loesung: aufgabe.l, bild: bild() });
      knopf("fertig").disabled = false;
      if (!r || r.fehler) {
        // keine Prüfung möglich: selbst vergleichen
        return zeige("", `<div class="gross">Richtig ist: ${esc(aufgabe.a)} : ${aufgabe.d} = ${esc(aufgabe.l)}</div>
          <div class="muted">${r && r.fehler ? "Die Handschrift-Prüfung ist noch nicht eingerichtet." : Fortschritt.angemeldet() ? "Keine Verbindung zum Server." : "Als Gast prüfst du selbst."} Hattest du das?</div>`,
          [["👍 Ja, richtig", () => weiter(true, "selbst"), true], ["👎 Nein", () => weiter(false, "selbst")]]);
      }
      const ms = Math.round(performance.now() - t0);
      if (!r.gelesen || r.gelesen.includes("?")) {
        return zeige("nein", `<div class="gross">Ich kann dein Ergebnis nicht gut lesen.</div><div>${r.gelesen ? `Ich lese: <b>${esc(r.gelesen)}</b>. ` : ""}Schreib es bitte deutlich hinter das = und tippe nochmal auf Fertig.</div>`,
          [["OK", () => ergebnis.classList.remove("zeigen"), true]]);
      }
      const weg = r.rechenweg_ok === false && r.hinweis ? `<div style="margin-top:6px">✏️ ${esc(r.hinweis)}</div>` : "";
      if (r.richtig) {
        zeige("ok", `<div class="gross">Richtig! 🎉 ${esc(r.gelesen)}</div><div>${esc(r.rueckmeldung)}</div>${weg}<div class="small muted" style="margin-top:6px">gelesen in ${(ms / 1000).toFixed(1).replace(".", ",")} s</div>`,
          [["Nächste Aufgabe →", () => weiter(true), true]]);
      } else {
        zeige("nein", `<div class="gross">Leider nicht: ${esc(r.gelesen)}</div><div>${esc(r.rueckmeldung)}</div>${r.hinweis ? `<div style="margin-top:6px">✏️ ${esc(r.hinweis)}</div>` : ""}`,
          [["Verbessern", () => ergebnis.classList.remove("zeigen"), true], ["Lösung zeigen", () => zeige("nein", `<div class="gross">Richtig ist: ${esc(aufgabe.l)}</div>`, [["Nächste Aufgabe →", () => weiter(false), true]])],
           ["Falsch gelesen – war richtig", () => weiter(true, "selbst")]]);
      }
    };
  }

  const holen = () => Fortschritt.sync(SPIEL, () => { if (app.querySelector(".stufen")) start(); });
  Fortschritt.spielerWahl(document.getElementById("spieler"), () => { start(); holen(); });
  start();
  holen();
})();
