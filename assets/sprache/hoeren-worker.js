// Spracherkennung (Whisper) in einem eigenen Thread, damit die Seite flüssig bleibt.
// Nachrichten:  {typ:"laden", modell}  ->  {typ:"fortschritt", ...} ... {typ:"bereit", geraet, ms}
//               {typ:"erkenne", id, audio: Float32Array (16 kHz)} -> {typ:"text", id, text, ms}
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";

env.allowLocalModels = false;

// dtype je Gerät: auf der CPU (WASM) 8-Bit, auf der Grafikkarte (WebGPU) fp16, wenn sie es kann
const MODELLE = {
  base: { id: "onnx-community/whisper-base", cpu: { encoder_model: "q8", decoder_model_merged: "q8" }, gpu: { encoder_model: "fp32", decoder_model_merged: "q4" }, gpu16: { encoder_model: "fp16", decoder_model_merged: "fp16" } },
  tiny: { id: "onnx-community/whisper-tiny", cpu: { encoder_model: "q8", decoder_model_merged: "q8" }, gpu: { encoder_model: "fp32", decoder_model_merged: "q4" }, gpu16: { encoder_model: "fp16", decoder_model_merged: "fp16" } },
  // deutsch nachtrainiert, genauer, aber ~220 MB – nur mit WebGPU und fp16
  small: { id: "onnx-community/whisper-small-cv11-german-ONNX", nurDeutsch: true, gpu16: { encoder_model: "q4f16", decoder_model_merged: "q4f16" } },
};

let erkenner = null, aufruf = { language: "german", task: "transcribe" };
let laeuft = Promise.resolve();

async function webgpu() {
  try {
    if (!navigator.gpu) return null;
    const a = await navigator.gpu.requestAdapter();
    return a ? { f16: a.features.has("shader-f16") } : null;
  } catch (e) { return null; }
}

async function laden(name, erzwinge) {
  const t0 = performance.now();
  const gpu = erzwinge === "wasm" ? null : await webgpu();
  // ohne Vorgabe: mit WebGPU "base", auf der reinen CPU das schnellere "tiny"
  let wahl = MODELLE[name] ? name : gpu ? "base" : "tiny";
  if (wahl === "small" && !(gpu && gpu.f16)) wahl = "base"; // ohne WebGPU+f16 zu langsam
  const m = MODELLE[wahl];
  aufruf = m.nurDeutsch ? {} : { language: "german", task: "transcribe" };
  const geraet = gpu ? "webgpu" : "wasm";
  const optionen = {
    device: geraet,
    dtype: gpu ? (gpu.f16 ? m.gpu16 : m.gpu) : m.cpu,
    progress_callback: (p) => { if (p.status === "progress") postMessage({ typ: "fortschritt", datei: p.file, geladen: p.loaded, gesamt: p.total }); },
  };
  try {
    erkenner = await pipeline("automatic-speech-recognition", m.id, optionen);
  } catch (e) {
    if (geraet !== "webgpu") throw e;
    // WebGPU kann auf manchen Geräten scheitern – dann CPU
    erkenner = await pipeline("automatic-speech-recognition", MODELLE[wahl === "small" ? "base" : wahl].id, { ...optionen, device: "wasm", dtype: MODELLE[wahl === "small" ? "base" : wahl].cpu });
    aufruf = { language: "german", task: "transcribe" };
    postMessage({ typ: "hinweis", text: "WebGPU ging nicht, nutze CPU: " + e.message });
    return { geraet: "wasm", modell: wahl, ms: performance.now() - t0 };
  }
  // einmal aufwärmen, damit die erste echte Antwort nicht langsam ist
  await erkenner(new Float32Array(16000), aufruf);
  return { geraet, modell: wahl, ms: performance.now() - t0 };
}

self.onmessage = (ev) => {
  const n = ev.data;
  laeuft = laeuft.then(async () => {
    try {
      if (n.typ === "laden") {
        const info = await laden(n.modell, n.geraet);
        postMessage({ typ: "bereit", ...info });
      } else if (n.typ === "erkenne") {
        const t0 = performance.now();
        // Sprache je Aufruf (Englisch-Vokabeln); das deutsche "small"-Modell kann nur Deutsch
        const opt = n.sprache === "en" && aufruf.language ? { language: "english", task: "transcribe" } : aufruf;
        const out = await erkenner(n.audio, opt);
        postMessage({ typ: "text", id: n.id, text: (out.text || "").trim(), ms: performance.now() - t0 });
      }
    } catch (e) {
      postMessage({ typ: "fehler", id: n.id, text: String(e && e.message || e) });
    }
  });
};
