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

  // ---------- Sprachmodus ----------
  // Fragen werden vorgelesen, das Kind antwortet laut. Eindeutige Antworten erkennt das
  // Spiel selbst (sofort), sonst und bei Lernkarten prüft Haiku auf dem Server.
  const SPRACHE_KEY = "muj:sprache";
  const sprachWunsch = () => { try { return localStorage.getItem(SPRACHE_KEY) === "1"; } catch (e) { return false; } };
  const setzeSprachWunsch = (an) => { try { an ? localStorage.setItem(SPRACHE_KEY, "1") : localStorage.removeItem(SPRACHE_KEY); } catch (e) {} };
  const hatSprache = () => !!window.Sprache && !!navigator.mediaDevices && !!window.AudioWorkletNode;
  let sprachFehler = "";
  let runde = 0; // wechselt bei jedem neuen Bildschirm – alte Sprachabläufe hören dann auf
  // Sprachmodus aktiv? Startet die Modelle bei Bedarf (muss in einem Tipp-Handler passieren)
  function sprachAn() {
    if (!sprachWunsch() || !hatSprache()) return false;
    const lade = (p) => {
      const el = document.querySelector(".stimme");
      if (el && el.dataset.z === "laedt") el.querySelector(".was").textContent = `Lade Stimme und Ohren … ${Math.round(p * 100)} %`;
    };
    if (!Sprache.aktiv()) Sprache.starten(lade).catch((e) => { sprachFehler = e.message; setzeSprachWunsch(false); start(); });
    return true;
  }

  const norm = (t) => " " + t.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim() + " ";
  const ODER = (xs) => xs.length > 1 ? xs.slice(0, -1).join(", ") + " oder " + xs[xs.length - 1] : xs.join("");

  // Muster je Antwortmöglichkeit (auf normalisiertem Text)
  const MUSTER = {
    // immer am Wortanfang: sonst steckt "arbeit" in "informationsverarbeitend"
    sortieren: { kraft: / kraft| antriebsmaschine/, transport: / transport| befoerder| foerdermaschine/, arbeit: / arbeit(?!end)/, info: / information| info | daten/ },
    elemente: { antrieb: / antrieb/, traeger: / traeger| trage/, uebertragung: / uebertrag/, steuer: / steuer/, arbeit: / arbeit/ },
  };
  const NEIN = / (stimmt nicht|stimmt gar nicht|nicht richtig|nicht korrekt|falsch|nein|noe|quatsch) /;
  const JA = / (stimmt|ja|jo|richtig|korrekt|genau|wahr|jawohl) /;
  const WEISS_NICHT = / (weiss (ich )?nicht|keine ahnung|ich weiss es nicht|kein plan) /;
  const NOCHMAL = /^ ?(nochmal|noch mal|wiederhol|wie bitte|was|hae)/;
  const STOPP = / (stopp|stop|aufhoeren|hoer auf|pause|ende) $/;

  function lokalErkennen(modusId, a, text) {
    let t = norm(text);
    if (modusId === "richtigfalsch") return NEIN.test(t) ? "nein" : JA.test(t) ? "ja" : null;
    t = t.replace(norm(a.wort), " "); // wiederholt das Kind die Maschine, zählt sie nicht mit
    const m = MUSTER[modusId] || {};
    const treffer = Object.keys(m).filter((id) => m[id].test(t));
    return treffer.length === 1 ? treffer[0] : null;
  }

  // Anzeige: was gerade passiert (zuhören, nachdenken, sprechen) und was erkannt wurde
  function sprachLeiste() {
    const el = h(`<div class="stimme"><span class="punkt"></span><span class="was">Sprachmodus lädt …</span><span class="pegel"><i></i></span><button class="chip wieder" style="display:none">🎙️ Weiter zuhören</button><button class="chip leise" title="Sprachmodus für diese Runde aus">🔇</button></div>`);
    const was = el.querySelector(".was"), pegel = el.querySelector(".pegel i");
    const TEXT = { laedt: "Lade Stimme und Ohren …", spricht: "🔊 Ich lese vor … du kannst jederzeit antworten", hoert: "🎙️ Ich höre zu – sag deine Antwort", denkt: "💭 Moment …", bereit: "" };
    Sprache.onZustand = (z, p) => {
      el.dataset.z = z;
      if (TEXT[z] !== undefined) was.textContent = TEXT[z];
      pegel.style.width = z === "hoert" ? Math.round((p || 0) * 100) + "%" : "0";
    };
    el.zeigeGehoert = (t) => { was.textContent = t ? `Du: „${t}“` : "Nichts gehört"; };
    // Pause: Knopf zeigen, der die Sprachschleife neu startet
    el.pausiere = (weiter) => {
      el.dataset.z = "pause";
      was.textContent = "Pause – tippe, um weiterzumachen";
      const b = el.querySelector(".wieder");
      b.style.display = "";
      b.onclick = () => { b.style.display = "none"; weiter(); };
    };
    return el;
  }

  // Einmal zuhören, mit einem zweiten Versuch bei Stille. -> Text, "" oder null (abgebrochen/Bildschirm weg)
  // -> Text; "" nach längerer Stille (dann Pause); null wenn abgebrochen, "stopp" gesagt oder Bildschirm weg
  // Liest `vorlesen` vor und hört dabei schon zu (Dazwischenreden geht).
  async function frageUndHoere(meine, frageText, leiste, vorlesen = null) {
    let still = 0, nochmal = 0, sage = vorlesen;
    while (meine === runde) {
      const r = await Sprache.hoere({ vorlesen: sage });
      sage = null;
      if (meine !== runde || r.abgebrochen) return null;
      leiste.zeigeGehoert(r.text);
      const t = norm(r.text || "");
      if (r.text && STOPP.test(t)) { await Sprache.sprich("Okay, Pause."); return null; }
      if (r.text && NOCHMAL.test(t) && t.split(" ").length <= 4 && nochmal++ < 3) { sage = frageText; continue; }
      if (r.text) return r.text;
      if (++still >= 3) { await Sprache.sprich("Ich mache eine Pause. Tippe auf weiter zuhören, wenn du so weit bist."); return ""; }
      sage = still === 1 ? "Ich habe nichts gehört. Sag es bitte nochmal." : frageText;
    }
    return null;
  }

  // Prüfen über den Server, mit Zeitmessung für ?debug=1
  async function pruefe(daten) {
    const t0 = performance.now();
    const p = await Fortschritt.pruefe(daten);
    Sprache.messung.pruefenMs = Math.round(performance.now() - t0) + (p ? "" : " (keine Prüfung)");
    return p;
  }

  // ---------- Aufgaben-Pools ----------
  const poolSortieren = () => D.arten.flatMap((a) => a.beispiele.map((b) => ({
    key: "art:" + b.name, symbol: b.symbol, wort: b.name, hinweis: "Welche Art von Maschine ist das?",
    richtig: a.id, erklaerung: b.warum,
    optionen: D.arten.map((x) => ({ id: x.id, text: x.kurz, sym: x.symbol, farbe: x.farbe, sprich: x.kurz })),
    loesung: `${a.name}. ${b.warum}`,
  })));

  const poolElemente = () => D.elemente.flatMap((e) => e.beispiele.map((b) => ({
    key: "el:" + b, symbol: "🔩", wort: b, hinweis: "Zu welchem Funktionselement gehört das Bauteil?",
    richtig: e.id, erklaerung: `${b} ist ein ${e.name}: Es ${e.aufgabe}.`,
    optionen: D.elemente.map((x) => ({ id: x.id, text: x.name.replace("element", "-"), sym: "", farbe: x.farbe, sprich: x.name })),
    loesung: e.name,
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
      loesung: wahr ? "Stimmt." : `Stimmt nicht. ${b.name} gehört zu den ${a.name}.`,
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
    runde++;
    if (window.Sprache) Sprache.stopp();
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
    if (hatSprache()) app.append(sprachSchalter());
    app.append(h(`<div class="card tipp small">
      <b>Der Detektiv-Trick</b>
      <ul>
        ${D.arten.map((a) => `<li>${a.symbol} ${a.frage} → <b style="color:${a.farbe}">${a.name}</b>${a.auch ? ` <span class="muted">(${a.auch})</span>` : ""}</li>`).join("")}
      </ul>
      <p class="muted" style="margin:.6em 0 0">Ein Auto hat einen Motor – der Motor ist eine Kraftmaschine. Das <b>ganze Auto</b> bringt aber Menschen von A nach B: Transportmaschine!</p>
    </div>`));
    app.append(h(`<p class="small" style="margin-top:14px">📄 <a href="arbeitsblatt-maschinen-zuordnen.pdf">Arbeitsblatt zum Ausdrucken</a></p>`));
  }

  function sprachSchalter() {
    const an = sprachWunsch();
    const el = h(`<div class="card sprachkarte">
      <label class="schalter"><input type="checkbox" ${an ? "checked" : ""}><span></span></label>
      <div><b>🎙️ Sprachmodus</b> <span class="badge">neu</span>
        <div class="muted small">Die Fragen werden vorgelesen und du antwortest laut – ganz ohne Tippen. Beim ersten Mal lädt das Spiel Stimme und Spracherkennung (ca. 150 MB), danach geht es sofort.</div>
        <div class="stimmwahl" style="${an ? "" : "display:none"}">
          <label class="small">Stimme: <select>${Sprache.stimmen.map((x) => `<option value="${x.id}" ${x.id === Sprache.stimme() ? "selected" : ""}>${x.name} – ${x.info}</option>`).join("")}</select></label>
          <button class="chip probe">▶ Probe</button>
        </div>
        <div class="small status">${sprachFehler ? "⚠️ " + sprachFehler : an && Sprache.aktiv() ? "✓ bereit" : ""}</div></div>
    </div>`);
    const box = el.querySelector("input"), status = el.querySelector(".status");
    const wahl = el.querySelector(".stimmwahl"), auswahl = el.querySelector("select");
    const probe = () => Sprache.sprich("Hallo! So klinge ich. Welche Art von Maschine ist ein Mixer?");
    const laden = (p) => { status.textContent = `Lade Stimme … ${Math.round(p * 100)} %`; };
    // Probe: startet den Sprachmodus bei Bedarf (das Tippen erlaubt Mikrofon und Ton)
    el.querySelector(".probe").onclick = () => {
      (Sprache.aktiv() ? Promise.resolve() : Sprache.starten(laden))
        .then(() => { status.textContent = "✓ bereit"; return probe(); })
        .catch((e) => { status.textContent = "⚠️ " + e.message; });
    };
    auswahl.onchange = () => {
      const st = Sprache.stimmen.find((x) => x.id === auswahl.value);
      status.textContent = Sprache.aktiv() ? `Lade ${st.name} (${st.mb} MB) …` : "";
      Sprache.setzeStimme(auswahl.value, laden)
        .then(() => { if (Sprache.aktiv()) { status.textContent = "✓ bereit"; return probe(); } })
        .catch((e) => { status.textContent = "⚠️ " + e.message; });
    };
    box.onchange = () => {
      sprachFehler = "";
      setzeSprachWunsch(box.checked);
      wahl.style.display = box.checked ? "" : "none";
      if (!box.checked) { status.textContent = ""; return; }
      status.textContent = "Lade …";
      Sprache.starten((p) => { status.textContent = `Lade Stimme und Ohren … ${Math.round(p * 100)} %`; })
        .then(() => { status.textContent = "✓ bereit – wähle ein Spiel"; return Sprache.sprich("Hallo! Ich lese dir die Fragen vor. Wähle ein Spiel."); })
        .catch((e) => { box.checked = false; setzeSprachWunsch(false); status.textContent = "⚠️ " + (e.name === "NotAllowedError" ? "Das Mikrofon ist nicht erlaubt." : e.message); });
    };
    return el;
  }

  // ---------- Quiz ----------
  // voll: mit Hinweis und Antwortmöglichkeiten; sonst nur das Wort (die Möglichkeiten sind ja immer gleich)
  const frageText = (a, modus, voll = true) => modus.id === "richtigfalsch" ? (voll ? `${a.wort} Stimmt das?` : a.wort)
    : voll ? `${a.wort}. ${a.hinweis} ${ODER(a.optionen.map((o) => o.sprich || o.text))}?` : `${a.wort}?`;
  // Möglichkeiten beim ersten Mal und dann ab und zu vorlesen
  const vollVorlesen = (i) => i === 0 || Math.random() < 0.2;
  const optionName = (a, id) => { const o = a.optionen.find((x) => x.id === id); return o ? (o.sprich || o.text) : ""; };
  const rueckText = (a, modus, ok) => ok ? `Richtig! ${a.erklaerung}`
    : modus.id === "richtigfalsch" ? `Leider nicht. ${a.erklaerung}`
    : `Leider nicht. Richtig ist: ${optionName(a, a.richtig)}. ${a.erklaerung}`;

  function quiz(modus) {
    const aufgaben = waehle(modus.pool(), RUNDE);
    let i = 0, punkte = 0, beantwortet = 0, gemeldet = false, gesprochen = 0;
    let stimme = sprachAn();
    const t0 = new Date(), fehler = [];
    const melde = (abgebrochen) => {
      if (gemeldet || beantwortet === 0) return;
      gemeldet = true;
      Fortschritt.sitzung(SPIEL, {
        modus: modus.id, start: t0.toISOString(), dauer_s: Math.round((Date.now() - t0) / 1000),
        fragen: beantwortet, richtig: punkte, abgebrochen, fehler, sprache: gesprochen > 0,
      });
    };

    const zeige = () => {
      const meine = ++runde;
      const a = aufgaben[i];
      app.innerHTML = "";
      app.append(h(`<div class="leiste"><button class="chip" id="abbruch">✕</button><div class="progress"><div style="width:${(i / RUNDE) * 100}%"></div></div><span class="muted">${i + 1}/${RUNDE}</span></div>`));
      app.querySelector("#abbruch").onclick = () => { runde++; if (window.Sprache) Sprache.stopp(); melde(true); start(); };
      app.append(h(`<div class="card frage"><div class="gross">${a.symbol}</div><div class="wort" style="${a.klein ? "font-size:1.4rem" : ""}">${a.wort}</div><div class="hinweis">${a.hinweis}</div></div>`));
      const ant = h(`<div class="antworten"></div>`);
      const fb = h(`<div class="feedback"></div>`);
      const weiter = h(`<div style="text-align:center;margin-top:12px;display:none"><button class="primary">Weiter →</button></div>`);
      let fertig = false;
      const weiterGehen = () => { if (meine !== runde) return; runde++; i++; i < RUNDE ? zeige() : ende(); };

      const antworte = async (o, perSprache, gehoert) => {
        if (fertig) return;
        fertig = true;
        const ok = o.id === a.richtig;
        if (ok) punkte++; else fehler.push(a.key);
        beantwortet++;
        if (perSprache) gesprochen++;
        merke(a.key, ok);
        const b = [...ant.children][a.optionen.indexOf(o)];
        b.classList.add(ok ? "richtig" : "falsch");
        if (!ok) [...ant.children][a.optionen.findIndex((x) => x.id === a.richtig)].classList.add("richtig");
        fb.className = "feedback " + (ok ? "ok" : "nein");
        fb.innerHTML = `${gehoert ? `<div class="small muted">Du hast gesagt: „${gehoert.replace(/</g, "&lt;")}“</div>` : ""}<b>${ok ? "Richtig! 🎉" : "Leider nicht."}</b> ${a.erklaerung}`;
        weiter.style.display = "block";
        weiter.querySelector("button").focus();
        if (stimme) {
          // Rückmeldung vorlesen; redet das Kind dazwischen, geht es gleich weiter
          const r = await Sprache.hoere({ vorlesen: rueckText(a, modus, ok), warteSek: 0.4 });
          if (meine !== runde) return;
          if (r.text && STOPP.test(norm(r.text))) return;
          setTimeout(weiterGehen, r.unterbrochen ? 0 : 300);
        }
      };

      a.optionen.forEach((o, k) => {
        const b = h(`<button style="--farbe:${o.farbe}">${o.sym ? `<span class="sym">${o.sym}</span>` : ""}${o.text}</button>`);
        b.onclick = () => { if (stimme) Sprache.stopp(); antworte(o, false); };
        b.dataset.taste = String(k + 1);
        ant.append(b);
      });
      weiter.querySelector("button").onclick = () => { if (stimme) Sprache.stopp(); weiterGehen(); };

      if (stimme) {
        const leiste = sprachLeiste();
        leiste.querySelector(".leise").onclick = () => { stimme = false; runde++; Sprache.stopp(); leiste.remove(); };
        app.append(leiste, ant, fb, weiter);
        const voll = vollVorlesen(i);
        const ft = frageText(a, modus, voll);
        const schleife = async (vorlesen) => {
          // Frage zuerst erzeugen, dann Rückmeldungen und nächste Frage im Hintergrund
          Sprache.vorbereiten(ft);
          Sprache.vorbereiten(rueckText(a, modus, true));
          Sprache.vorbereiten(rueckText(a, modus, false));
          if (aufgaben[i + 1]) Sprache.vorbereiten(frageText(aufgaben[i + 1], modus, false));
          let unklar = 0, sage = vorlesen ? ft : null;
          while (!fertig && meine === runde) {
            const text = await frageUndHoere(meine, frageText(a, modus, true), leiste, sage);
            if (fertig || meine !== runde) return;
            if (text === null || text === "") return leiste.pausiere(() => schleife(true));
            let id = lokalErkennen(modus.id, a, text);
            if (!id) {
              const p = await pruefe({ frage: `${a.wort} – ${a.hinweis}`, loesung: a.loesung, antwort: text, optionen: a.optionen.map((o) => ({ id: o.id, text: o.sprich || o.text })) });
              if (meine !== runde || fertig) return;
              id = p && p.gewaehlt;
            }
            const o = a.optionen.find((x) => x.id === id);
            if (o) return antworte(o, true, text);
            unklar++;
            sage = unklar === 1 ? `Das habe ich nicht verstanden. Sag ${ODER(a.optionen.map((x) => x.sprich || x.text))}.`
              : `Nochmal: ${ODER(a.optionen.map((x) => x.sprich || x.text))}?`;
          }
        };
        schleife(true);
      } else {
        app.append(ant, fb, weiter, h(`<div class="kbd">Tipp: Zahlentasten 1–${a.optionen.length} zum Antworten, Enter für weiter</div>`));
      }
    };

    const ende = () => {
      runde++;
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
      if (stimme) Sprache.sprich(`${punkte} von ${RUNDE} richtig. ${punkte === RUNDE ? "Perfekt!" : punkte >= 7 ? "Sehr gut!" : "Weiter üben!"}`);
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
    let stimme = sprachAn();
    // Rechtschreib-Karte geht nicht mündlich
    const pool = stimme ? KARTEN.filter((k) => k.id !== "schreib") : KARTEN;
    // die zehn Karten aus den niedrigsten Fächern
    const stapel = mische(pool).sort((a, b) => fach(a) - fach(b)).slice(0, RUNDE);
    let i = 0, gewusstZahl = 0, gemeldet = false, gesprochen = 0;
    const t0 = new Date(), fehler = [];
    const melde = (abgebrochen) => {
      if (gemeldet || i === 0) return;
      gemeldet = true;
      Fortschritt.sitzung(SPIEL, {
        modus: "karten", start: t0.toISOString(), dauer_s: Math.round((Date.now() - t0) / 1000),
        fragen: i, richtig: gewusstZahl, abgebrochen, fehler, sprache: gesprochen > 0,
      });
    };
    const zeige = () => {
      const meine = ++runde;
      const k = stapel[i];
      let umgedreht = false, bewertet = false;
      app.innerHTML = "";
      app.append(h(`<div class="leiste"><button class="chip" id="abbruch">✕</button><div class="progress"><div style="width:${(i / stapel.length) * 100}%"></div></div><span class="muted">${i + 1}/${stapel.length}</span></div>`));
      app.querySelector("#abbruch").onclick = () => { runde++; if (window.Sprache) Sprache.stopp(); melde(true); start(); };
      const karte = h(`<div class="card flip"><div class="seite">Frage · Fach ${fach(k)}</div><div class="text">${k.f}</div><div class="muted small" style="margin-top:12px">${stimme ? "Sag deine Antwort laut" : "Erst laut antworten – dann tippen zum Umdrehen"}</div></div>`);
      const knoepfe = h(`<div class="chips" style="justify-content:center;margin-top:12px;visibility:hidden"><button id="nein">😕 Wusste ich nicht</button><button class="primary" id="ja">😀 Gewusst!</button></div>`);
      const urteilBox = h(`<div class="feedback"></div>`);
      const umdrehen = (zusatz) => {
        umgedreht = true;
        karte.innerHTML = `<div class="seite">Antwort</div><div class="text">${k.a}</div>${zusatz || ""}`;
        knoepfe.style.visibility = "visible";
      };
      karte.onclick = () => { if (!umgedreht) { if (stimme) Sprache.stopp(); umdrehen(); } };
      // gewusst: true = ein Fach weiter, false = zurück in Fach 1, null = bleibt (teilweise)
      const bewerte = (gewusst, perSprache) => {
        if (bewertet) return;
        bewertet = true;
        runde++;
        const st = stand();
        if (gewusst !== null) st.faecher[k.id] = gewusst ? Math.min(5, fach(k) + 1) : 1;
        else st.faecher[k.id] = fach(k);
        s.faecher[k.id] = st.faecher[k.id];
        Fortschritt.speichern(SPIEL, st);
        if (gewusst) gewusstZahl++; else fehler.push("karte:" + k.f);
        if (perSprache) gesprochen++;
        i++;
        if (i < stapel.length) zeige(); else { melde(false); kartenEnde(stimme); }
      };
      knoepfe.querySelector("#ja").onclick = () => { if (stimme) Sprache.stopp(); bewerte(true); };
      knoepfe.querySelector("#nein").onclick = () => { if (stimme) Sprache.stopp(); bewerte(false); };

      if (!stimme) {
        app.append(karte, knoepfe, faecherAnzeige(), h(`<div class="kbd">Leertaste: umdrehen · → gewusst · ← nicht gewusst</div>`));
        return;
      }
      const leiste = sprachLeiste();
      leiste.querySelector(".leise").onclick = () => { stimme = false; runde++; Sprache.stopp(); leiste.remove(); };
      app.append(leiste, karte, urteilBox, knoepfe, faecherAnzeige());
      // Selbstbewertung per Sprache (ohne Server oder wenn nichts zu prüfen war)
      const selbst = async (einleitung) => {
        umdrehen();
        let sage = `${einleitung}Die Antwort ist: ${k.a}. Hast du es gewusst? Sag ja oder nein.`;
        while (meine === runde && !bewertet) {
          const r = await frageUndHoere(meine, "Hast du es gewusst? Sag ja oder nein.", leiste, sage);
          if (meine !== runde || bewertet) return;
          if (!r) return leiste.pausiere(() => selbst(""));
          const t = norm(r);
          if (NEIN.test(t) || WEISS_NICHT.test(t) || / nicht gewusst /.test(t)) return bewerte(false, true);
          if (JA.test(t) || / gewusst /.test(t)) return bewerte(true, true);
          sage = "Sag einfach ja oder nein.";
        }
      };
      const schleife = async () => {
        Sprache.vorbereiten(k.f);
        if (stapel[i + 1]) Sprache.vorbereiten(stapel[i + 1].f);
        let unklar = 0, sage = k.f;
        while (meine === runde && !umgedreht) {
          const text = await frageUndHoere(meine, k.f, leiste, sage);
          sage = null;
          if (meine !== runde || umgedreht) return;
          if (text === null || text === "") return leiste.pausiere(schleife);
          if (WEISS_NICHT.test(norm(text))) {
            umdrehen();
            await Sprache.sprich("Kein Problem. Die Antwort ist: " + k.a);
            if (meine === runde) bewerte(false, true);
            return;
          }
          const p = await pruefe({ frage: k.f, loesung: k.a, antwort: text });
          if (meine !== runde || umgedreht) return;
          if (!p) return selbst(""); // keine Prüfung möglich -> Kind bewertet selbst
          if (p.urteil === "unklar" && unklar++ < 2) { sage = p.rueckmeldung || "Sag es bitte nochmal."; continue; }
          const ok = p.urteil === "richtig";
          urteilBox.className = "feedback " + (ok ? "ok" : "nein");
          urteilBox.innerHTML = `<div class="small muted">Du hast gesagt: „${text.replace(/</g, "&lt;")}“</div><b>${{ richtig: "Richtig! 🎉", teilweise: "Teilweise.", falsch: "Leider nicht.", unklar: "Nicht verstanden." }[p.urteil] || ""}</b> ${p.rueckmeldung}`;
          umdrehen();
          knoepfe.style.visibility = "hidden";
          const r = await Sprache.hoere({ vorlesen: p.rueckmeldung, warteSek: 0.4 });
          if (meine !== runde || (r.text && STOPP.test(norm(r.text)))) return;
          if (!r.unterbrochen) await new Promise((x) => setTimeout(x, 300));
          if (meine === runde) bewerte(ok ? true : p.urteil === "teilweise" ? null : false, true);
          return;
        }
      };
      schleife();
    };
    zeige();
  }

  function faecherAnzeige() {
    const f = stand().faecher;
    const n = [1, 2, 3, 4, 5].map((x) => KARTEN.filter((k) => (f[k.id] || 1) === x).length);
    return h(`<div class="faecher">${n.map((c, x) => `<div>Fach ${x + 1}<b>${c}</b></div>`).join("")}</div>`);
  }

  function kartenEnde(stimme) {
    runde++;
    app.innerHTML = "";
    if (stimme) Sprache.sprich("Runde geschafft!");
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
