import { applyOp, ensureReady, loadState } from "./_lib/db.js";
import { authorOf, checkAccess, fail, readJson, send } from "./_lib/http.js";

// POST /api/op  { type, payload, since }  → applique la modification, journalise qui l'a faite, renvoie la liste à jour.
export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "POST seulement." });
  if (!checkAccess(req, res)) return;
  try {
    await ensureReady();
    const body = await readJson(req);
    const author = authorOf(req);
    await applyOp({ type: String(body.type || ""), payload: body.payload || {} }, author);
    const since = Math.max(0, parseInt(body.since, 10) || 0);
    send(res, 200, await loadState(since));
  } catch (err) {
    fail(res, err);
  }
}
