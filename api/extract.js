import { ensureReady } from "./_lib/db.js";
import { checkAccess, fail, readJson, send } from "./_lib/http.js";
import { openaiConfig } from "./_lib/openai.js";
import { AISLES, detectAisle, detectStore } from "../public/js/qty.js";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "servings", "items"],
  properties: {
    title: { type: "string", description: "Nom de la recette, ou chaîne vide si inconnu" },
    servings: { type: "string", description: "Portions si indiquées, sinon chaîne vide" },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "qty", "aisle", "note", "group"],
        properties: {
          name: { type: "string", description: "Nom de l'article à acheter, en français du Québec" },
          qty: { type: "string", description: "Quantité avec unité telle qu'écrite (ex. « 1 tasse (250 ml) », « 2 c. à soupe », « 1 lb (453 g) »), ou chaîne vide" },
          aisle: { type: "string", enum: AISLES },
          note: { type: "string", description: "Précision utile (ex. « haché », « pour la sauce »), sinon chaîne vide" },
          group: { type: "string", description: "Sous-section de la recette si elle en a (ex. « Sauce »), sinon chaîne vide" }
        }
      }
    }
  }
};

const PROMPT = `Tu lis des recettes, des listes d'épicerie ou des captures d'écran et tu en extrais les articles à acheter.
Règles :
- Une entrée par ingrédient ou article. Ne pas inventer d'ingrédient absent du document.
- Écris les noms en français du Québec (ex. « Crème 35 % », « Bœuf haché maigre »).
- Garde les quantités telles qu'écrites avec leurs unités; ajoute l'équivalent métrique entre parenthèses quand il est donné.
- Si un même ingrédient revient dans plusieurs sous-sections, garde une entrée par sous-section avec la quantité de chacune.
- Ignore les étapes de préparation, les temps de cuisson et les valeurs nutritives.
- Choisis le rayon le plus logique dans la liste fournie.`;

const MAX_IMAGES = 4;

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "POST seulement." });
  if (!checkAccess(req, res)) return;
  try {
    await ensureReady();
    const cfg = await openaiConfig();
    if (!cfg.key) return send(res, 400, { error: "Ajoute d'abord une clé OpenAI dans les paramètres.", needKey: true });

    const body = await readJson(req);
    const images = (Array.isArray(body.images) ? body.images : [])
      .filter(s => typeof s === "string" && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(s))
      .slice(0, MAX_IMAGES);
    const pdfs = (Array.isArray(body.files) ? body.files : [])
      .filter(f => f && typeof f.data === "string" && f.data.startsWith("data:application/pdf;base64,"))
      .slice(0, Math.max(0, MAX_IMAGES - images.length));
    const text = typeof body.text === "string" ? body.text.slice(0, 20000).trim() : "";
    if (!images.length && !pdfs.length && !text) return send(res, 400, { error: "Ajoute une image, un PDF ou colle le texte d'une recette." });

    const content = [{ type: "text", text: text ? `Texte fourni :\n${text}` : "Extrais les articles de ces documents." }];
    for (const url of images) content.push({ type: "image_url", image_url: { url, detail: "high" } });
    for (const f of pdfs) content.push({ type: "file", file: { filename: String(f.name || "recette.pdf").slice(0, 120), file_data: f.data } });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 55000);
    let r;
    try {
      r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: cfg.model,
          messages: [
            { role: "system", content: PROMPT },
            { role: "user", content }
          ],
          response_format: { type: "json_schema", json_schema: { name: "liste_ingredients", strict: true, schema: SCHEMA } }
        })
      });
    } finally {
      clearTimeout(timer);
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = data && data.error && data.error.message ? data.error.message : `Erreur OpenAI (${r.status}).`;
      return send(res, r.status === 401 ? 400 : 502, { error: `OpenAI : ${msg}` });
    }
    const raw = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    let parsed;
    try { parsed = JSON.parse(raw || "{}"); } catch { parsed = { items: [] }; }
    const items = (parsed.items || [])
      .filter(it => it && it.name)
      .slice(0, 150)
      .map(it => ({
        name: String(it.name).slice(0, 200),
        qty: String(it.qty || "").slice(0, 120),
        aisle: AISLES.includes(it.aisle) ? it.aisle : detectAisle(it.name),
        note: String(it.note || "").slice(0, 300),
        group: String(it.group || "").slice(0, 120),
        store: detectStore(it.name)
      }));
    send(res, 200, { title: String(parsed.title || "").slice(0, 200), servings: String(parsed.servings || "").slice(0, 60), items, model: cfg.model });
  } catch (err) {
    if (err && err.name === "AbortError") return send(res, 504, { error: "OpenAI a mis trop de temps à répondre. Réessaie avec une image plus petite." });
    fail(res, err);
  }
}
