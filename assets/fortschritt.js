// Fortschritt speichern – vorerst im Browser (localStorage), pro Spieler.
// Alle Seiten nutzen nur diese Schnittstelle. Später kann hier ein Server
// angebunden werden, ohne die Spiele zu ändern.
(function () {
  const PREFIX = "muj:";
  const SPIELER = ["Mara", "Jakob", "Gast"];

  function lies(key, fallback) {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  }
  function schreib(key, wert) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(wert)); } catch (e) { /* privates Fenster */ }
  }

  const Fortschritt = {
    alleSpieler: SPIELER,
    spieler() { return lies("spieler", null); },
    setzeSpieler(name) { schreib("spieler", name); },
    // Spielstand eines Spiels (z. B. "maschinen") für den aktuellen Spieler
    laden(spiel) { return lies(`stand:${this.spieler() || "Gast"}:${spiel}`, {}); },
    speichern(spiel, stand) { schreib(`stand:${this.spieler() || "Gast"}:${spiel}`, stand); },
    zuruecksetzen(spiel) { schreib(`stand:${this.spieler() || "Gast"}:${spiel}`, {}); },
  };

  // Spielerwahl als Chips in ein Element rendern
  Fortschritt.spielerWahl = function (el, onChange) {
    const render = () => {
      el.innerHTML = "";
      const akt = Fortschritt.spieler();
      SPIELER.forEach((n) => {
        const b = document.createElement("button");
        b.className = "chip";
        b.textContent = n === "Gast" ? "👤 Gast" : (n === "Mara" ? "🦊 Mara" : "🦉 Jakob");
        b.setAttribute("aria-pressed", String(akt === n));
        b.onclick = () => { Fortschritt.setzeSpieler(n); render(); onChange && onChange(n); };
        el.appendChild(b);
      });
    };
    render();
  };

  window.Fortschritt = Fortschritt;
})();
