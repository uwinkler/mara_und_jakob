// Fortschritt speichern – pro Spieler im Browser (localStorage) und, wenn angemeldet,
// zusätzlich auf dem Server (PocketBase auf julie). So geht nichts verloren, wenn man
// das Gerät wechselt. Ohne Netz oder als Gast bleibt alles lokal.
//
// Schnittstelle für die Spiele:
//   Fortschritt.laden(spiel)            -> Spielstand (Objekt), sofort aus dem Browser
//   Fortschritt.speichern(spiel, stand) -> speichert lokal und schickt es an den Server
//   Fortschritt.sync(spiel, neuZeichnen)-> holt den Serverstand; ruft neuZeichnen(), wenn er neuer war
//   Fortschritt.pruefe({frage, loesung, antwort, optionen}) -> Urteil von Haiku oder null
//   Fortschritt.pruefeBild({aufgabe, loesung, bild}) -> Handschrift-Prüfung oder null
//   Fortschritt.spielerWahl(el, onChange)
(function () {
  const API = "https://lernen.juliejulie.duckdns.org/api";
  const PREFIX = "muj:";
  const SPIELER = ["Mara", "Jakob", "Gast"];
  const ICON = { Mara: "🦊", Jakob: "🦉", Gast: "👤" };

  function lies(key, fallback) {
    try { const v = localStorage.getItem(PREFIX + key); return v === null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  }
  function schreib(key, wert) {
    try { wert === undefined ? localStorage.removeItem(PREFIX + key) : localStorage.setItem(PREFIX + key, JSON.stringify(wert)); }
    catch (e) { /* privates Fenster: dann eben nur für diese Sitzung */ }
  }

  // ---------- Server ----------
  const konto = (name) => lies(`konto:${name}`, null); // {token, id}
  let status = "lokal"; // lokal | ok | sendet | offline
  const statusListener = [];
  const setzeStatus = (s) => { status = s; statusListener.forEach((f) => f(s)); };

  async function api(methode, pfad, body, name) {
    const k = konto(name);
    const res = await fetch(API + pfad, {
      method: methode,
      headers: { "Content-Type": "application/json", ...(k ? { Authorization: k.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 || res.status === 403) { if (k) schreib(`konto:${name}`, undefined); throw new Error("abgemeldet"); }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.status === 204 ? {} : res.json();
  }

  async function anmelden(name, geheimwort) {
    const res = await fetch(API + "/collections/kinder/auth-with-password", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identity: name, password: geheimwort }),
    });
    if (!res.ok) return false;
    const d = await res.json();
    schreib(`konto:${name}`, { token: d.token, id: d.record.id });
    return true;
  }

  async function erneuern(name) {
    try {
      const d = await api("POST", "/collections/kinder/auth-refresh", null, name);
      schreib(`konto:${name}`, { token: d.token, id: d.record.id });
    } catch (e) { /* offline oder abgemeldet – wird beim nächsten Aufruf sichtbar */ }
  }

  async function holeDatensatz(name, spiel) {
    const filter = encodeURIComponent(`spiel="${spiel}"`);
    const d = await api("GET", `/collections/spielstaende/records?filter=${filter}&perPage=1`, null, name);
    return d.items[0] || null;
  }

  const timer = {};
  function senden(name, spiel) {
    if (!konto(name)) return;
    clearTimeout(timer[spiel]);
    timer[spiel] = setTimeout(async () => {
      setzeStatus("sendet");
      try {
        const stand = lies(`stand:${name}:${spiel}`, {});
        let rec = lies(`rec:${name}:${spiel}`, null) || (await holeDatensatz(name, spiel))?.id;
        if (rec) await api("PATCH", `/collections/spielstaende/records/${rec}`, { stand }, name);
        else rec = (await api("POST", "/collections/spielstaende/records", { kind: konto(name).id, spiel, stand }, name)).id;
        schreib(`rec:${name}:${spiel}`, rec);
        setzeStatus("ok");
      } catch (e) { setzeStatus(konto(name) ? "offline" : "lokal"); }
    }, 1200);
  }

  let sendetSitzungen = false;
  async function sitzungenSenden(name) {
    if (sendetSitzungen || !konto(name)) return;
    sendetSitzungen = true;
    try {
      let ausgang = lies(`ausgang:${name}`, []);
      while (ausgang.length) {
        await api("POST", "/collections/sitzungen/records", { kind: konto(name).id, ...ausgang[0] }, name);
        ausgang = lies(`ausgang:${name}`, []).slice(1);
        schreib(`ausgang:${name}`, ausgang);
      }
    } catch (e) { /* später erneut */ }
    sendetSitzungen = false;
  }

  // ---------- öffentliche Schnittstelle ----------
  const Fortschritt = {
    alleSpieler: SPIELER,
    spieler() { return lies("spieler", null); },
    setzeSpieler(name) { schreib("spieler", name); },
    angemeldet(name = this.spieler()) { return !!(name && name !== "Gast" && konto(name)); },
    laden(spiel) { return lies(`stand:${this.spieler() || "Gast"}:${spiel}`, {}); },
    speichern(spiel, stand) {
      const name = this.spieler() || "Gast";
      stand._t = Date.now();
      schreib(`stand:${name}:${spiel}`, stand);
      if (name !== "Gast") senden(name, spiel);
    },
    zuruecksetzen(spiel) { this.speichern(spiel, {}); },

    // Eine gespielte Runde melden (für die Eltern-Übersicht). Ohne Netz wird sie
    // zwischengespeichert und beim nächsten Mal nachgeschickt.
    sitzung(spiel, daten) {
      const name = this.spieler();
      if (!this.angemeldet(name)) return;
      const ausgang = lies(`ausgang:${name}`, []);
      ausgang.push({ spiel, ...daten });
      schreib(`ausgang:${name}`, ausgang.slice(-100));
      sitzungenSenden(name);
    },

    // Gesprochene Antwort vom Server (Claude Haiku) prüfen lassen.
    // -> {urteil, gewaehlt, rueckmeldung} oder null (Gast, offline, keine Prüfung eingerichtet)
    async pruefe({ frage, loesung, antwort, optionen, fach }) {
      const name = this.spieler();
      if (!this.angemeldet(name)) return null;
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 12000);
        const k = konto(name);
        const res = await fetch(API + "/lernen/pruefen", {
          method: "POST", signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Authorization: k.token },
          body: JSON.stringify({ frage, loesung, antwort, optionen, fach }),
        });
        clearTimeout(t);
        return res.ok ? await res.json() : null;
      } catch (e) { return null; }
    },

    // Foto eines Rechenblatts prüfen lassen (Handschrift, Bild-Modell über OpenRouter).
    // -> {gelesen, richtig, rechenweg_ok, hinweis, rueckmeldung} | {fehler} | null (Gast/offline)
    async pruefeBild({ aufgabe, loesung, bild }) {
      const name = this.spieler();
      if (!this.angemeldet(name)) return null;
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 45000);
        const res = await fetch(API + "/lernen/bild-pruefen", {
          method: "POST", signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Authorization: konto(name).token },
          body: JSON.stringify({ aufgabe, loesung, bild }),
        });
        clearTimeout(t);
        return res.ok ? await res.json() : { fehler: res.status === 503 ? "nicht eingerichtet" : "HTTP " + res.status };
      } catch (e) { return null; }
    },

    async sync(spiel, neuZeichnen) {
      const name = this.spieler();
      if (!this.angemeldet(name)) { setzeStatus("lokal"); return; }
      sitzungenSenden(name);
      try {
        const rec = await holeDatensatz(name, spiel);
        const lokal = lies(`stand:${name}:${spiel}`, {});
        if (rec) {
          schreib(`rec:${name}:${spiel}`, rec.id);
          const server = rec.stand || {};
          if ((server._t || 0) > (lokal._t || 0)) {
            schreib(`stand:${name}:${spiel}`, server);
            neuZeichnen && neuZeichnen();
          } else if ((lokal._t || 0) > (server._t || 0)) senden(name, spiel);
        } else if (lokal._t) senden(name, spiel);
        setzeStatus("ok");
      } catch (e) { setzeStatus(this.angemeldet(name) ? "offline" : "lokal"); }
    },
  };

  // ---------- Spielerwahl mit Anmeldung ----------
  const STATUS_TEXT = {
    ok: "☁️ wird gespeichert", sendet: "☁️ speichert …",
    offline: "📴 offline – wird später gespeichert", lokal: "💾 nur auf diesem Gerät",
  };

  Fortschritt.spielerWahl = function (el, onChange) {
    const wrap = document.createElement("div");
    const rechts = el.parentElement && el.parentElement.classList.contains("topbar");
    wrap.style.cssText = `display:flex;flex-direction:column;gap:8px;align-items:${rechts ? "flex-end" : "flex-start"}`;
    const chips = document.createElement("div");
    chips.className = "chips";
    const info = document.createElement("div");
    info.className = "small muted";
    const form = document.createElement("form");
    form.className = "chips";
    form.style.display = "none";
    wrap.append(chips, info, form);
    el.replaceWith(wrap);
    wrap.id = el.id;
    statusListener.push(() => zeigeInfo());

    function zeigeInfo() {
      const n = Fortschritt.spieler();
      info.textContent = !n ? "" : n === "Gast" ? STATUS_TEXT.lokal
        : Fortschritt.angemeldet(n) ? STATUS_TEXT[status] || "" : "";
    }

    function zeigeLogin(name) {
      form.innerHTML = "";
      form.style.display = "flex";
      const inp = document.createElement("input");
      inp.type = "password"; inp.placeholder = `Geheimwort für ${name}`; inp.autocomplete = "current-password";
      inp.style.cssText = "font:inherit;padding:8px 12px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--text);min-width:0;flex:1 1 160px";
      const ok = document.createElement("button"); ok.className = "primary"; ok.textContent = "Anmelden";
      const spaeter = document.createElement("button"); spaeter.type = "button"; spaeter.textContent = "Nur hier speichern";
      const fehler = document.createElement("div"); fehler.className = "small"; fehler.style.cssText = "color:var(--bad);flex-basis:100%;text-align:right";
      form.append(inp, ok, spaeter, fehler);
      inp.focus();
      spaeter.onclick = () => { form.style.display = "none"; zeigeInfo(); };
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        ok.disabled = true; fehler.textContent = "";
        let erfolgreich = false;
        try { erfolgreich = await anmelden(name, inp.value.trim()); } catch (e) { fehler.textContent = "Keine Verbindung zum Server."; }
        ok.disabled = false;
        if (erfolgreich) { form.style.display = "none"; render(); onChange && onChange(name); }
        else if (!fehler.textContent) { fehler.textContent = "Das Geheimwort stimmt nicht."; inp.select(); }
      };
    }

    function render() {
      chips.innerHTML = "";
      const akt = Fortschritt.spieler();
      SPIELER.forEach((n) => {
        const b = document.createElement("button");
        b.className = "chip";
        b.textContent = `${ICON[n]} ${n}${Fortschritt.angemeldet(n) ? " ☁️" : ""}`;
        b.setAttribute("aria-pressed", String(akt === n));
        b.onclick = () => {
          Fortschritt.setzeSpieler(n);
          render();
          if (n !== "Gast" && !Fortschritt.angemeldet(n)) zeigeLogin(n); else form.style.display = "none";
          onChange && onChange(n);
        };
        chips.appendChild(b);
      });
      zeigeInfo();
    }
    render();
    const akt = Fortschritt.spieler();
    if (Fortschritt.angemeldet(akt)) erneuern(akt);
  };

  window.Fortschritt = Fortschritt;
})();
