// Englisch-Vokabeln – Spiel-Logik. Daten: vokabeln.js (window.ENGLISCH).
// Tippen: vier Antworten zur Wahl. Sprachmodus: Frage wird vorgelesen (englische Wörter mit
// englischer Stimme, im Text als «…» markiert), das Kind antwortet laut. Eindeutige Antworten
// prüft das Spiel selbst, sonst Haiku auf dem Server (fach "englisch").
(function () {
  const D = window.ENGLISCH;
  const SPIEL = "englisch";
  const RUNDE = 10;
  const app = document.getElementById("app");
  const { norm, aehnlich, ODER, WEISS_NICHT } = SprachSpiel;

  // ---------- Hilfen ----------
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const mische = (xs) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const stand = () => { const s = Fortschritt.laden(SPIEL); s.sterne ||= {}; s.items ||= {}; return s; };
  const sternText = (n) => "★".repeat(n) + "☆".repeat(3 - n);
  const sterneFuer = (p) => (p >= RUNDE ? 3 : p >= RUNDE - 2 ? 2 : p >= RUNDE - 4 ? 1 : 0);
  // "(to) bend down" -> "bend down"; "Love, …" -> "Love"
  const kern = (en) => en.replace(/^\(to\)\s*/, "").replace(/[,…]+\s*$/, "").replace(/\s*…$/, "").trim();
  const mitTo = (w) => (/^\(to\)/.test(w.en) ? "to " + kern(w.en) : kern(w.en));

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
  // drei falsche Antworten aus demselben Pool (keine doppelten Texte)
  const ablenker = (richtig, alle, n = 3) => mische(alle.filter((x) => norm(x) !== norm(richtig))).filter((x, i, a) => a.findIndex((y) => norm(y) === norm(x)) === i).slice(0, n);

  // ---------- Aufgaben ----------
  // Jede Aufgabe: key, zeige (groß), hinweis, frage (vorlesen kurz/voll), optionen [{id,text}], richtig (id),
  // passt(text) -> bool (lokale Prüfung gesprochener Antworten), sprache (der Antwort), loesung, rueck(ok)
  const poolDeEn = () => D.woerter.map((w) => {
    const en = kern(w.en), alle = [en, ...(w.alt || [])];
    const opts = mische([en, ...ablenker(en, D.woerter.map((x) => kern(x.en)))]);
    return {
      key: "vok:" + en, zeige: w.de[0], klein: w.de[0].length > 16, hinweis: "Wie heißt das auf Englisch?",
      frage: (voll) => voll ? `${w.de[0]}. Wie heißt das auf Englisch?` : `${w.de[0]}?`,
      optionen: opts.map((t) => ({ id: t, text: t, en: true })), richtig: en, sprache: "en",
      passt: (t) => alle.some((x) => aehnlich(t.replace(/^\s*to\s+/i, ""), x) || norm(t).includes(norm(x))),
      loesung: `${mitTo(w)} (${w.de.join(", ")})`,
      rueck: (ok) => ok ? `Richtig! «${mitTo(w)}». «${w.satz}»` : `Leider nicht. ${w.de[0]} heißt «${mitTo(w)}». «${w.satz}»`,
      erklaerung: `<b>${esc(mitTo(w))}</b> = ${esc(w.de.join(", "))}<br><i>${esc(w.satz)}</i>`,
    };
  });

  const poolEnDe = () => D.woerter.map((w) => {
    const en = kern(w.en), de = w.de[0];
    const opts = mische([de, ...ablenker(de, D.woerter.map((x) => x.de[0]))]);
    return {
      key: "vok:" + en, zeige: mitTo(w), klein: en.length > 16, hinweis: "Was heißt das auf Deutsch?", zeigeEn: true,
      frage: (voll) => voll ? `«${mitTo(w)}». Was heißt das auf Deutsch?` : `«${mitTo(w)}»?`,
      optionen: opts.map((t) => ({ id: t, text: t })), richtig: de, sprache: "de",
      passt: (t) => w.de.some((x) => aehnlich(t, x) || norm(t).includes(norm(x))),
      loesung: `${w.de.join(", ")} (englisch: ${mitTo(w)})`,
      rueck: (ok) => ok ? `Richtig! «${mitTo(w)}» heißt ${w.de.join(" oder ")}.` : `Leider nicht. «${mitTo(w)}» heißt ${w.de.join(" oder ")}.`,
      erklaerung: `<b>${esc(mitTo(w))}</b> = ${esc(w.de.join(", "))}<br><i>${esc(w.satz)}</i>`,
    };
  });

  const poolVerben = () => D.verben.map((v) => {
    const falsch = [v.en.split(" ")[0].replace(/e$/, "") + "ed" + (v.en.includes(" ") ? " " + v.en.split(" ").slice(1).join(" ") : ""), ...D.verben.map((x) => x.past)];
    const opts = mische([v.past, ...ablenker(v.past, falsch)]);
    return {
      key: "verb:" + v.en, zeige: v.en, klein: false, hinweis: `${v.de} – simple past?`, zeigeEn: true,
      frage: (voll) => voll ? `«${v.en}». Wie heißt das simple past?` : `«${v.en}»?`,
      optionen: opts.map((t) => ({ id: t, text: t, en: true })), richtig: v.past, sprache: "en",
      passt: (t) => [v.past, ...v.alt].some((x) => aehnlich(t, x) || norm(t).endsWith(norm(x))),
      loesung: `${v.past}${v.alt.length ? " / " + v.alt.join(" / ") : ""} (${v.en} – ${v.past} – ${v.de})`,
      rueck: (ok) => ok ? `Richtig! «${v.en} – ${v.past}».` : `Leider nicht. «${v.en} – ${v.past}». ${v.de}.`,
      erklaerung: `<b>${esc(v.en)} → ${esc(v.past)}</b>${v.alt.length ? " / " + esc(v.alt.join(" / ")) : ""} · ${esc(v.de)}`,
    };
  });

  const MODI = [
    { id: "de-en", emoji: "🇩🇪➜🇬🇧", titel: "Deutsch → Englisch", text: "Wie heißt das auf Englisch?", pool: poolDeEn },
    { id: "en-de", emoji: "🇬🇧➜🇩🇪", titel: "Englisch → Deutsch", text: "Hören und übersetzen.", pool: poolEnDe },
    { id: "verben", emoji: "⏪", titel: "Unregelmäßige Verben", text: "go → went, see → saw …", pool: poolVerben },
  ];

  // ---------- Sprachmodus ----------
  let runde = 0;
  const sprachAn = () => SprachSpiel.an(() => start());

  // ---------- Startseite ----------
  function start() {
    runde++;
    if (window.Sprache) Sprache.stopp();
    const s = stand();
    app.innerHTML = "";
    app.append(h(`<p class="muted">${esc(D.unit)} · ${D.woerter.length} Wörter und ${D.verben.length} unregelmäßige Verben</p>`));
    const modi = h(`<div class="modi"></div>`);
    MODI.forEach((m) => {
      const b = h(`<button class="card modus"><span class="emoji">${m.emoji}</span><b>${m.titel}</b><span class="muted">${m.text}</span><div style="margin-top:6px"><span class="stars">${sternText(s.sterne[m.id] || 0)}</span></div></button>`);
      b.onclick = () => quiz(m);
      modi.append(b);
    });
    app.append(modi);
    const tp = Tutor.param();
    const empf = tp.modus ? MODI.findIndex((m) => m.id === tp.modus) : -1;
    if (empf >= 0) {
      modi.children[empf].classList.add("empfohlen");
      if (tp.wiederholen) Tutor.faellig("englisch:" + tp.modus).then((set) => {
        if (!set.size || !app.contains(modi)) return;
        const m = MODI[empf];
        const banner = h(`<div class="card wiederholbanner"><span style="font-size:1.6rem">🔁</span><div style="flex:1"><b>Wiederholen: ${m.titel}</b><div class="muted small">${set.size} Wörter sind wieder dran – die kommen zuerst.</div></div><button class="primary">Los geht's</button></div>`);
        banner.querySelector("button").onclick = () => quiz(m, set);
        modi.before(banner);
      });
    }
    app.append(SprachSpiel.schalter({ englisch: true, probe: "Hallo! Ich frage dich Vokabeln ab.", probeEn: "«Hello! Let's practise some English words.»" }));
    const schwer = Object.entries(s.items).filter(([, v]) => v.f > v.r).map(([k]) => k.split(":").slice(1).join(":")).slice(0, 12);
    if (schwer.length) app.append(h(`<div class="card tipp small"><b>Diese Wörter üben wir noch</b><p class="muted" style="margin:.4em 0 0">${schwer.map(esc).join(" · ")}</p></div>`));
  }

  // ---------- Quiz ----------
  function quiz(modus, nur) {
    const pool = modus.pool();
    const vorne = nur ? pool.filter((a) => nur.has(a.key)) : [];
    const aufgaben = mische(vorne).slice(0, RUNDE);
    if (aufgaben.length < RUNDE) aufgaben.push(...waehle(pool.filter((a) => !aufgaben.includes(a)), RUNDE - aufgaben.length));
    let i = 0, punkte = 0, beantwortet = 0, gemeldet = false, gesprochen = 0;
    let stimme = sprachAn();
    if (stimme) Sprache.ladeSprache("en").catch(() => {}); // englische Stimme schon mal laden
    const t0 = new Date(), fehler = [], antworten = [];
    const melde = (abgebrochen) => {
      if (gemeldet || beantwortet === 0) return;
      gemeldet = true;
      Fortschritt.sitzung(SPIEL, {
        modus: modus.id, start: t0.toISOString(), dauer_s: Math.round((Date.now() - t0) / 1000),
        fragen: beantwortet, richtig: punkte, abgebrochen, fehler, sprache: gesprochen > 0, antworten,
      });
    };

    const zeige = () => {
      const meine = ++runde;
      const aktiv = () => meine === runde;
      const a = aufgaben[i];
      app.innerHTML = "";
      app.append(h(`<div class="leiste"><button class="chip" id="abbruch">✕</button><div class="progress"><div style="width:${(i / RUNDE) * 100}%"></div></div><span class="muted">${i + 1}/${RUNDE}</span></div>`));
      app.querySelector("#abbruch").onclick = () => { runde++; if (window.Sprache) Sprache.stopp(); melde(true); start(); };
      const karte = h(`<div class="card frage"><div class="wort" lang="${a.zeigeEn ? "en" : "de"}" style="${a.klein ? "font-size:1.4rem" : "font-size:2rem"}">${esc(a.zeige)}</div><div class="hinweis">${esc(a.hinweis)}</div></div>`);
      if (a.zeigeEn && stimme) { const b = h(`<button class="chip" style="margin-top:8px">🔊 nochmal hören</button>`); b.onclick = () => Sprache.sprich(`«${a.zeige}»`); karte.append(b); }
      app.append(karte);
      const ant = h(`<div class="antworten"></div>`);
      const fb = h(`<div class="feedback"></div>`);
      const weiter = h(`<div style="text-align:center;margin-top:12px;display:none"><button class="primary">Weiter →</button></div>`);
      let fertig = false;
      const weiterGehen = () => { if (!aktiv()) return; runde++; i++; i < RUNDE ? zeige() : ende(); };

      const antworte = async (id, perSprache, gehoert) => {
        if (fertig) return;
        fertig = true;
        const ok = id === a.richtig;
        if (ok) punkte++; else fehler.push(a.key);
        antworten.push({ k: a.key, ok, q: perSprache ? "sprache" : "tippen" });
        beantwortet++;
        if (perSprache) gesprochen++;
        merke(a.key, ok);
        [...ant.children].forEach((b) => {
          if (b.dataset.id === a.richtig) b.classList.add("richtig");
          else if (b.dataset.id === id) b.classList.add("falsch");
        });
        fb.className = "feedback " + (ok ? "ok" : "nein");
        fb.innerHTML = `${gehoert ? `<div class="small muted">Du hast gesagt: „${esc(gehoert)}“</div>` : ""}<b>${ok ? "Richtig! 🎉" : "Leider nicht."}</b> ${a.erklaerung}`;
        weiter.style.display = "block";
        weiter.querySelector("button").focus();
        if (stimme) {
          const r = await Sprache.hoere({ vorlesen: a.rueck(ok), warteSek: 0.4 });
          if (!aktiv() || (r.text && SprachSpiel.STOPP.test(norm(r.text)))) return;
          setTimeout(weiterGehen, r.unterbrochen ? 0 : 300);
        }
      };

      a.optionen.forEach((o, k) => {
        const b = h(`<button lang="${o.en ? "en" : "de"}">${esc(o.text)}</button>`);
        b.dataset.id = o.id; b.dataset.taste = String(k + 1);
        b.onclick = () => { if (stimme) Sprache.stopp(); antworte(o.id, false); };
        ant.append(b);
      });
      weiter.querySelector("button").onclick = () => { if (stimme) Sprache.stopp(); weiterGehen(); };

      if (!stimme) {
        app.append(ant, fb, weiter, h(`<div class="kbd">Tipp: Zahlentasten 1–4 zum Antworten, Enter für weiter</div>`));
        return;
      }
      const leiste = SprachSpiel.leiste();
      leiste.querySelector(".leise").onclick = () => { stimme = false; runde++; Sprache.stopp(); leiste.remove(); };
      app.append(leiste, ant, fb, weiter);
      const voll = i === 0 || Math.random() < 0.2;
      const schleife = async (vorlesen) => {
        Sprache.vorbereiten(a.frage(voll));
        Sprache.vorbereiten(a.rueck(true));
        Sprache.vorbereiten(a.rueck(false));
        if (aufgaben[i + 1]) Sprache.vorbereiten(aufgaben[i + 1].frage(false));
        let unklar = 0, sage = vorlesen ? a.frage(voll) : null;
        while (!fertig && aktiv()) {
          const text = await SprachSpiel.frageUndHoere(aktiv, a.frage(true), leiste, sage, { sprache: a.sprache });
          sage = null;
          if (fertig || !aktiv()) return;
          if (text === null || text === "") return leiste.pausiere(() => schleife(true));
          if (WEISS_NICHT.test(norm(text))) return antworte("", true, text);
          if (a.passt(text)) return antworte(a.richtig, true, text);
          // gesagt wurde eine der falschen Möglichkeiten?
          // sonst: die klanglich nächste der vier Möglichkeiten (kurze Wörter werden oft verhört)
          const naechste = SprachSpiel.aehnlichste(text, a.optionen.map((o) => o.text));
          if (naechste) return antworte(a.optionen[naechste.i].id, true, text);
          const p = await SprachSpiel.pruefe({ fach: "englisch", frage: `${a.zeige} – ${a.hinweis}`, loesung: a.loesung, antwort: text });
          if (fertig || !aktiv()) return;
          if (!p) return antworte("", true, text); // keine Prüfung möglich: klar verstanden, passt nicht -> falsch
          if (p.urteil === "richtig") return antworte(a.richtig, true, text);
          if (p && (p.urteil === "falsch" || p.urteil === "teilweise")) return antworte("", true, text);
          // unklar: nachfragen, beim dritten Mal als falsch werten
          if (++unklar >= 3) return antworte("", true, text);
          sage = p && p.rueckmeldung ? p.rueckmeldung : unklar === 1 ? "Das habe ich nicht verstanden. Sag es bitte nochmal." : "Nochmal, bitte.";
        }
      };
      schleife(true);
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
        <p class="muted">${punkte === RUNDE ? "Perfect! 🎉" : punkte >= 7 ? "Very good! Noch eine Runde für alle drei Sterne?" : "Practice makes perfect – schwierige Wörter kommen öfter dran."}${neu ? "<br><b>Neuer Rekord!</b>" : ""}</p>
        <div class="chips" style="justify-content:center;margin-top:12px"><button class="primary" id="nochmal">Nochmal</button><button id="menue">Zur Übersicht</button></div>
      </div>`);
      app.append(e);
      e.querySelector("#nochmal").onclick = () => quiz(modus);
      e.querySelector("#menue").onclick = start;
      if (stimme) Sprache.sprich(`${punkte} von ${RUNDE} richtig. ${punkte === RUNDE ? "«Perfect!»" : punkte >= 7 ? "«Very good!»" : "Weiter üben!"}`);
    };
    zeige();
  }

  // ---------- Tastatur ----------
  document.addEventListener("keydown", (ev) => {
    if (/^[1-9]$/.test(ev.key)) { const b = app.querySelector(`.antworten button[data-taste="${ev.key}"]`); if (b) b.click(); }
    else if (ev.key === "Enter") {
      const b = app.querySelector(".primary");
      if (b && b.offsetParent) { ev.preventDefault(); b.click(); }
    }
  });

  const holen = () => Fortschritt.sync(SPIEL, () => { if (app.querySelector(".modi")) start(); });
  Fortschritt.spielerWahl(document.getElementById("spieler"), () => { start(); holen(); });
  start();
  holen();
})();
