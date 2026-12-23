import { clip } from "./db.js";

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

// Code d'accès optionnel : si LIST_CODE est défini dans Vercel, chaque appel doit le fournir.
export function checkAccess(req, res) {
  const code = process.env.LIST_CODE;
  if (!code) return true;
  const given = req.headers["x-list-code"];
  if (given && decodeURIComponent(String(given)) === code) return true;
  send(res, 401, { error: "Code d'accès requis.", needCode: true });
  return false;
}

export function authorOf(req) {
  let raw = req.headers["x-author"] || "";
  try { raw = decodeURIComponent(String(raw)); } catch { raw = String(raw); }
  return clip(raw, 60) || "Quelqu'un";
}

export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const txt = Buffer.concat(chunks).toString("utf8");
  return txt ? JSON.parse(txt) : {};
}

export function fail(res, err) {
  const status = err && err.status ? err.status : 500;
  if (status >= 500) console.error(err);
  send(res, status, { error: err && err.message ? err.message : "Erreur serveur." });
}
