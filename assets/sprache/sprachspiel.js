// Gemeinsame Bausteine für den Sprachmodus der Spiele (Maschinen, Englisch, …).
// Setzt sprache.js (window.Sprache) und fortschritt.js (window.Fortschritt) voraus.
//
//   SprachSpiel.an(onFehler)          – Sprachmodus gewünscht? startet die Modelle bei Bedarf (im Tipp-Handler aufrufen)
//   SprachSpiel.schalter({...})       – Karte mit Schalter, Stimmwahl und Probe für die Übersichtsseite
//   SprachSpiel.leiste()              – Anzeige „Ich lese vor / Ich höre zu / Moment …“ mit Pause-Knopf
//   SprachSpiel.frageUndHoere(aktiv, frageText, leiste, vorlesen, {sprache})
//                                     – liest vor, hört (auch dazwischen) zu; -> Text | "" (Pause) | null (abgebrochen)
//   SprachSpiel.pruefe(daten)         – Haiku-Prüfung über den Server, mit Zeitmessung
//   SprachSpiel.norm, ODER, aehnlich, JA, NEIN, WEISS_NICHT, NOCHMAL, STOPP
(function () {
  const KEY = "muj:sprache";
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const wunsch = () => { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } };
  const setzeWunsch = (an) => { try { an ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY); } catch (e) {} };
  const verfuegbar = () => !!window.Sprache && !!navigator.mediaDevices && !!window.AudioWorkletNode;

  const norm = (t) => " " + String(t || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim() + " ";
  const ODER = (xs) => xs.length > 1 ? xs.slice(0, -1).join(", ") + " oder " + xs[xs.length - 1] : xs.join("");
  // Tippfehler-/Hörfehler-tolerant: Editierabstand relativ zur Länge
  function abstand(a, b) {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let vor = d[0]; d[0] = i;
      for (let j = 1; j <= b.length; j++) { const tmp = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, vor + (a[i - 1] === b[j - 1] ? 0 : 1)); vor = tmp; }
    }
    return d[b.length];
  }
  const aehnlich = (a, b) => { a = norm(a).trim(); b = norm(b).trim(); if (!a || !b) return false; if (a === b) return true; const n = Math.max(a.length, b.length); return n >= 5 && abstand(a, b) <= (n >= 9 ? 2 : 1); };

  // Klangähnlichste Möglichkeit (für kurze Wörter, die die Erkennung verhört: "torch" -> "George").
  // Vergleicht grob lautlich; liefert die Möglichkeit nur, wenn sie klar vorn liegt.
  const laut = (t) => norm(t).replace(/\s+/g, "").replace(/sch/g, "s").replace(/ch/g, "k").replace(/ph/g, "f").replace(/th/g, "t")
    .replace(/ck/g, "k").replace(/qu/g, "kw").replace(/[cq]/g, "k").replace(/v/g, "f").replace(/w/g, "v").replace(/z/g, "s").replace(/x/g, "ks")
    .replace(/y/g, "i").replace(/ee|ea|ie/g, "i").replace(/oo|ou/g, "u").replace(/ae/g, "e").replace(/oe/g, "o").replace(/ue/g, "u").replace(/h/g, "").replace(/(.)\1+/g, "$1");
  function aehnlichste(text, moeglichkeiten) {
    const g = laut(text);
    if (!g) return null;
    const wert = (m) => { const l = laut(m); return 1 - abstand(g, l) / Math.max(g.length, l.length, 1); };
    const r = moeglichkeiten.map((m, i) => ({ i, m, w: wert(m) })).sort((x, y) => y.w - x.w);
    return r[0] && r[0].w >= 0.45 && (!r[1] || r[0].w - r[1].w >= 0.15) ? r[0] : null;
  }

  const NEIN = / (stimmt nicht|stimmt gar nicht|nicht richtig|nicht korrekt|falsch|nein|noe|quatsch|no) /;
  const JA = / (stimmt|ja|jo|richtig|korrekt|genau|wahr|jawohl|yes) /;
  const WEISS_NICHT = / (weiss (ich )?nicht|keine ahnung|ich weiss es nicht|kein plan|i don ?t know|no idea) /;
  const NOCHMAL = /^ ?(nochmal|noch mal|wiederhol|wie bitte|was|hae|again|pardon)/;
  const STOPP = / (stopp|stop|aufhoeren|hoer auf|pause|ende) $/;

  let fehler = "";
  function an(onFehler) {
    if (!wunsch() || !verfuegbar()) return false;
    const lade = (p) => {
      const el = document.querySelector(".stimme");
      if (el && el.dataset.z === "laedt") el.querySelector(".was").textContent = `Lade Stimme und Ohren … ${Math.round(p * 100)} %`;
    };
    if (!Sprache.aktiv()) Sprache.starten(lade).catch((e) => { fehler = e.message; setzeWunsch(false); onFehler && onFehler(e); });
    return true;
  }

  function leiste() {
    const el = h(`<div class="stimme"><span class="punkt"></span><span class="was">Sprachmodus lädt …</span><span class="pegel"><i></i></span><button class="chip wieder" style="display:none">🎙️ Weiter zuhören</button><button class="chip leise" title="Sprachmodus für diese Runde aus">🔇</button></div>`);
    const was = el.querySelector(".was"), pegel = el.querySelector(".pegel i");
    const TEXT = { laedt: "Lade Stimme und Ohren …", spricht: "🔊 Ich lese vor … du kannst jederzeit antworten", hoert: "🎙️ Ich höre zu – sag deine Antwort", denkt: "💭 Moment …", bereit: "" };
    Sprache.onZustand = (z, p) => {
      el.dataset.z = z;
      if (TEXT[z] !== undefined) was.textContent = TEXT[z];
      pegel.style.width = z === "hoert" ? Math.round((p || 0) * 100) + "%" : "0";
    };
    el.zeigeGehoert = (t) => { was.textContent = t ? `Du: „${t}“` : "Nichts gehört"; };
    el.pausiere = (weiter) => {
      el.dataset.z = "pause";
      was.textContent = "Pause – tippe, um weiterzumachen";
      const b = el.querySelector(".wieder");
      b.style.display = "";
      b.onclick = () => { b.style.display = "none"; weiter(); };
    };
    return el;
  }

  async function frageUndHoere(aktiv, frageText, leisteEl, vorlesen = null, { sprache = "de" } = {}) {
    let still = 0, nochmal = 0, sage = vorlesen;
    while (aktiv()) {
      const r = await Sprache.hoere({ vorlesen: sage, sprache });
      sage = null;
      if (!aktiv() || r.abgebrochen) return null;
      leisteEl.zeigeGehoert(r.text);
      const t = norm(r.text || "");
      if (r.text && STOPP.test(t)) { await Sprache.sprich("Okay, Pause."); return null; }
      if (r.text && NOCHMAL.test(t) && t.split(" ").length <= 4 && nochmal++ < 3) { sage = frageText; continue; }
      if (r.text) return r.text;
      if (++still >= 3) { await Sprache.sprich("Ich mache eine Pause. Tippe auf weiter zuhören, wenn du so weit bist."); return ""; }
      sage = still === 1 ? "Ich habe nichts gehört. Sag es bitte nochmal." : frageText;
    }
    return null;
  }

  async function pruefe(daten) {
    const t0 = performance.now();
    const p = await Fortschritt.pruefe(daten);
    Sprache.messung.pruefenMs = Math.round(performance.now() - t0) + (p ? "" : " (keine Prüfung)");
    return p;
  }

  // Karte für die Übersichtsseite: Schalter, Stimmwahl (Deutsch, optional Englisch), Probe
  function schalter({ probe = "Hallo! So klinge ich.", probeEn = "«Hello! This is how I sound.»", englisch = false } = {}) {
    if (!verfuegbar()) return document.createComment("kein Sprachmodus");
    const istAn = wunsch();
    const el = h(`<div class="card sprachkarte">
      <label class="schalter"><input type="checkbox" ${istAn ? "checked" : ""}><span></span></label>
      <div><b>🎙️ Sprachmodus</b> <span class="badge">neu</span>
        <div class="muted small">Die Fragen werden vorgelesen und du antwortest laut – ganz ohne Tippen. Du kannst jederzeit dazwischenreden. Beim ersten Mal lädt das Spiel Stimme und Spracherkennung (ca. 150 MB), danach geht es sofort.</div>
        <div class="stimmwahl" style="${istAn ? "" : "display:none"}">
          <label class="small">Stimme: <select class="de"></select></label> <button class="chip probe" data-lang="de">▶ Probe</button>
          ${englisch ? `<label class="small">Englisch: <select class="en"></select></label> <button class="chip probe" data-lang="en">▶ Probe</button>
          <label class="small">Englisch vorlesen: <select class="tempo">
            <option value="doppelt">erst langsam, dann normal</option><option value="normal">einmal normal</option><option value="langsam">einmal langsam</option></select></label>` : ""}
        </div>
        <div class="small status">${fehler ? "⚠️ " + fehler : istAn && Sprache.aktiv() ? "✓ bereit" : ""}</div></div>
    </div>`);
    const box = el.querySelector("input"), status = el.querySelector(".status"), wahl = el.querySelector(".stimmwahl");
    const laden = (p) => { status.textContent = `Lade Stimme … ${Math.round(p * 100)} %`; };
    const fuelle = () => {
      const opt = (liste, akt) => liste.map((x) => `<option value="${x.id}" ${x.id === akt ? "selected" : ""}>${x.name} – ${x.info}</option>`).join("");
      el.querySelector("select.de").innerHTML = opt(Sprache.stimmen, Sprache.stimme());
      if (englisch) el.querySelector("select.en").innerHTML = opt(Sprache.stimmenEn, Sprache.stimmeEn());
    };
    fuelle();
    Sprache.stimmenBereit.then(fuelle); // Gerätestimmen kommen manchmal später
    const sagProbe = (lang) => Sprache.sprich(lang === "en" ? probeEn : probe);
    el.querySelectorAll(".probe").forEach((b) => {
      b.onclick = () => {
        (Sprache.aktiv() ? Promise.resolve() : Sprache.starten(laden))
          .then(() => { status.textContent = "✓ bereit"; return sagProbe(b.dataset.lang); })
          .catch((e) => { status.textContent = "⚠️ " + e.message; });
      };
    });
    const tempoSel = el.querySelector("select.tempo");
    if (tempoSel) {
      tempoSel.value = Sprache.englischTempo();
      tempoSel.onchange = () => { Sprache.setzeEnglischTempo(tempoSel.value); if (Sprache.aktiv()) sagProbe("en"); };
    }
    el.querySelectorAll("select.de, select.en").forEach((sel) => {
      sel.onchange = () => {
        const lang = sel.classList.contains("en") ? "en" : "de";
        const st = (lang === "en" ? Sprache.stimmenEn : Sprache.stimmen).find((x) => x.id === sel.value);
        status.textContent = Sprache.aktiv() && st.mb ? `Lade ${st.name} (${st.mb} MB) …` : "";
        Sprache.setzeStimme(sel.value, laden, lang)
          .then(() => { if (Sprache.aktiv()) { status.textContent = "✓ bereit"; return sagProbe(lang); } })
          .catch((e) => { status.textContent = "⚠️ " + e.message; });
      };
    });
    box.onchange = () => {
      fehler = "";
      setzeWunsch(box.checked);
      wahl.style.display = box.checked ? "" : "none";
      if (!box.checked) { status.textContent = ""; return; }
      status.textContent = "Lade …";
      Sprache.starten((p) => { status.textContent = `Lade Stimme und Ohren … ${Math.round(p * 100)} %`; })
        .then(() => { status.textContent = "✓ bereit – wähle ein Spiel"; return Sprache.sprich("Hallo! Ich lese dir die Fragen vor. Wähle ein Spiel."); })
        .catch((e) => { box.checked = false; setzeWunsch(false); status.textContent = "⚠️ " + (e.name === "NotAllowedError" ? "Das Mikrofon ist nicht erlaubt." : e.message); });
    };
    return el;
  }

  // Knopf oben rechts: Sprache an/aus (ersetzt die Sprachmodus-Kachel)
  function knopf() {
    if (!verfuegbar()) return;
    const leiste = document.querySelector(".topbar");
    if (!leiste || leiste.querySelector(".sprachknopf")) return;
    const b = h(`<button class="chip sprachknopf"></button>`);
    const zeige = (text) => {
      const an = wunsch();
      b.textContent = text || (an ? "🔊 Sprache an" : "🔇 Sprache aus");
      b.setAttribute("aria-pressed", String(an));
      document.body.classList.toggle("sprache-aus", !an);
    };
    b.onclick = () => {
      const an = !wunsch();
      setzeWunsch(an);
      Sprache.stumm = !an;
      if (!an) { Sprache.stopp(); return zeige(); }
      zeige("🔊 lädt …");
      Sprache.starten((p) => zeige(`🔊 lädt … ${Math.round(p * 100)} %`))
        .then(() => { zeige(); Sprache.sprich("Sprache ist an."); })
        .catch((e) => { setzeWunsch(false); zeige(e.name === "NotAllowedError" ? "🎙️ Mikrofon nicht erlaubt" : "⚠️ Sprache geht nicht"); setTimeout(() => zeige(), 4000); });
    };
    Sprache.stumm = !wunsch();
    zeige();
    // rechts neben die Spielerwahl
    const spieler = leiste.querySelector("#spieler");
    if (spieler) spieler.before(b); else leiste.append(b);
  }

  window.SprachSpiel = { an, schalter, knopf, leiste, frageUndHoere, pruefe, norm, ODER, aehnlich, aehnlichste, JA, NEIN, WEISS_NICHT, NOCHMAL, STOPP, verfuegbar };
})();
