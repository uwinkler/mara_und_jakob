// Sprachmodus: Vorlesen (Piper, im Browser) und Zuhören (Whisper, im Browser).
// Alles läuft auf dem Gerät; nur die Bewertung freier Antworten geht an den Server
// (Fortschritt.pruefe). Modelle werden beim ersten Mal geladen und dann vom Browser gecacht.
//
//   await Sprache.starten(onFortschritt)  – nach einem Tippen aufrufen (iOS verlangt das)
//   await Sprache.sprich(text)            – liest vor, wartet bis fertig
//   Sprache.vorbereiten(text)             – erzeugt den Ton schon mal im Hintergrund
//   await Sprache.hoere()                 – hört zu, bis das Kind fertig ist -> {text, ms}
//   Sprache.stopp()                       – bricht Sprechen/Zuhören ab
//   Sprache.onZustand = (z, pegel) => …   – "laedt" | "spricht" | "hoert" | "denkt" | "bereit"
//
// Einstellungen per URL: ?asr=base|tiny|small (ohne: base mit WebGPU, sonst tiny) ?geraet=wasm  ?stimme=de_DE-thorsten-medium  ?debug=1
(function () {
  const BASIS = new URL(".", document.currentScript.src).href;
  const param = new URLSearchParams(location.search);
  const ASR = param.get("asr") || "auto";
  // Deutsche Piper-Stimmen, die mit dieser Bibliothek laufen ("modell#sprecher").
  // Die älteren "low"-Stimmen (Kerstin, Ramona, Eva, Karlsson, Pavoque) brechen ab, Thorsten "high" ist zu langsam.
  // MLS-Sprecher (viele Stimmen in einem Modell) klangen unbrauchbar – nicht aufgenommen.
  const STIMMEN = [
    { id: "de_DE-thorsten-medium", name: "Thorsten", info: "männlich, klar", mb: 63 },
    { id: "de_DE-thorsten_emotional-medium#0", name: "Thorsten fröhlich", info: "männlich, gut gelaunt", mb: 77 },
    { id: "de_DE-thorsten_emotional-medium#6", name: "Thorsten überrascht", info: "männlich, staunend", mb: 77 },
    { id: "de_DE-thorsten_emotional-medium#7", name: "Thorsten flüstert", info: "männlich, leise", mb: 77 },
  ];
  // Englische Stimmen (für englische Wörter, im Text als «…» markiert). Alle getestet.
  const STIMMEN_EN = [
    { id: "en_GB-jenny_dioco-medium", name: "Jenny", info: "britisch, weiblich", mb: 63 },
    { id: "en_GB-cori-medium", name: "Cori", info: "britisch, weiblich", mb: 63 },
    { id: "en_GB-alan-medium", name: "Alan", info: "britisch, männlich", mb: 63 },
    { id: "en_GB-alba-medium", name: "Alba", info: "schottisch, weiblich", mb: 63 },
    { id: "en_GB-northern_english_male-medium", name: "Joe", info: "nordenglisch, männlich", mb: 63 },
    { id: "en_US-amy-medium", name: "Amy", info: "amerikanisch, weiblich", mb: 63 },
    { id: "en_US-lessac-medium", name: "Lessac", info: "amerikanisch, männlich", mb: 63 },
  ];
  const gemerkt = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let STIMME = param.get("stimme") || gemerkt("muj:stimme") || "de_DE-thorsten-medium";
  // "geraet:<Name>" = eingebaute Stimme des Geräts (Web Speech API, z. B. Anna/Siri auf dem iPad)
  const istGeraetId = (id) => String(id).startsWith("geraet:");
  if (!STIMMEN.some((x) => x.id === STIMME) && !istGeraetId(STIMME) && !param.get("stimme")) STIMME = "de_DE-thorsten-medium";
  let STIMME_EN = param.get("stimme_en") || gemerkt("muj:stimme_en") || "en_GB-jenny_dioco-medium";
  if (!STIMMEN_EN.some((x) => x.id === STIMME_EN) && !istGeraetId(STIMME_EN) && !param.get("stimme_en")) STIMME_EN = "en_GB-jenny_dioco-medium";

  // ---------- Eingebaute Stimmen des Geräts ----------
  const synth = window.speechSynthesis || null;
  const geraetStimmen = (lang) => {
    if (!synth) return [];
    const gut = (v) => /premium|enhanced|erweitert|siri|neural|natural/i.test(v.name) ? 0 : 1;
    return synth.getVoices().filter((v) => v.lang && v.lang.toLowerCase().startsWith(lang))
      .sort((a, b) => gut(a) - gut(b) || a.name.localeCompare(b.name))
      .map((v) => ({ id: "geraet:" + v.name, name: v.name, info: "Stimme des Geräts" + (v.localService === false ? ", online" : ""), mb: 0 }));
  };
  // iOS/Safari liefern die Liste erst nach einem Moment
  const stimmenBereit = new Promise((ok) => {
    if (!synth) return ok();
    if (synth.getVoices().length) return ok();
    synth.addEventListener && synth.addEventListener("voiceschanged", () => ok(), { once: true });
    setTimeout(ok, 1500);
  });
  const stimmeFuer = (lang) => (lang === "en" ? STIMME_EN : STIMME);
  const nutztGeraet = (lang) => istGeraetId(stimmeFuer(lang)) && !!synth;
  const DEBUG = param.has("debug");

  let ctx = null, mikro = null, knoten = null, worker = null, piper = null, bereit = null;
  let abbrechen = null, naechsteId = 1;
  const wartend = new Map(); // id -> resolve (Whisper-Antworten)
  const tonCache = new Map(); // text -> Promise<AudioBuffer>
  const messung = {};

  const S = {
    onZustand: () => {},
    messung,
    aktiv: () => !!bereit,
    stimme: () => STIMME,
    stimmeEn: () => STIMME_EN,
    stimmenBereit,
  };
  // Auswahllisten: Piper-Stimmen plus eingebaute Stimmen des Geräts
  Object.defineProperty(S, "stimmen", { get: () => [...STIMMEN, ...geraetStimmen("de")] });
  Object.defineProperty(S, "stimmenEn", { get: () => [...STIMMEN_EN, ...geraetStimmen("en")] });
  const zustand = (z, pegel) => { try { S.onZustand(z, pegel); } catch (e) {} };
  const log = (...a) => { if (DEBUG) console.log("[sprache]", ...a); };

  // ---------- Text fürs Vorlesen glätten ----------
  S.sprechbar = (t) => String(t)
    .replace(/<[^>]+>/g, " ")
    .replace(/z\.\s?B\./g, "zum Beispiel").replace(/d\.\s?h\./g, "das heißt").replace(/u\.\s?a\./g, "unter anderem")
    .replace(/\bca\./g, "circa").replace(/\bbzw\./g, "beziehungsweise").replace(/\busw\./g, "und so weiter")
    .replace(/\s*→\s*/g, ": ").replace(/\s=\s/g, " ist ").replace(/\s*\/\s*/g, " oder ")
    .replace(/[„“"]/g, "").replace(/\s[–—-]\s/g, ", ")
    .replace(/\n+/g, ". ").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/\.\s*\./g, ".").replace(/\s+/g, " ").trim();

  // ---------- Start (nach einem Tippen) ----------
  S.starten = (onFortschritt = () => {}) => {
    if (bereit) return bereit;
    // AudioContext und Mikrofon müssen im Tipp-Handler entstehen, sonst blockiert iOS
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    // iOS: "interrupted"/"suspended" nach Anruf, Siri, Sperre – sobald sichtbar, wieder anwerfen
    ctx.onstatechange = () => { if (ctx.state !== "running" && document.visibilityState === "visible") setTimeout(() => ctx.resume().catch(() => {}), 300); };
    try { if (navigator.audioSession) navigator.audioSession.type = "play-and-record"; } catch (e) {}
    // iOS: Sprachausgabe des Geräts muss einmal im Tipp-Handler angestoßen werden
    if (synth) { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch (e) {} }
    const mikroPromise = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    bereit = (async () => {
      zustand("laedt");
      const t0 = performance.now();
      mikro = await mikroPromise;
      await mikrofonAnschliessen();
      const fortschritt = {};
      const melde = () => {
        const g = Object.values(fortschritt).reduce((a, x) => a + x.g, 0);
        const t = Object.values(fortschritt).reduce((a, x) => a + x.t, 0);
        onFortschritt(t ? g / t : 0);
      };
      const [hoeren] = await Promise.all([
        hoerenLaden((d, g, t) => { fortschritt["h:" + d] = { g, t }; melde(); }),
        nutztGeraet("de") ? Promise.resolve() : S.ladeSprache("de", (p) => { fortschritt["s"] = { g: p, t: 1 }; melde(); }),
      ]);
      messung.geraet = hoeren.geraet;
      messung.modell = hoeren.modell;
      messung.ladenMs = Math.round(performance.now() - t0);
      log("bereit", messung);
      zustand("bereit");
    })();
    bereit.catch(() => { bereit = null; });
    return bereit;
  };

  // Nur vorlesen (ohne Mikrofon und Spracherkennung), z. B. für Erklär-Animationen.
  // Ebenfalls im Tipp-Handler aufrufen.
  S.starteVorlesen = (onFortschritt = () => {}) => {
    if (bereit) return bereit;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    if (synth) { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch (e) {} }
    bereit = (async () => {
      zustand("laedt");
      if (!nutztGeraet("de")) await S.ladeSprache("de", onFortschritt);
      zustand("bereit");
    })();
    bereit.catch(() => { bereit = null; });
    return bereit;
  };

  // ---------- Mikrofon: AudioWorklet sammelt Proben ----------
  const WORKLET = `
    class Sammler extends AudioWorkletProcessor {
      constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
      process(inputs) {
        const ch = inputs[0] && inputs[0][0];
        if (ch) for (let i = 0; i < ch.length; i++) {
          this.buf[this.n++] = ch[i];
          if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
        }
        return true;
      }
    }
    registerProcessor("sammler", Sammler);`;

  let aufnahme = null; // Callback, solange zugehört wird
  let mikroQuelle = null;
  async function mikrofonAnschliessen() {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(url);
    knoten = new AudioWorkletNode(ctx, "sammler");
    knoten.port.onmessage = (ev) => { if (aufnahme) aufnahme(ev.data); };
    mikroQuelle = ctx.createMediaStreamSource(mikro);
    mikroQuelle.connect(knoten);
    // nicht hörbar ausgeben, aber den Graphen am Laufen halten
    const stumm = ctx.createGain(); stumm.gain.value = 0;
    knoten.connect(stumm).connect(ctx.destination);
  }

  // iOS hält den Ton an (Sperrbildschirm, App-Wechsel, Anruf) und beendet manchmal das
  // Mikrofon. Vor jedem Sprechen/Zuhören wieder aufwecken.
  async function wach() {
    if (!ctx) return;
    if (ctx.state !== "running") { try { await Promise.race([ctx.resume(), pause(1500)]); } catch (e) {} }
    const spur = mikro && mikro.getAudioTracks()[0];
    if (mikro && (!spur || spur.readyState === "ended")) {
      try {
        mikro = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (mikroQuelle) mikroQuelle.disconnect();
        mikroQuelle = ctx.createMediaStreamSource(mikro);
        mikroQuelle.connect(knoten);
        log("Mikrofon neu verbunden");
      } catch (e) { log("Mikrofon nicht wieder verfügbar", e); }
    }
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && bereit) wach(); });
  S._debugAnhalten = () => ctx && ctx.suspend(); // nur für Tests

  // ---------- Whisper (Worker) ----------
  function hoerenLaden(fortschritt) {
    return new Promise((ok, fehler) => {
      worker = new Worker(BASIS + "hoeren-worker.js", { type: "module" });
      worker.onmessage = (ev) => {
        const n = ev.data;
        if (n.typ === "fortschritt") fortschritt(n.datei, n.geladen || 0, n.gesamt || 0);
        else if (n.typ === "bereit") ok(n);
        else if (n.typ === "hinweis") log(n.text);
        else if (n.typ === "text" || n.typ === "fehler") {
          const r = wartend.get(n.id);
          if (r) { wartend.delete(n.id); r(n); } else if (n.typ === "fehler") fehler(new Error(n.text));
        }
      };
      worker.onerror = (e) => fehler(new Error("Spracherkennung startet nicht: " + (e.message || "")));
      worker.postMessage({ typ: "laden", modell: ASR, geraet: param.get("geraet") });
    });
  }

  // ---------- Piper (Vorlesen, je Sprache ein Worker) ----------
  // Deutsch lädt beim Start, Englisch erst beim ersten englischen Wort (oder S.ladeSprache("en")).
  const sprecher = {}; // lang -> {worker, bereit: Promise}
  const tonWartend = new Map();
  function stimmeLaden(fortschritt = () => {}, lang = "de") {
    const alt = sprecher[lang];
    if (alt) alt.worker.terminate();
    const w = new Worker(BASIS + "sprechen-worker.js", { type: "module" });
    const eintrag = { worker: w };
    eintrag.bereit = new Promise((ok, fehler) => {
      w.onmessage = (ev) => {
        const n = ev.data;
        if (n.typ === "fortschritt") fortschritt(n.datei, n.geladen || 0, n.gesamt || 0);
        else if (n.typ === "bereit") { if (lang === "de") piper = true; ok(n); }
        else if (n.typ === "ton" || n.typ === "fehler") {
          const r = tonWartend.get(n.id);
          if (r) { tonWartend.delete(n.id); r(n); } else if (n.typ === "fehler") fehler(new Error(n.text));
        }
      };
      w.onerror = (e) => fehler(new Error("Sprachausgabe startet nicht: " + (e.message || "")));
    });
    eintrag.bereit.catch(() => { if (sprecher[lang] === eintrag) delete sprecher[lang]; });
    sprecher[lang] = eintrag;
    w.postMessage({ typ: "laden", stimme: lang === "en" ? STIMME_EN : STIMME });
    return eintrag.bereit;
  }
  S.ladeSprache = (lang, fortschritt) => (sprecher[lang] ? sprecher[lang].bereit : stimmeLaden((d, g, t) => fortschritt && fortschritt(t ? g / t : 0), lang));

  function ton({ t, lang, langsam = 1 }) {
    const key = lang + ":" + langsam + ":" + t;
    if (!tonCache.has(key)) {
      const p = (async () => {
        await bereit; // erst wenn der Start fertig ist (sonst entstehen zwei Sprecher)
        await S.ladeSprache(lang);
        const id = naechsteId++;
        const n = await new Promise((ok) => { tonWartend.set(id, ok); sprecher[lang].worker.postMessage({ typ: "sprich", id, text: t, langsam }); });
        if (n.typ === "fehler") throw new Error(n.text);
        messung.sprechenMs = Math.round(n.ms);
        return ctx.decodeAudioData(n.wav);
      })();
      p.catch(() => tonCache.delete(key));
      tonCache.set(key, p);
      if (tonCache.size > 120) tonCache.delete(tonCache.keys().next().value);
    }
    return tonCache.get(key);
  }

  // In Sätze teilen (der erste klingt schon, während der nächste entsteht); «…» = Englisch
  // Englisch vorlesen: "doppelt" = erst langsam, dann normal (Standard) · "normal" · "langsam"
  const LANGSAM = 1.6; // Piper length_scale-Faktor
  let ENGLISCH_TEMPO = gemerkt("muj:englisch_tempo") || "doppelt";
  S.englischTempo = () => ENGLISCH_TEMPO;
  S.setzeEnglischTempo = (m) => { ENGLISCH_TEMPO = m; try { localStorage.setItem("muj:englisch_tempo", m); } catch (e) {} };
  // Einzelne Wörter (auch „to scream“) nur einmal normal – doppelt nur Wortgruppen und Sätze
  const einWort = (t) => t.replace(/^to\s+/i, "").replace(/[.!?,]/g, "").trim().split(/\s+/).length <= 1;
  const tempo = (teil) => teil.lang !== "en" || einWort(teil.t) ? [teil]
    : ENGLISCH_TEMPO === "normal" ? [teil]
    : ENGLISCH_TEMPO === "langsam" ? [{ ...teil, langsam: LANGSAM }]
    : [{ ...teil, langsam: LANGSAM, pauseDanach: 500 }, teil]; // halbe Sekunde zwischen langsam und normal
  const saetze = (text) => saetzeEinfach(text).flatMap(tempo);
  const saetzeEinfach = (text) => String(text || "").split(/(«[^»]*»)/).flatMap((stueck) => {
    const lang = stueck.startsWith("«") ? "en" : "de";
    const t = S.sprechbar(stueck.replace(/[«»]/g, ""));
    return (t.match(/[^.!?]+[.!?]*/g) || []).map((x) => x.trim()).filter((x) => /\w/.test(x)).map((x) => ({ t: x, lang }));
  });

  // Stimme wechseln: alten Sprecher beenden, neuen laden (Sprechen wartet so lange)
  S.setzeStimme = (id, onFortschritt = () => {}, lang = "de") => {
    if (lang === "en") STIMME_EN = id; else STIMME = id;
    try { localStorage.setItem(lang === "en" ? "muj:stimme_en" : "muj:stimme", id); } catch (e) {}
    if (!bereit) return Promise.resolve();
    const vorher = bereit;
    bereit = (async () => {
      await vorher.catch(() => {});
      S.stopp();
      for (const k of [...tonCache.keys()]) if (k.startsWith(lang + ":")) tonCache.delete(k);
      if (istGeraetId(id)) return; // Gerätestimme: nichts zu laden
      if (lang === "en" && !sprecher.en) return; // Englisch lädt erst bei Bedarf
      zustand("laedt");
      const t0 = performance.now();
      await stimmeLaden((d, g, t) => onFortschritt(t ? g / t : 0), lang);
      messung.stimmeLadenMs = Math.round(performance.now() - t0);
      zustand("bereit");
    })();
    return bereit;
  };

  S.vorbereiten = (text) => { if (bereit && text) saetze(text).filter((x) => !nutztGeraet(x.lang)).forEach((x) => ton(x).catch(() => {})); };

  // Ein Satz mit der Gerätestimme; liefert {fertig, stopp}
  function sagGeraet({ t, lang }) {
    const name = stimmeFuer(lang).slice(7);
    const u = new SpeechSynthesisUtterance(t);
    u.voice = synth.getVoices().find((v) => v.name === name) || null;
    u.lang = lang === "en" ? "en-GB" : "de-DE";
    if (arguments[0].langsam > 1) u.rate = 0.65;
    let fertig;
    const p = new Promise((ok) => {
      const notfall = setTimeout(ok, t.length * 150 + 4000);
      fertig = () => { clearTimeout(notfall); ok(); };
      u.onend = fertig; u.onerror = fertig;
    });
    synth.speak(u);
    return p;
  }

  // Spielt Text ab; liefert {fertig: Promise, stopp()}
  function spiele(text) {
    const teile = saetze(text || "");
    let gestoppt = false, quelle = null;
    teile.filter((x) => !nutztGeraet(x.lang)).forEach((x) => ton(x).catch(() => {})); // alle anstoßen, Reihenfolge bleibt
    let geraetSpricht = false;
    const fertig = (async () => {
      zustand("spricht");
      const t0 = performance.now(); let erster = true;
      for (const x of teile) {
        if (nutztGeraet(x.lang)) {
          if (erster) { erster = false; messung.bisTonMs = Math.round(performance.now() - t0); }
          geraetSpricht = true;
          await sagGeraet(x);
          geraetSpricht = false;
          if (gestoppt) return;
          if (x.pauseDanach) await pause(x.pauseDanach);
          continue;
        }
        let buf;
        try { buf = await ton(x); } catch (e) { continue; }
        if (gestoppt) return;
        await new Promise((ok) => {
          quelle = ctx.createBufferSource();
          quelle.buffer = buf;
          quelle.connect(ctx.destination);
          // onended kommt nicht, wenn iOS den Ton anhält – daher zusätzlich nach Uhrzeit
          const notfall = setTimeout(ok, buf.duration * 1000 + 1500);
          quelle.onended = () => { clearTimeout(notfall); ok(); };
          quelle.start();
          if (erster) { erster = false; messung.bisTonMs = Math.round(performance.now() - t0); }
        });
        if (gestoppt) return;
        if (x.pauseDanach) { await pause(x.pauseDanach); if (gestoppt) return; }
      }
    })();
    return { fertig, stopp: () => { gestoppt = true; if (quelle) try { quelle.stop(); } catch (e) {} if (geraetSpricht) synth.cancel(); } };
  }

  // stumm: Sprache wurde oben ausgeschaltet – Vorlesen und Zuhören enden sofort
  S.stumm = false;
  S.sprich = async (text) => {
    if (S.stumm || !saetze(text || "").length) return;
    await bereit;
    S.stopp();
    await wach();
    const w = spiele(text);
    abbrechen = w.stopp;
    await w.fertig;
    if (abbrechen === w.stopp) abbrechen = null;
  };

  // ---------- Zuhören mit einfacher Pausenerkennung ----------
  // Sprache = deutlich lauter als der mitlaufende Grundpegel. Ende = 0,8 s Ruhe nach dem Sprechen.
  // Mit {vorlesen: text} wird gleichzeitig vorgelesen: Spricht das Kind dazwischen, verstummt
  // die Stimme sofort und die Antwort zählt (dafür gilt während des Vorlesens eine höhere
  // Schwelle, damit das Echo der eigenen Stimme nicht auslöst). Die Wartezeit läuft erst
  // nach dem Vorlesen.
  const DAZWISCHEN = !param.has("nichtunterbrechen");
  S.hoere = async ({ maxSek = 8, warteSek = 7, ruheSek = 0.8, vorlesen = null, sprache = "de" } = {}) => {
    if (S.stumm) return { text: "", abgebrochen: true };
    await bereit;
    S.stopp();
    await wach();
    const rate = ctx.sampleRate;
    const teile = [];
    let n = 0, grund = 0.004, gesprochen = 0, ruhe = 0, laut = 0, start = -1, unterbrochen = false;
    let wiedergabe = vorlesen && saetze(vorlesen).length ? spiele(vorlesen) : null;
    let spielt = !!wiedergabe, stilleAb = spielt ? Infinity : 0.15;
    if (!spielt) { await pause(150); zustand("hoert", 0); }
    const ergebnis = await new Promise((ok) => {
      // falls keine Proben mehr kommen (Ton angehalten), nach Uhrzeit beenden
      let notfall = null;
      const wecker = () => { clearTimeout(notfall); notfall = setTimeout(() => ende(start >= 0 ? "fertig" : "still"), (warteSek + maxSek + 2) * 1000); };
      const ende = (grundText) => { clearTimeout(notfall); aufnahme = null; abbrechen = null; if (wiedergabe) wiedergabe.stopp(); ok(grundText); };
      abbrechen = () => ende("abbruch");
      if (wiedergabe) wiedergabe.fertig.then(() => {
        if (!spielt) return;
        spielt = false; stilleAb = n / rate + 0.15; zustand("hoert", 0); wecker();
      });
      else wecker();
      aufnahme = (block) => {
        teile.push(block);
        n += block.length;
        let e = 0;
        for (let i = 0; i < block.length; i++) e += block[i] * block[i];
        const rms = Math.sqrt(e / block.length);
        const zeit = n / rate;
        if (spielt) {
          if (!DAZWISCHEN) return;
          // während des Vorlesens: nur deutliches, längeres Sprechen zählt
          const schwelle = Math.max(0.04, grund * 5);
          if (rms > schwelle) laut++; else { laut = 0; grund = rms < grund ? grund * 0.7 + rms * 0.3 : grund * 0.99 + rms * 0.01; }
          if (laut >= 4) {
            spielt = false; unterbrochen = true; wiedergabe.stopp();
            start = Math.max(0, n - block.length * 6); ruhe = 0; stilleAb = 0;
            zustand("hoert", 1); wecker();
          }
          return;
        }
        if (zeit < stilleAb) return; // Nachhall abklingen lassen
        grund = rms < grund ? grund * 0.7 + rms * 0.3 : grund * 0.995 + rms * 0.005;
        const schwelle = Math.max(0.01, grund * 3);
        zustand("hoert", Math.min(1, rms / (schwelle * 4)));
        if (rms > schwelle) { laut++; ruhe = 0; if (laut >= 2 && start < 0) start = Math.max(0, n - block.length * 4); }
        else { laut = 0; if (start >= 0) ruhe += block.length / rate; }
        if (start >= 0) gesprochen = (n - start) / rate;
        if (start >= 0 && ruhe >= ruheSek) ende("fertig");
        else if (start < 0 && zeit - stilleAb > warteSek) ende("still");
        else if (gesprochen > maxSek) ende("lang");
      };
    });
    if (unterbrochen) messung.unterbrochen = (messung.unterbrochen || 0) + 1;
    if (ergebnis === "abbruch") return { text: "", abgebrochen: true };
    if (ergebnis === "still" || start < 0) { zustand("bereit"); return { text: "", still: true }; }
    // zusammenfügen und auf 16 kHz bringen
    const alles = new Float32Array(n);
    let o = 0; for (const t of teile) { alles.set(t, o); o += t.length; }
    const audio = auf16k(alles.subarray(start), rate);
    zustand("denkt");
    const id = naechsteId++;
    const t0 = performance.now();
    messung.sprechdauer = Math.round(audio.length / 16) / 1000;
    const antwort = await new Promise((ok) => { wartend.set(id, ok); worker.postMessage({ typ: "erkenne", id, audio, sprache }, [audio.buffer]); });
    messung.hoerenMs = Math.round(performance.now() - t0);
    const text = saeubern(antwort.text || "");
    log("erkannt:", JSON.stringify(antwort.text), "->", JSON.stringify(text), unterbrochen ? "(dazwischen)" : "", messung);
    return { text, ms: messung.hoerenMs, unterbrochen };
  };

  function auf16k(x, rate) {
    if (rate === 16000) return new Float32Array(x);
    const f = rate / 16000, len = Math.floor(x.length / f), out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const a = Math.floor(i * f), b = Math.min(x.length, Math.floor((i + 1) * f));
      let s = 0; for (let j = a; j < b; j++) s += x[j];
      out[i] = s / Math.max(1, b - a);
    }
    return out;
  }

  // Whisper erfindet bei Stille gern Untertitel-Floskeln
  const FLOSKELN = [/untertitel/i, /amara\.org/i, /vielen dank f(ü|u)r(s| das) zu(schauen|sehen|hören)/i, /bis zum n(ä|a)chsten mal/i, /swr|zdf|ard\b/i, /copyright/i, /^\W*$/, /^\[.*\]$/, /^\(.*\)$/];
  function saeubern(t) {
    t = t.replace(/\s+/g, " ").trim();
    return FLOSKELN.some((r) => r.test(t)) ? "" : t;
  }

  S.stopp = () => { if (abbrechen) abbrechen(); abbrechen = null; };

  // ?debug=1: Messwerte als Kasten auf der Seite (das iPad hat keine sichtbare Konsole)
  if (DEBUG) {
    const box = document.createElement("pre");
    box.style.cssText = "position:fixed;left:6px;bottom:6px;z-index:99;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;background:#000c;color:#9f9;border-radius:8px;pointer-events:none;max-width:95vw;white-space:pre-wrap";
    const NAMEN = { unterbrochen: "Dazwischen", geraet: "Gerät", modell: "Whisper", ladenMs: "Laden ms", bisTonMs: "bis Ton ms", sprechenMs: "Stimme ms", sprechdauer: "gesprochen s", hoerenMs: "Erkennen ms", pruefenMs: "Prüfen ms", ctx: "Audio" };
    const zeige = () => {
      box.textContent = Object.keys(NAMEN).filter((k) => k in messung || k === "ctx")
        .map((k) => `${NAMEN[k]}: ${k === "ctx" ? (ctx ? ctx.state + " " + ctx.sampleRate + " Hz" : "–") : messung[k]}`).join("\n");
    };
    addEventListener("DOMContentLoaded", () => document.body.append(box));
    setInterval(zeige, 500);
  }

  window.Sprache = S;
})();
