// Maschinen-Detektiv – Spiel-Logik. Daten kommen aus daten.js (window.MASCHINEN),
// das per `make web` aus maschine/daten.json erzeugt wird.
(function () {
  const D = window.MASCHINEN;
  const SPIEL = "maschinen";
  const RUNDE = 10;
  const app = document.getElementById("app");
  const art = Object.fromEntries(D.arten.map((a) => [a.id, a]));
  const elem = Object.fromEntries(D.elemente.map((e) => [e.id, e]));

  // ---------- Hilfen ----------
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const mische = (xs) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const stand = () => { const s = Fortschritt.laden(SPIEL); s.sterne ||= {}; s.items ||= {}; s.faecher ||= {}; return s; };
  const sternText = (n) => "★".repeat(n) + "☆".repeat(3 - n);
  const sterneFuer = (punkte) => (punkte >= RUNDE ? 3 : punkte >= RUNDE - 2 ? 2 : punkte >= RUNDE - 4 ? 1 : 0);

  // Aufgaben, die oft falsch waren, kommen öfter dran
  function waehle(pool, n) {
    const s = stand();
    const gewicht = (p) => { const it = s.items[p.key] || { r: 0, f: 0 }; return 1 + 2 * it.f / (1 + it.r) + (it.r === 0 ? 1 : 0); };
    const rest = pool.slice(), out = [];
    while (out.length < n && rest.length) {
      const sum = rest.reduce((a, p) => a + gewicht(p), 0);
      let r = Math.random() * sum, i = 0;
      for (; i < rest.length - 1; i++) { r -= gewicht(rest[i]); if (r <= 0) break; }
      out.push(rest.splice(i, 1)[0]);
    }
    return out;
  }
  function merke(key, richtig) {
    const s = stand();
    const it = s.items[key] || { r: 0, f: 0 };
    richtig ? it.r++ : it.f++;
    s.items[key] = it;
    Fortschritt.speichern(SPIEL, s);
  }

  // ---------- Aufgaben-Pools ----------
  const poolSortieren = () => D.arten.flatMap((a) => a.beispiele.map((b) => ({
    key: "art:" + b.name, symbol: b.symbol, wort: b.name, hinweis: "Welche Art von Maschine ist das?",
    richtig: a.id, erklaerung: b.warum,
    optionen: D.arten.map((x) => ({ id: x.id, text: x.kurz, sym: x.symbol, farbe: x.farbe })),
  })));

  const poolElemente = () => D.elemente.flatMap((e) => e.beispiele.map((b) => ({
    key: "el:" + b, symbol: "🔩", wort: b, hinweis: "Zu welchem Funktionselement gehört das Bauteil?",
    richtig: e.id, erklaerung: `${b} ist ein ${e.name}: Es ${e.aufgabe}.`,
    optionen: D.elemente.map((x) => ({ id: x.id, text: x.name.replace("element", "-"), sym: "", farbe: x.farbe })),
  })));

  const poolRichtigFalsch = () => D.arten.flatMap((a) => a.beispiele.map((b) => {
    const wahr = Math.random() < 0.5;
    const andere = D.arten.filter((x) => x.id !== a.id);
    const behauptet = wahr ? a : andere[Math.floor(Math.random() * andere.length)];
    const artikel = behauptet.id === "info" ? "eine informationsverarbeitende Maschine" : "eine " + behauptet.name.replace(/n$/, "");
    return {
      key: "rf:" + b.name, symbol: b.symbol, wort: `${b.name} ist ${artikel}.`, hinweis: "Stimmt das?", klein: true,
      richtig: wahr ? "ja" : "nein",
      erklaerung: wahr ? b.warum : `Nein – ${b.name} gehört zu den ${a.name}. ${b.warum}`,
      optionen: [{ id: "ja", text: "Stimmt", sym: "👍", farbe: "#2f9e44" }, { id: "nein", text: "Stimmt nicht", sym: "👎", farbe: "#e03131" }],
    };
  }));

  const MODI = [
    { id: "sortieren", emoji: "🗂️", titel: "Maschinen sortieren", text: "Kraft, Transport, Arbeit oder Information?", pool: poolSortieren },
    { id: "richtigfalsch", emoji: "🕵️", titel: "Stimmt das?", text: "Finde die falschen Behauptungen.", pool: poolRichtigFalsch },
    { id: "elemente", emoji: "🔩", titel: "Funktionselemente", text: "Antrieb, Träger, Übertragung, Steuer oder Arbeit?", pool: poolElemente },
    { id: "karten", emoji: "🗃️", titel: "Lernkarten", text: "Mit der Lernkartei die Begriffe üben." },
  ];

  // ---------- Startseite ----------
  function start() {
    const s = stand();
    app.innerHTML = "";
    app.append(h(`<p class="muted">Frag immer: <b>Was macht die ganze Maschine?</b></p>`));
    const modi = h(`<div class="modi"></div>`);
    MODI.forEach((m) => {
      const info = m.id === "karten" ? kartenInfo() : `<span class="stars">${sternText(s.sterne[m.id] || 0)}</span>`;
      const b = h(`<button class="card modus"><span class="emoji">${m.emoji}</span><b>${m.titel}</b><span class="muted">${m.text}</span><div style="margin-top:6px">${info}</div></button>`);
      b.onclick = () => (m.id === "karten" ? karten() : quiz(m));
      modi.append(b);
    });
    app.append(modi);
    app.append(h(`<div class="card tipp small">
      <b>Der Detektiv-Trick</b>
      <ul>
        ${D.arten.map((a) => `<li>${a.symbol} ${a.frage} → <b style="color:${a.farbe}">${a.name}</b>${a.auch ? ` <span class="muted">(${a.auch})</span>` : ""}</li>`).join("")}
      </ul>
      <p class="muted" style="margin:.6em 0 0">Ein Auto hat einen Motor – der Motor ist eine Kraftmaschine. Das <b>ganze Auto</b> bringt aber Menschen von A nach B: Transportmaschine!</p>
    </div>`));
    app.append(h(`<p class="small" style="margin-top:14px">📄 <a href="arbeitsblatt-maschinen-zuordnen.pdf">Arbeitsblatt zum Ausdrucken</a></p>`));
  }

  // ---------- Quiz ----------
  function quiz(modus) {
    const aufgaben = waehle(modus.pool(), RUNDE);
    let i = 0, punkte = 0, beantwortet = 0, gemeldet = false;
    const t0 = new Date(), fehler = [];
    const melde = (abgebrochen) => {
      if (gemeldet || beantwortet === 0) return;
      gemeldet = true;
      Fortschritt.sitzung(SPIEL, {
        modus: modus.id, start: t0.toISOString(), dauer_s: Math.round((Date.now() - t0) / 1000),
        fragen: beantwortet, richtig: punkte, abgebrochen, fehler,
      });
    };

    const zeige = () => {
      const a = aufgaben[i];
      app.innerHTML = "";
      app.append(h(`<div class="leiste"><button class="chip" id="abbruch">✕</button><div class="progress"><div style="width:${(i / RUNDE) * 100}%"></div></div><span class="muted">${i + 1}/${RUNDE}</span></div>`));
      app.querySelector("#abbruch").onclick = () => { melde(true); start(); };
      app.append(h(`<div class="card frage"><div class="gross">${a.symbol}</div><div class="wort" style="${a.klein ? "font-size:1.4rem" : ""}">${a.wort}</div><div class="hinweis">${a.hinweis}</div></div>`));
      const ant = h(`<div class="antworten"></div>`);
      const fb = h(`<div class="feedback"></div>`);
      const weiter = h(`<div style="text-align:center;margin-top:12px;display:none"><button class="primary">Weiter →</button></div>`);
      let fertig = false;
      a.optionen.forEach((o, k) => {
        const b = h(`<button style="--farbe:${o.farbe}">${o.sym ? `<span class="sym">${o.sym}</span>` : ""}${o.text}</button>`);
        b.onclick = () => {
          if (fertig) return;
          fertig = true;
          const ok = o.id === a.richtig;
          if (ok) punkte++; else fehler.push(a.key);
          beantwortet++;
          merke(a.key, ok);
          b.classList.add(ok ? "richtig" : "falsch");
          if (!ok) [...ant.children][a.optionen.findIndex((x) => x.id === a.richtig)].classList.add("richtig");
          fb.className = "feedback " + (ok ? "ok" : "nein");
          fb.innerHTML = `<b>${ok ? "Richtig! 🎉" : "Leider nicht."}</b> ${a.erklaerung}`;
          weiter.style.display = "block";
          weiter.querySelector("button").focus();
        };
        b.dataset.taste = String(k + 1);
        ant.append(b);
      });
      weiter.querySelector("button").onclick = () => { i++; i < RUNDE ? zeige() : ende(); };
      app.append(ant, fb, weiter, h(`<div class="kbd">Tipp: Zahlentasten 1–${a.optionen.length} zum Antworten, Enter für weiter</div>`));
    };

    const ende = () => {
      melde(false);
      const s = stand();
      const st = sterneFuer(punkte);
      const neu = st > (s.sterne[modus.id] || 0);
      if (neu) { s.sterne[modus.id] = st; Fortschritt.speichern(SPIEL, s); }
      app.innerHTML = "";
      const e = h(`<div class="card ende">
        <div class="stars">${sternText(st)}</div>
        <h2>${punkte} von ${RUNDE} richtig</h2>
        <p class="muted">${punkte === RUNDE ? "Perfekt – du bist eine echte Maschinen-Detektivin / ein echter Maschinen-Detektiv!" : punkte >= 7 ? "Sehr gut! Noch eine Runde für alle drei Sterne?" : "Übung macht den Meister. Die schwierigen Maschinen kommen in der nächsten Runde öfter dran."}${neu ? "<br><b>Neuer Rekord!</b>" : ""}</p>
        <div class="chips" style="justify-content:center;margin-top:12px"><button class="primary" id="nochmal">Nochmal</button><button id="menue">Zur Übersicht</button></div>
      </div>`);
      app.append(e);
      e.querySelector("#nochmal").onclick = () => quiz(modus);
      e.querySelector("#menue").onclick = start;
    };
    zeige();
  }

  // ---------- Lernkarten (Leitner) ----------
  const KARTEN = [
    { id: "def", f: "Was ist eine Maschine?", a: "Eine Verbindung von Teilen, die zwangsläufige Bewegungen ausführen und dadurch Arbeit verrichten oder Energie umwandeln." },
    { id: "zwang", f: "Was heißt „zwangsläufige Bewegung“?", a: "Die Teile können sich nur auf eine ganz bestimmte Weise bewegen – jedes Mal gleich." },
    { id: "vier", f: "Nenne die vier Arten von Maschinen.", a: "Kraftmaschinen\nTransportmaschinen\nArbeitsmaschinen\ninformationsverarbeitende Maschinen" },
    ...D.arten.map((a) => ({ id: "art-" + a.id, f: `Was machen ${a.name}?`, a: `Sie ${a.aufgabe}.\nz. B. ${a.beispiele.slice(0, 3).map((b) => b.name).join(", ")}` })),
    { id: "fuenf", f: "Nenne die fünf Funktionselemente.", a: D.elemente.map((e) => e.name).join("\n") },
    ...D.elemente.map((e) => ({ id: "el-" + e.id, f: `Was macht das ${e.name}?`, a: `Es ${e.aufgabe}.\nz. B. ${e.beispiele.slice(0, 3).join(", ")}` })),
    { id: "lkw", f: "Ein LKW hat einen Motor. Ist er eine Kraftmaschine?", a: "Nein! Der Motor darin ist eine Kraftmaschine.\nDer LKW als Ganzes transportiert: Transportmaschine." },
    { id: "pc", f: "Ist ein Computer eine Arbeitsmaschine?", a: "Nein – er bearbeitet keinen Stoff.\nEr ist eine informationsverarbeitende Maschine." },
    { id: "wasch", f: "Welche Art von Maschine ist eine Waschmaschine?", a: "Eine Arbeitsmaschine – aus schmutziger Wäsche wird saubere." },
    { id: "ofen", f: "Ist ein Backofen eine Maschine?", a: "Eher nein: In ihm bewegt sich nichts.\nEr ist ein Gerät." },
    { id: "bohr", f: "Ständerbohrmaschine: Welche Teile sind die fünf Elemente?", a: "Motor = Antrieb\nGetriebe/Riemen = Übertragung\nGestell = Träger\nHebel = Steuer\nBohrer = Arbeit" },
    { id: "rad", f: "Fahrrad: Was ist das Antriebselement?", a: "Du selbst – mit deiner Muskelkraft über die Pedale.\nKette = Übertragung, Räder = Arbeit" },
    { id: "schreib", f: "Fr_smaschine, Sp_lmaschine, F_n – wie schreibt man das?", a: "Fräsmaschine, Spülmaschine, Föhn\n(auch: Bohrmaschine, Sägemaschine, Toaster)" },
  ];

  function kartenInfo() {
    const f = stand().faecher;
    const inFach5 = KARTEN.filter((k) => (f[k.id] || 1) === 5).length;
    return `<span class="small muted">${inFach5} von ${KARTEN.length} Karten in Fach 5</span>`;
  }

  function karten() {
    const s = stand();
    const fach = (k) => s.faecher[k.id] || 1;
    // die zehn Karten aus den niedrigsten Fächern
    const stapel = mische(KARTEN).sort((a, b) => fach(a) - fach(b)).slice(0, RUNDE);
    let i = 0, gewusstZahl = 0, gemeldet = false;
    const t0 = new Date(), fehler = [];
    const melde = (abgebrochen) => {
      if (gemeldet || i === 0) return;
      gemeldet = true;
      Fortschritt.sitzung(SPIEL, {
        modus: "karten", start: t0.toISOString(), dauer_s: Math.round((Date.now() - t0) / 1000),
        fragen: i, richtig: gewusstZahl, abgebrochen, fehler,
      });
    };
    const zeige = () => {
      const k = stapel[i];
      let umgedreht = false;
      app.innerHTML = "";
      app.append(h(`<div class="leiste"><button class="chip" id="abbruch">✕</button><div class="progress"><div style="width:${(i / stapel.length) * 100}%"></div></div><span class="muted">${i + 1}/${stapel.length}</span></div>`));
      app.querySelector("#abbruch").onclick = () => { melde(true); start(); };
      const karte = h(`<div class="card flip"><div class="seite">Frage · Fach ${fach(k)}</div><div class="text">${k.f}</div><div class="muted small" style="margin-top:12px">Erst laut antworten – dann tippen zum Umdrehen</div></div>`);
      const knoepfe = h(`<div class="chips" style="justify-content:center;margin-top:12px;visibility:hidden"><button id="nein">😕 Wusste ich nicht</button><button class="primary" id="ja">😀 Gewusst!</button></div>`);
      karte.onclick = () => {
        if (umgedreht) return;
        umgedreht = true;
        karte.innerHTML = `<div class="seite">Antwort</div><div class="text">${k.a}</div>`;
        knoepfe.style.visibility = "visible";
      };
      const bewerte = (gewusst) => {
        const st = stand();
        st.faecher[k.id] = gewusst ? Math.min(5, fach(k) + 1) : 1;
        s.faecher[k.id] = st.faecher[k.id];
        Fortschritt.speichern(SPIEL, st);
        if (gewusst) gewusstZahl++; else fehler.push("karte:" + k.id);
        i++;
        if (i < stapel.length) zeige(); else { melde(false); kartenEnde(); }
      };
      knoepfe.querySelector("#ja").onclick = () => bewerte(true);
      knoepfe.querySelector("#nein").onclick = () => bewerte(false);
      app.append(karte, knoepfe, faecherAnzeige(), h(`<div class="kbd">Leertaste: umdrehen · → gewusst · ← nicht gewusst</div>`));
    };
    zeige();
  }

  function faecherAnzeige() {
    const f = stand().faecher;
    const n = [1, 2, 3, 4, 5].map((x) => KARTEN.filter((k) => (f[k.id] || 1) === x).length);
    return h(`<div class="faecher">${n.map((c, x) => `<div>Fach ${x + 1}<b>${c}</b></div>`).join("")}</div>`);
  }

  function kartenEnde() {
    app.innerHTML = "";
    const e = h(`<div class="card ende"><div class="stars">🗃️</div><h2>Runde geschafft!</h2><p class="muted">Gewusste Karten sind ein Fach weitergewandert. Ziel: alle ${KARTEN.length} Karten in Fach 5.</p></div>`);
    e.append(faecherAnzeige());
    e.append(h(`<div class="chips" style="justify-content:center;margin-top:14px"><button class="primary" id="nochmal">Nächste Runde</button><button id="menue">Zur Übersicht</button></div>`));
    app.append(e);
    e.querySelector("#nochmal").onclick = karten;
    e.querySelector("#menue").onclick = start;
  }

  // ---------- Tastatur ----------
  document.addEventListener("keydown", (ev) => {
    const btn = (sel) => app.querySelector(sel);
    if (/^[1-9]$/.test(ev.key)) { const b = app.querySelector(`.antworten button[data-taste="${ev.key}"]`); if (b) b.click(); }
    else if (ev.key === "Enter") {
      const b = btn(".primary");
      if (b && b.offsetParent && getComputedStyle(b.parentElement).visibility !== "hidden") { ev.preventDefault(); b.click(); }
    }
    else if (ev.key === " ") { const k = btn(".flip"); if (k) { ev.preventDefault(); k.click(); } }
    else if (ev.key === "ArrowRight") { const b = btn("#ja"); if (b && b.parentElement.style.visibility === "visible") b.click(); }
    else if (ev.key === "ArrowLeft") { const b = btn("#nein"); if (b && b.parentElement.style.visibility === "visible") b.click(); }
  });

  // Serverstand holen; neu zeichnen nur, wenn gerade die Übersicht offen ist
  const holen = () => Fortschritt.sync(SPIEL, () => { if (app.querySelector(".modi")) start(); });
  Fortschritt.spielerWahl(document.getElementById("spieler"), () => { start(); holen(); });
  start();
  holen();
})();
