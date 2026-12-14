// Sprachausgabe (Piper) in einem eigenen Thread.
//   {typ:"laden", stimme} -> {typ:"fortschritt"...} ... {typ:"bereit", ms}
//   {typ:"sprich", id, text} -> {typ:"ton", id, wav: ArrayBuffer, ms}
// Aufträge laufen nacheinander (gleichzeitig wäre auf einem Kern nur langsamer).
import { TtsSession } from "../vendor/piper/piper-tts-web.js";

let piper = null;
let kette = Promise.resolve();

self.onmessage = (ev) => {
  const n = ev.data;
  kette = kette.then(async () => {
    try {
      if (n.typ === "laden") {
        const t0 = performance.now();
        piper = await TtsSession.create({
          voiceId: n.stimme,
          progress: (p) => { if (p.url && !p.url.startsWith("tts:")) postMessage({ typ: "fortschritt", datei: p.url, geladen: p.loaded, gesamt: p.total }); },
        });
        await piper.predict("Hallo.");
        postMessage({ typ: "bereit", ms: performance.now() - t0 });
      } else if (n.typ === "sprich") {
        const t0 = performance.now();
        const wav = await (await piper.predict(n.text)).arrayBuffer();
        postMessage({ typ: "ton", id: n.id, wav, ms: performance.now() - t0 }, [wav]);
      }
    } catch (e) {
      postMessage({ typ: "fehler", id: n.id, text: String(e && e.message || e) });
    }
  });
};
