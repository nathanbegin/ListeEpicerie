import { clip, ensureReady, logEvent, setSetting } from "./_lib/db.js";
import { authorOf, checkAccess, fail, readJson, send } from "./_lib/http.js";
import { DEFAULT_MODEL, keyHint, openaiConfig, verifyKey } from "./_lib/openai.js";

// GET  /api/settings → état de la clé OpenAI (jamais la clé elle-même)
// POST /api/settings { apiKey?, model?, removeKey? }
export default async function handler(req, res) {
  if (!checkAccess(req, res)) return;
  try {
    await ensureReady();
    if (req.method === "POST") {
      const body = await readJson(req);
      const author = authorOf(req);
      const changes = [];
      if (body.removeKey) {
        await setSetting("openai_key", null, author);
        changes.push("a retiré la clé OpenAI");
      } else if (body.apiKey) {
        const key = clip(body.apiKey, 300);
        if (!/^sk-[A-Za-z0-9_\-]{16,}$/.test(key)) return send(res, 400, { error: "Ça ne ressemble pas à une clé OpenAI (elle commence par « sk- »)." });
        const check = await verifyKey(key);
        if (!check.ok) return send(res, 400, { error: check.message });
        await setSetting("openai_key", key, author);
        changes.push("a enregistré une clé OpenAI");
      }
      if (body.logo && typeof body.logo === "object") {
        const store = clip(body.logo.store, 40);
        const data = String(body.logo.data || "");
        if (!store) return send(res, 400, { error: "Épicerie manquante." });
        if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data) || data.length > 90000) {
          return send(res, 400, { error: "Image de logo invalide ou trop lourde." });
        }
        await setSetting(`store_logo:${store}`, data, author);
        changes.push(`a mis un logo pour ${store}`);
      }
      if (typeof body.removeLogo === "string" && body.removeLogo) {
        const store = clip(body.removeLogo, 40);
        await setSetting(`store_logo:${store}`, null, author);
        changes.push(`a retiré le logo de ${store}`);
      }
      if (typeof body.model === "string") {
        const model = clip(body.model, 80).replace(/[^A-Za-z0-9._:\-]/g, "");
        await setSetting("openai_model", model || null, author);
        if (model) changes.push(`a choisi le modèle « ${model} »`);
      }
      if (changes.length) await logEvent(author, "settings", changes.join(" et "));
    }
    const cfg = await openaiConfig();
    send(res, 200, {
      hasKey: !!cfg.key,
      keyHint: cfg.fromEnv ? "" : keyHint(cfg.key),
      hasEnvKey: cfg.hasEnvKey,
      fromEnv: cfg.fromEnv,
      model: cfg.model,
      defaultModel: DEFAULT_MODEL,
      keyUpdatedBy: cfg.keyRow ? cfg.keyRow.updated_by : null,
      keyUpdatedAt: cfg.keyRow ? cfg.keyRow.updated_at : null,
      codeRequired: !!process.env.LIST_CODE
    });
  } catch (err) {
    fail(res, err);
  }
}
