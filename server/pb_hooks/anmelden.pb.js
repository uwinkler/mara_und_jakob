/// <reference path="../pb_data/types.d.ts" />
// Anmeldung ohne Geheimwort für die Kinder (Mara, Jakob).
// POST /api/lernen/anmelden  { name } -> wie auth-with-password: { token, record }
// Sicher nur, weil die ganze Seite per Caddy aufs Heimnetz beschränkt ist (lernen.caddy, Snippet heimnetz).
routerAdd("POST", "/api/lernen/anmelden", (e) => {
  const body = e.requestInfo().body || {};
  const name = String(body.name || "");
  if (!["Mara", "Jakob"].includes(name)) throw new BadRequestError("Unbekannt");
  let rec;
  try { rec = e.app.findFirstRecordByData("kinder", "name", name); } catch (err) { throw new BadRequestError("Unbekannt"); }
  return $apis.recordAuthResponse(e, rec, "heimnetz");
}, $apis.bodyLimit(1024));
