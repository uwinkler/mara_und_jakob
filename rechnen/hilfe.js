// Hilfe zur schriftlichen Division: animiertes Erklär-„Video“ an einem ähnlichen Beispiel.
// Die Rechenschritte werden hier berechnet (keine KI); jeder Schritt erscheint auf Kästchenpapier,
// die Stimme (Piper, sprache.js) erklärt ihn, Untertitel laufen mit.
//   Hilfe.zeige({ a: "15,5", d: 5, l: "3,1" })
(function () {
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const Z = 48; // Kästchen in px
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Rechenschritte ----------
  // Liefert eine Liste von Schritten {text, aktion} – aktion zeichnet etwas ins Blatt.
  function plane(a, d) {
    const [ganz, nach = ""] = a.split(",");
    const ziffern = (ganz + nach).split("").map(Number);
    const kommaNach = ganz.length; // Komma steht hinter Ziffer Nr. kommaNach-1
    const S = [];
    let ergebnis = "", kommaGesetzt = false, zeile = 1;
    S.push({ text: `Schau mal, wie das geht – an einem ähnlichen Beispiel: ${a} geteilt durch ${d}.`, aktion: { typ: "aufgabe" } });

    let pos, n;
    if (parseInt(ganz, 10) < d) {
      // z. B. 4,5 : 6 – vor dem Komma passt der Teiler nicht hinein
      S.push({ text: `${ganz} ist kleiner als ${d}. Die ${d} passt nullmal hinein, also schreiben wir eine 0 ins Ergebnis.`, aktion: { typ: "markiere", von: 0, bis: ganz.length - 1 } });
      S.push({ text: "", aktion: { typ: "ergebnis", z: "0" } });
      S.push({ text: "Jetzt überschreiten wir das Komma. Also kommt auch ins Ergebnis ein Komma.", aktion: { typ: "ergebnis", z: "," } });
      ergebnis = "0,"; kommaGesetzt = true;
      if (ganz.length >= ziffern.length) ziffern.push(0);
      pos = ganz.length; n = parseInt(ganz, 10) * 10 + ziffern[pos];
      S.push({ text: `Wir nehmen die nächste Ziffer dazu und rechnen mit ${n} weiter.`, aktion: { typ: "markiere", von: 0, bis: pos } });
    } else {
      pos = 0; n = ziffern[0];
      while (n < d) { pos++; n = n * 10 + ziffern[pos]; }
      S.push({ text: pos === 0 ? `Wir fangen vorne an, bei der ${n}.` : `${ziffern[0]} ist kleiner als ${d}. Also nehmen wir die nächste Ziffer dazu: ${n}.`, aktion: { typ: "markiere", von: 0, bis: pos, zeile: 0 } });
    }

    for (let runde = 0; runde < 12; runde++) {
      const q = Math.floor(n / d), p = q * d, r = n - p;
      S.push({ text: q === 0 ? `Die ${d} passt nicht in die ${n}. Also schreiben wir eine 0 ins Ergebnis.` : `Wie oft passt die ${d} in die ${n}? ${q}-mal. Die ${q} schreiben wir ins Ergebnis.`, aktion: { typ: "ergebnis", z: String(q) } });
      ergebnis += q;
      S.push({ text: `${q} mal ${d} ist ${p}. Das schreiben wir unter die ${n}.`, aktion: { typ: "produkt", p, pos, zeile } });
      S.push({ text: `${n} minus ${p} ist ${r}.`, aktion: { typ: "rest", r, pos, zeile: zeile + 1 } });
      zeile += 2;
      if (pos + 1 < ziffern.length) {
        if (pos + 1 === kommaNach && !kommaGesetzt) {
          S.push({ text: "Jetzt überschreiten wir das Komma. Also kommt auch ins Ergebnis ein Komma.", aktion: { typ: "ergebnis", z: "," } });
          ergebnis += ","; kommaGesetzt = true;
        }
        const z = ziffern[pos + 1];
        S.push({ text: `Wir holen die nächste Ziffer herunter, die ${z}. Jetzt haben wir ${r * 10 + z}.`, aktion: { typ: "runter", z, von: pos + 1, zeile: zeile - 1 } });
        pos++; n = r * 10 + z;
      } else if (r > 0) {
        if (!kommaGesetzt) {
          S.push({ text: "Es bleibt etwas übrig, aber es gibt keine Ziffer mehr. Dann setzen wir im Ergebnis ein Komma …", aktion: { typ: "ergebnis", z: "," } });
          ergebnis += ","; kommaGesetzt = true;
          S.push({ text: `… und hängen eine Null an. Jetzt haben wir ${r * 10}.`, aktion: { typ: "null", von: pos + 1, zeile: zeile - 1 } });
        } else {
          S.push({ text: `Es bleibt ${r} übrig. Wir hängen eine Null an. Jetzt haben wir ${r * 10}.`, aktion: { typ: "null", von: pos + 1, zeile: zeile - 1 } });
        }
        ziffern.push(0); pos++; n = r * 10;
      } else {
        S.push({ text: `Es bleibt nichts übrig. Fertig! ${a} geteilt durch ${d} ist ${ergebnis}. Jetzt probier du deine Aufgabe!`, aktion: { typ: "fertig" } });
        break;
      }
    }
    return { schritte: S, ergebnis };
  }

  // ---------- Zeichnen ----------
  function blattBauen(el, a, d) {
    const papier = el.querySelector(".hp");
    const ziffernText = a.replace(",", "");
    const kommaNach = a.split(",")[0].length;
    const L = ziffernText.length;
    // Spalte 1.. = Ziffern der Zahl; danach " : d = Ergebnis"
    const kaestchen = (x, y, text, klasse = "") => {
      const e = h(`<div class="hz ${klasse}" style="left:${x * Z}px;top:${y * Z}px">${text}</div>`);
      papier.append(e); return e;
    };
    const zahl = [];
    for (let i = 0; i < L; i++) zahl.push(kaestchen(1 + i, 0, ziffernText[i], "auf"));
    if (kommaNach < L) papier.append(h(`<div class="hk" style="left:${(1 + kommaNach) * Z - 7}px;top:0">,</div>`));
    kaestchen(1 + L, 0, ":", "auf"); kaestchen(2 + L, 0, String(d), "auf"); kaestchen(3 + L, 0, "=", "auf");
    let ergSpalte = 4 + L;
    return {
      zahl,
      ergebnis(z) {
        if (z === ",") { const k = h(`<div class="hk neu" style="left:${ergSpalte * Z - 7}px;top:0">,</div>`); papier.append(k); return; }
        kaestchen(ergSpalte++, 0, z, "erg neu");
      },
      reihe(zahlText, rechtsSpalte, y, klasse) { // rechtsbündig bis Spalte
        const t = String(zahlText);
        return [...t].map((c, i) => kaestchen(1 + rechtsSpalte - (t.length - 1) + i, y, c, klasse));
      },
      strich(rechtsSpalte, laenge, y) {
        papier.append(h(`<div class="hs neu" style="left:${(1 + rechtsSpalte - laenge + 1) * Z - 4}px;top:${y * Z + Z - 3}px;width:${laenge * Z + 8}px"></div>`));
      },
      kaestchen,
      papier,
    };
  }

  // ---------- Abspielen ----------
  async function zeige({ a, d }) {
    const { schritte } = plane(a, d);
    const el = h(`<div class="hilfe">
      <div class="hkopf"><b>💡 So geht's</b><span class="hlade muted small"></span><span style="flex:1"></span>
        <button class="hpause">⏸</button><button class="hnochmal">↻ Nochmal</button><button class="hzu">✕</button></div>
      <div class="hbuehne"><div class="hp"></div></div>
      <div class="huntertitel"></div>
    </div>`);
    document.body.append(el);
    const untertitel = el.querySelector(".huntertitel"), lade = el.querySelector(".hlade");
    let lauf = 0, pausiert = false;
    const zu = () => { lauf++; if (window.Sprache) Sprache.stopp(); el.remove(); };
    el.querySelector(".hzu").onclick = zu;
    el.querySelector(".hnochmal").onclick = () => { if (window.Sprache) Sprache.stopp(); abspielen(); };
    const pauseKnopf = el.querySelector(".hpause");
    pauseKnopf.onclick = () => { pausiert = !pausiert; pauseKnopf.textContent = pausiert ? "▶" : "⏸"; if (pausiert && window.Sprache) Sprache.stopp(); };

    // Stimme: startet im Tipp (Klick auf Hilfe); ohne Stimme laufen nur Untertitel
    let stimme = false;
    if (window.Sprache) {
      try {
        lade.textContent = "Stimme lädt …";
        const p = Sprache.aktiv() ? Promise.resolve() : Sprache.starteVorlesen((f) => { lade.textContent = `Stimme lädt … ${Math.round(f * 100)} %`; });
        p.then(() => { stimme = true; lade.textContent = ""; }).catch(() => { lade.textContent = "(ohne Stimme)"; });
        await Promise.race([p, warte(15000)]);
      } catch (e) { lade.textContent = "(ohne Stimme)"; }
    }

    async function abspielen() {
      const meine = ++lauf;
      el.querySelector(".hp").innerHTML = "";
      const b = blattBauen(el, a, d);
      // passend skalieren
      const breite = (a.length + 9) * Z, hoehe = 14 * Z, buehne = el.querySelector(".hbuehne").getBoundingClientRect();
      el.querySelector(".hp").style.transform = `scale(${Math.min(1.6, buehne.width / breite, buehne.height / hoehe)})`;
      if (stimme) schritte.forEach((s) => s.text && Sprache.vorbereiten(s.text));
      let markiert = [];
      for (const s of schritte) {
        while (pausiert && meine === lauf) await warte(200);
        if (meine !== lauf) return;
        markiert.forEach((e) => e.classList.remove("mark")); markiert = [];
        const ak = s.aktion;
        if (ak.typ === "markiere") { markiert = b.zahl.slice(ak.von, ak.bis + 1); markiert.forEach((e) => e.classList.add("mark")); }
        else if (ak.typ === "ergebnis") b.ergebnis(ak.z);
        else if (ak.typ === "produkt") { b.reihe("−", ak.pos - String(ak.p).length, ak.zeile, "minus neu"); b.reihe(ak.p, ak.pos, ak.zeile, "neu"); b.strich(ak.pos, Math.max(String(ak.p).length, 2), ak.zeile); }
        else if (ak.typ === "rest") markiert = b.reihe(ak.r, ak.pos, ak.zeile, "neu mark");
        else if (ak.typ === "start") { b.reihe(ak.rest, ak.pos - 1, ak.zeile, "neu"); fliege(b, ak.pos, ak.zeile, String(ak.n % 10)); }
        else if (ak.typ === "runter") { b.zahl[ak.von] && b.zahl[ak.von].classList.add("mark"); markiert = [b.zahl[ak.von]]; fliege(b, ak.von, ak.zeile, String(ak.z)); }
        else if (ak.typ === "null") { const n0 = b.kaestchen(1 + ak.von, ak.zeile, "0", "neu null"); markiert = [n0]; }
        else if (ak.typ === "fertig") { el.querySelectorAll(".erg").forEach((e) => e.classList.add("fertig")); }
        untertitel.textContent = s.text || untertitel.textContent;
        if (s.text) {
          if (stimme) await Sprache.sprich(s.text);
          else await warte(900 + s.text.length * 55);
          await warte(250);
        } else await warte(300);
      }
    }
    // Ziffer fliegt aus der Aufgabe nach unten
    function fliege(b, spalte, zeile, z) {
      const ziel = b.kaestchen(1 + spalte, zeile, z, "neu");
      ziel.style.opacity = "0";
      const flug = b.kaestchen(1 + spalte, 0, z, "flug");
      requestAnimationFrame(() => { flug.style.transform = `translateY(${zeile * Z}px)`; });
      setTimeout(() => { flug.remove(); ziel.style.opacity = ""; }, 700);
    }
    abspielen();
  }

  // ---------- Allgemeine Erklärung: Mathe-Zeilen erscheinen nacheinander, die Stimme erklärt ----------
  //   schritte: [{ text, zeile, fertig? }] – zeile wie in aufgaben.js („3/4 = 75/100“, Brüche a/b)
  const zeileHtml = (z) => String(z).split(" ").map((t) => {
    const b = t.match(/^(\d+|\?)\/(\d+|\?)$/);
    if (b) return `<span class="hbr"><span>${b[1]}</span><span>${b[2]}</span></span>`;
    if (t === "?") return `<span class="hfrage">?</span>`;
    return `<span>${t.replace(/</g, "&lt;")}</span>`;
  }).join(" ");
  async function schritte(titel, liste) {
    const el = h(`<div class="hilfe">
      <div class="hkopf"><b>💡 So geht's: ${titel}</b><span class="hlade muted small"></span><span style="flex:1"></span>
        <button class="hpause">⏸</button><button class="hnochmal">↻ Nochmal</button><button class="hzu">✕</button></div>
      <div class="hbuehne"><div class="htafel"></div></div>
      <div class="huntertitel"></div>
    </div>`);
    document.body.append(el);
    const tafel = el.querySelector(".htafel"), untertitel = el.querySelector(".huntertitel"), lade = el.querySelector(".hlade");
    let lauf = 0, pausiert = false, stimme = false;
    el.querySelector(".hzu").onclick = () => { lauf++; if (window.Sprache) Sprache.stopp(); el.remove(); };
    el.querySelector(".hnochmal").onclick = () => { if (window.Sprache) Sprache.stopp(); abspielen(); };
    const pk = el.querySelector(".hpause");
    pk.onclick = () => { pausiert = !pausiert; pk.textContent = pausiert ? "▶" : "⏸"; if (pausiert && window.Sprache) Sprache.stopp(); };
    if (window.Sprache) {
      lade.textContent = "Stimme lädt …";
      const p = Sprache.aktiv() ? Promise.resolve() : Sprache.starteVorlesen((f) => { lade.textContent = `Stimme lädt … ${Math.round(f * 100)} %`; });
      p.then(() => { stimme = true; lade.textContent = ""; }).catch(() => { lade.textContent = "(ohne Stimme)"; });
      await Promise.race([p, warte(15000)]);
    }
    async function abspielen() {
      const meine = ++lauf;
      tafel.innerHTML = "";
      if (stimme) liste.forEach((s) => Sprache.vorbereiten(s.text));
      for (const s of liste) {
        while (pausiert && meine === lauf) await warte(200);
        if (meine !== lauf) return;
        tafel.querySelectorAll(".hzeile").forEach((z) => z.classList.remove("aktiv"));
        const z = h(`<div class="hzeile aktiv neu${s.fertig ? " fertig" : ""}">${zeileHtml(s.zeile)}</div>`);
        tafel.append(z);
        untertitel.textContent = s.text;
        if (stimme) await Sprache.sprich(s.text); else await warte(900 + s.text.length * 55);
        await warte(350);
      }
    }
    abspielen();
  }

  window.Hilfe = { zeige, plane, schritte, zeileHtml };
})();
