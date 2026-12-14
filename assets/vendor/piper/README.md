Piper-TTS für den Browser: @mintplex-labs/piper-tts-web 1.0.5 (MIT), Fork von @diffusion-studio/vits-web.
Unverändert bis auf zwei Stellen in piper-tts-web.js:
- `import("onnxruntime-web/wasm")` → feste CDN-Adresse (onnxruntime-web 1.18.0, jsdelivr), damit es ohne Bundler läuft
- `speakerId` kommt aus `session.speakerId` statt fest 0 (Sprecher bei Mehrsprecher-Modellen)
- `length_scale` wird mit `session.tempoFaktor` multipliziert (langsames Vorlesen)
- `numThreads` nur > 1, wenn die Seite cross-origin-isolated ist (GitHub Pages ist es nicht)
Stimmen kommen von https://huggingface.co/diffusionstudio/piper-voices (Spiegel von rhasspy/piper-voices).
