// Tutor-Anzeige: „Heute empfohlen“ für das angemeldete Kind, plus Hilfen für die Spiele.
//   Tutor.karte(el)             – füllt el mit den Empfehlungen (oder leert es)
//   Tutor.faellig(zielId)       – Promise<Set> der fälligen Aufgaben eines Lernziels
//   Tutor.param()               – {modus, wiederholen} aus der Adresse (Direktlink vom Tutor)
(function () {
  let cache = null, cacheFuer = null;
  const laden = () => {
    const wer = Fortschritt.spieler();
    if (cacheFuer !== wer) { cache = Fortschritt.tutor(); cacheFuer = wer; }
    return cache;
  };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const ICON = { wiederholen: "🔁", ueben: "💪", auffrischen: "🧠", neu: "✨" };

  async function karte(el, { basis = "" } = {}) {
    el.innerHTML = "";
    if (!Fortschritt.angemeldet()) return;
    cacheFuer = null; // frisch holen
    const d = await laden();
    if (!d || !d.empfehlungen || !d.empfehlungen.length) return;
    el.innerHTML = `<div class="card tutor"><b>🧑‍🏫 Dein Tutor empfiehlt heute</b>
      <div class="tutor-liste">${d.empfehlungen.map((e) => `<a class="tutor-eintrag" href="${basis}${e.link}">
        <span class="ic">${ICON[e.art] || "⭐"}</span><span><b>${esc(e.titel)}</b><span class="muted small">${esc(e.grund)}</span></span></a>`).join("")}</div></div>`;
  }

  async function faellig(zielId) {
    const d = await laden();
    const z = d && d.ziele && d.ziele.find((x) => x.id === zielId);
    return new Set(z ? [...z.faellig, ...z.schwach] : []);
  }

  const param = () => { const p = new URLSearchParams(location.search); return { modus: p.get("modus"), wiederholen: p.has("wiederholen") }; };

  window.Tutor = { karte, faellig, param, laden };
})();
