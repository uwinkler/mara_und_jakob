// KI-Aufrufe für die Lernspiele (PocketBase JSVM, kein npm -> roher HTTP-Aufruf).
// Bevorzugt OpenRouter (ein Schlüssel für alle Modelle, mit Ersatzmodell), sonst direkt Anthropic.
//   OPENROUTER_API_KEY            – Schlüssel für https://openrouter.ai
//   LERNEN_TEXT_MODELLE           – Modelle für Textprüfung, Komma-Liste (Standard: anthropic/claude-haiku-5.5)
//   LERNEN_BILD_MODELLE           – Modelle für Bildprüfung (Standard: google/gemini-3.8-flash,anthropic/claude-haiku-5.5)
//   ANTHROPIC_API_KEY             – Alternative nur für Text, wenn kein OpenRouter-Schlüssel da ist
// Liefert das geparste JSON-Objekt (nach `schema`) oder wirft einen Fehler.
function liste(name, standard) {
  const v = $os.getenv(name);
  return (v || standard).split(",").map((x) => x.trim()).filter(Boolean);
}

function frage({ system, text, bild, schema, art }) {
  const orKey = $os.getenv("OPENROUTER_API_KEY");
  if (orKey) {
    const modelle = art === "bild"
      ? liste("LERNEN_BILD_MODELLE", "google/gemini-3.8-flash,anthropic/claude-haiku-5.5")
      : liste("LERNEN_TEXT_MODELLE", "anthropic/claude-haiku-5.5");
    const inhalt = bild ? [{ type: "text", text: text }, { type: "image_url", image_url: { url: bild } }] : text;
    const res = $http.send({
      url: "https://openrouter.ai/api/v1/chat/completions",
      method: "POST",
      timeout: art === "bild" ? 40 : 20,
      headers: { "content-type": "application/json", authorization: "Bearer " + orKey, "x-title": "Lernspiele" },
      body: JSON.stringify({
        model: modelle[0],
        models: modelle, // OpenRouter nimmt das nächste, wenn eins ausfällt
        max_tokens: 1500,
        messages: [{ role: "system", content: system }, { role: "user", content: inhalt }],
        response_format: { type: "json_schema", json_schema: { name: "antwort", strict: true, schema: schema } },
      }),
    });
    if (res.statusCode !== 200) throw new Error("OpenRouter HTTP " + res.statusCode + " " + JSON.stringify(res.json).slice(0, 300));
    const c = res.json && res.json.choices && res.json.choices[0];
    const t = c && c.message && c.message.content;
    if (!t) throw new Error("OpenRouter: leere Antwort");
    const out = JSON.parse(String(t).replace(/^```(json)?\s*|\s*```$/g, ""));
    out._modell = res.json.model;
    return out;
  }
  const key = $os.getenv("ANTHROPIC_API_KEY");
  if (!key || bild) throw new Error("keine Prüfung eingerichtet");
  const res = $http.send({
    url: "https://api.anthropic.com/v1/messages",
    method: "POST",
    timeout: 20,
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21" },
    body: JSON.stringify({
      model: "claude-haiku-5-5",
      max_tokens: 1024,
      output_config: { effort: "low", format: { type: "json_schema", schema: schema } },
      system: system,
      messages: [{ role: "user", content: text }],
    }),
  });
  if (res.statusCode !== 200) throw new Error("Anthropic HTTP " + res.statusCode);
  if (res.json.stop_reason === "refusal") throw new Error("abgelehnt");
  const block = (res.json.content || []).find((b) => b.type === "text");
  const out = JSON.parse(block.text);
  out._modell = "claude-haiku-5-5";
  return out;
}

const eingerichtet = () => !!($os.getenv("OPENROUTER_API_KEY") || $os.getenv("ANTHROPIC_API_KEY"));

module.exports = { frage, eingerichtet };
