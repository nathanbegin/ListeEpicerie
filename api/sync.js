import { ensureReady, latestEventId, loadState } from "./_lib/db.js";
import { checkAccess, fail, send } from "./_lib/http.js";

// GET /api/sync?since=N
// Réponse légère si rien n'a changé depuis l'événement N, sinon la liste complète + les nouveaux événements.
export default async function handler(req, res) {
  if (!checkAccess(req, res)) return;
  try {
    await ensureReady();
    const since = Math.max(0, parseInt(req.query?.since ?? new URL(req.url, "http://x").searchParams.get("since") ?? "0", 10) || 0);
    if (since > 0) {
      const latest = await latestEventId();
      if (latest === since) return send(res, 200, { latest, unchanged: true });
    }
    const data = await loadState(since);
    send(res, 200, data);
  } catch (err) {
    fail(res, err);
  }
}
