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
  const STIMME = param.get("stimme") || "de_DE-thorsten-medium";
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
  };
  const zustand = (z, pegel) => { try { S.onZustand(z, pegel); } catch (e) {} };
  const log = (...a) => { if (DEBUG) console.log("[sprache]", ...a); };

  // ---------- Text fürs Vorlesen glätten ----------
  S.sprechbar = (t) => String(t)
    .replace(/<[^>]+>/g, " ")
    .replace(/z\.\s?B\./g, "zum Beispiel").replace(/d\.\s?h\./g, "das heißt").replace(/u\.\s?a\./g, "unter anderem")
    .replace(/\bca\./g, "circa").replace(/\bbzw\./g, "beziehungsweise").replace(/\busw\./g, "und so weiter")
    .replace(/\s*→\s*/g, ": ").replace(/\s=\s/g, " ist ").replace(/\s*\/\s*/g, " oder ")
    .replace(/[„“"»«]/g, "").replace(/\s[–—-]\s/g, ", ")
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
        stimmeLaden((d, g, t) => { fortschritt["s:" + d] = { g, t }; melde(); }),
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
    if (!spur || spur.readyState === "ended") {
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

  // ---------- Piper (Vorlesen, Worker) ----------
  let sprecher = null;
  const tonWartend = new Map();
  function stimmeLaden(fortschritt) {
    return new Promise((ok, fehler) => {
      sprecher = new Worker(BASIS + "sprechen-worker.js", { type: "module" });
      sprecher.onmessage = (ev) => {
        const n = ev.data;
        if (n.typ === "fortschritt") fortschritt(n.datei, n.geladen || 0, n.gesamt || 0);
        else if (n.typ === "bereit") { piper = true; ok(n); }
        else if (n.typ === "ton" || n.typ === "fehler") {
          const r = tonWartend.get(n.id);
          if (r) { tonWartend.delete(n.id); r(n); } else if (n.typ === "fehler") fehler(new Error(n.text));
        }
      };
      sprecher.onerror = (e) => fehler(new Error("Sprachausgabe startet nicht: " + (e.message || "")));
      sprecher.postMessage({ typ: "laden", stimme: STIMME });
    });
  }

  function ton(t) {
    if (!tonCache.has(t)) {
      const p = (async () => {
        const id = naechsteId++;
        const n = await new Promise((ok) => { tonWartend.set(id, ok); sprecher.postMessage({ typ: "sprich", id, text: t }); });
        if (n.typ === "fehler") throw new Error(n.text);
        messung.sprechenMs = Math.round(n.ms);
        return ctx.decodeAudioData(n.wav);
      })();
      p.catch(() => tonCache.delete(t));
      tonCache.set(t, p);
      if (tonCache.size > 80) tonCache.delete(tonCache.keys().next().value);
    }
    return tonCache.get(t);
  }

  // In Sätze teilen: der erste Satz klingt schon, während der nächste noch entsteht
  const saetze = (text) => (S.sprechbar(text).match(/[^.!?]+[.!?]*/g) || []).map((x) => x.trim()).filter((x) => /\w/.test(x));

  S.vorbereiten = (text) => { if (bereit && piper && text) saetze(text).forEach((x) => ton(x).catch(() => {})); };

  S.sprich = async (text) => {
    const teile = saetze(text || "");
    if (!teile.length) return;
    await bereit;
    S.stopp();
    await wach();
    let abgebrochen = false, quelle = null;
    abbrechen = () => { abgebrochen = true; if (quelle) try { quelle.stop(); } catch (e) {} };
    zustand("spricht");
    const t0 = performance.now(); let erster = true;
    teile.forEach((x) => ton(x).catch(() => {})); // alle anstoßen, Reihenfolge bleibt
    for (const x of teile) {
      const buf = await ton(x);
      if (abgebrochen) return;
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
      if (abgebrochen) return;
    }
    abbrechen = null;
  };

  // ---------- Zuhören mit einfacher Pausenerkennung ----------
  // Pegel der Umgebung kurz messen, Sprache = deutlich lauter. Ende = 0,8 s Ruhe nach dem Sprechen.
  S.hoere = async ({ maxSek = 8, warteSek = 7, ruheSek = 0.8 } = {}) => {
    await bereit;
    S.stopp();
    await wach();
    await pause(150); // Nachhall des Vorlesens abklingen lassen
    const rate = ctx.sampleRate;
    const teile = [];
    // Grundpegel läuft langsam mit (fällt schnell, steigt langsam) – so stört es nicht,
    // wenn das Kind sofort losredet
    let n = 0, grund = 0.004, gesprochen = 0, ruhe = 0, laut = 0, start = -1;
    zustand("hoert", 0);
    const ergebnis = await new Promise((ok) => {
      // falls keine Proben mehr kommen (Ton angehalten), nach Uhrzeit beenden
      const notfall = setTimeout(() => ende(start >= 0 ? "fertig" : "still"), (warteSek + maxSek + 2) * 1000);
      const ende = (grundText) => { clearTimeout(notfall); aufnahme = null; abbrechen = null; ok(grundText); };
      abbrechen = () => ende("abbruch");
      aufnahme = (block) => {
        teile.push(block);
        n += block.length;
        let e = 0;
        for (let i = 0; i < block.length; i++) e += block[i] * block[i];
        const rms = Math.sqrt(e / block.length);
        const zeit = n / rate;
        grund = rms < grund ? grund * 0.7 + rms * 0.3 : grund * 0.995 + rms * 0.005;
        const schwelle = Math.max(0.01, grund * 3);
        zustand("hoert", Math.min(1, rms / (schwelle * 4)));
        if (rms > schwelle) { laut++; ruhe = 0; if (laut >= 2 && start < 0) start = Math.max(0, n - block.length * 4); }
        else { laut = 0; if (start >= 0) ruhe += block.length / rate; }
        if (start >= 0) gesprochen = (n - start) / rate;
        if (start >= 0 && ruhe >= ruheSek) ende("fertig");
        else if (start < 0 && zeit > warteSek) ende("still");
        else if (gesprochen > maxSek) ende("lang");
      };
    });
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
    const antwort = await new Promise((ok) => { wartend.set(id, ok); worker.postMessage({ typ: "erkenne", id, audio }, [audio.buffer]); });
    messung.hoerenMs = Math.round(performance.now() - t0);
    const text = saeubern(antwort.text || "");
    log("erkannt:", JSON.stringify(antwort.text), "->", JSON.stringify(text), messung);
    return { text, ms: messung.hoerenMs };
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
    const NAMEN = { geraet: "Gerät", modell: "Whisper", ladenMs: "Laden ms", bisTonMs: "bis Ton ms", sprechenMs: "Stimme ms", sprechdauer: "gesprochen s", hoerenMs: "Erkennen ms", pruefenMs: "Prüfen ms", ctx: "Audio" };
    const zeige = () => {
      box.textContent = Object.keys(NAMEN).filter((k) => k in messung || k === "ctx")
        .map((k) => `${NAMEN[k]}: ${k === "ctx" ? (ctx ? ctx.state + " " + ctx.sampleRate + " Hz" : "–") : messung[k]}`).join("\n");
    };
    addEventListener("DOMContentLoaded", () => document.body.append(box));
    setInterval(zeige, 500);
  }

  window.Sprache = S;
})();
