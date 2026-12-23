// Analyse et addition des quantités d'épicerie (« 1 lb (453 g) », « ½ tasse (125 ml) », « 1 à 2 paquets »…)
// Module partagé : utilisé par l'interface et par les tests (node --test).

const FRACTION_CHARS = {
  "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3,
  "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8, "⅕": 1 / 5
};
const FRAC_CLASS = "½¼¾⅓⅔⅛⅜⅝⅞⅕";

export const STORES = ["IGA", "SAQ", "La Moisson", "Maxi", "Costco"];

export const AISLES = [
  "Fruits & légumes",
  "Viandes & charcuteries",
  "Produits laitiers & œufs",
  "Boulangerie",
  "Épicerie / garde-manger",
  "Boissons",
  "Surgelés / desserts",
  "Essentiels cuisine"
];

export function norm(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

const STOP_WORDS = new Set(["de", "du", "des", "d", "a", "au", "aux", "ou", "et", "en", "la", "le", "les", "l", "pour", "avec", "sans"]);

function singularWord(w) {
  if (w.length > 3 && !STOP_WORDS.has(w) && /[sx]$/.test(w) && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

// Clé de regroupement d'un article : sans accents, sans parenthèses, au singulier.
export function itemKey(name) {
  return norm(name)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(singularWord)
    .join(" ");
}

export function mergeKeyOf(item) {
  return item.mergeKey ? String(item.mergeKey) : itemKey(item.name);
}

// --- Unités ---------------------------------------------------------------
// Les expressions travaillent sur la chaîne en minuscules (accents conservés).
const UNITS = [
  { id: "kg", dim: "mass", f: 1000, re: /^(kg|kilos?|kilogrammes?)(?![a-zà-ÿ])/ },
  { id: "lb", dim: "mass", f: 453.592, re: /^(lbs?|livres?)(?![a-zà-ÿ])/ },
  { id: "oz", dim: "mass", f: 28.3495, re: /^(oz|onces?)(?![a-zà-ÿ])/ },
  { id: "g", dim: "mass", f: 1, re: /^(g|gr|grammes?)(?![a-zà-ÿ])/ },
  { id: "ml", dim: "vol", f: 1, re: /^(ml|millilitres?)(?![a-zà-ÿ])/ },
  { id: "cl", dim: "vol", f: 10, re: /^(cl|centilitres?)(?![a-zà-ÿ])/ },
  { id: "l", dim: "vol", f: 1000, re: /^(l|litres?)(?![a-zà-ÿ])/ },
  { id: "tasse", dim: "vol", f: 250, re: /^(tasses?)(?![a-zà-ÿ])/ },
  { id: "cs", dim: "vol", f: 15, re: /^(c\.?\s*[àa]\.?\s*(soupe|s\.?)|cuill[eè]res?\s+[àa]\s+soupe|c\.?\s*s\.|cs|tbsp|c\.?\s*soupe)(?![a-zà-ÿ])/ },
  { id: "ct", dim: "vol", f: 5, re: /^(c\.?\s*[àa]\.?\s*(th[eé]|caf[eé]|t\.?)|cuill[eè]res?\s+[àa]\s+(th[eé]|caf[eé])|c\.?\s*t\.|ct|tsp|c\.?\s*th[eé])(?![a-zà-ÿ])/ },
  { id: "douzaine", dim: "count", f: 12, re: /^(douzaines?)(?![a-zà-ÿ])/ }
];

const UNIT_BY_ID = Object.fromEntries(UNITS.map(u => [u.id, u]));

const NUM_SRC = `(?:\\d+\\/\\d+|\\d+(?:[.,]\\d+)?(?:\\s+\\d+\\/\\d+|\\s*[${FRAC_CLASS}])?|[${FRAC_CLASS}])`;
const LEAD_RE = new RegExp(`^(~|env\\.?\\s+|environ\\s+)?(${NUM_SRC})(?:\\s*(?:à|a|-|–)\\s*(${NUM_SRC}))?\\s*`, "i");
const METRIC_RE = new RegExp(`^(${NUM_SRC})\\s*(g|kg|ml|l|cl)$`, "i");

export function parseNumber(str) {
  const s = String(str).trim();
  let m;
  if ((m = s.match(new RegExp(`^(\\d+)\\s+(\\d+)\\/(\\d+)$`)))) return +m[1] + (+m[2] / +m[3]);
  if ((m = s.match(new RegExp(`^(\\d+)\\s*([${FRAC_CLASS}])$`)))) return +m[1] + FRACTION_CHARS[m[2]];
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return +m[1] / +m[2];
  if (FRACTION_CHARS[s] !== undefined) return FRACTION_CHARS[s];
  const n = parseFloat(s.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

function metricFromParen(paren, dim) {
  // « 453 g », « 5,6 oz / 156 ml », « 125 ml »
  for (const part of paren.split("/")) {
    const m = part.trim().match(METRIC_RE);
    if (!m) continue;
    const u = UNIT_BY_ID[m[2].toLowerCase()];
    if (u && u.dim === dim) return parseNumber(m[1]) * u.f;
  }
  return null;
}

const OU_PLUS_RE = /\(?\s*ou\s+plus\s*\)?/i;

// Analyse une quantité en une liste de termes.
// Terme : { kind: "measure", dim, min, max, unit, approx, ouPlus, extra }
//       | { kind: "pack", key, noun, min, max, descriptor, approx, ouPlus }
//       | { kind: "text", text }
export function parseQty(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  return text
    .split(/\s+\+\s+/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(parseTerm);
}

function parseTerm(raw) {
  const textTerm = { kind: "text", text: raw };
  let r = raw.replace(/\s+/g, " ").trim();
  if (/\/\s*pers|par\s+pers/i.test(r)) return textTerm;

  let ouPlus = false;
  if (OU_PLUS_RE.test(r)) {
    ouPlus = true;
    r = r.replace(OU_PLUS_RE, " ").replace(/\s+/g, " ").trim();
  }
  const parens = [];
  r = r.replace(/\(([^)]*)\)/g, (_, inner) => { parens.push(inner.trim()); return " "; }).replace(/\s+/g, " ").trim();

  const m = r.match(LEAD_RE);
  if (!m) return textTerm;
  const approx = !!m[1];
  const a = parseNumber(m[2]);
  const b = m[3] !== undefined ? parseNumber(m[3]) : a;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return textTerm;
  const rest = r.slice(m[0].length).trim();
  const lrest = rest.toLowerCase();
  const min = Math.min(a, b);
  const max = Math.max(a, b);

  if (!rest) {
    // Nombre seul : « 1 », « 2 à 3 »
    return { kind: "measure", dim: "count", unit: "", min, max, approx, ouPlus, extra: parens.join(" / ") };
  }

  for (const u of UNITS) {
    const um = lrest.match(u.re);
    if (!um) continue;
    const extra = rest.slice(um[0].length).replace(/^[.\s]+/, "").trim();
    let base = null;
    if (parens.length && (u.id === "lb" || u.id === "oz" || u.id === "tasse" || u.id === "cs" || u.id === "ct")) {
      for (const p of parens) {
        const v = metricFromParen(p, u.dim);
        if (v !== null) { base = v; break; }
      }
    }
    let bMin = min * u.f;
    let bMax = max * u.f;
    if (base !== null && min === max) { bMin = base; bMax = base; }
    const leftoverParens = parens.filter(p => metricFromParen(p, u.dim) === null);
    return {
      kind: "measure",
      dim: u.dim,
      unit: u.id,
      min: bMin,
      max: bMax,
      approx,
      ouPlus,
      extra: [extra, ...leftoverParens].filter(Boolean).join(" / ")
    };
  }

  // Contenant / unité nommée : « 2 conserves (156 ml) », « 1 bouteille/canne », « 5 gousses »
  const descriptor = parens.join(" / ");
  let size = null;
  const dm = descriptor.match(METRIC_RE);
  if (dm) {
    const u = UNIT_BY_ID[dm[2].toLowerCase()];
    size = { dim: u.dim, value: parseNumber(dm[1]) * u.f };
  }
  return {
    kind: "pack",
    key: itemKey(rest) + "|" + norm(descriptor),
    noun: rest,
    min,
    max,
    descriptor,
    size,
    approx,
    ouPlus
  };
}

// --- Formatage -------------------------------------------------------------
const NICE_FRACTIONS = [
  [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"],
  [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"]
];

export function fmtNum(x, { fractions = true, decimals = 2 } = {}) {
  if (!Number.isFinite(x)) return "";
  const whole = Math.floor(x + 1e-9);
  const frac = x - whole;
  if (frac < 0.02) return String(whole);
  if (frac > 0.98) return String(whole + 1);
  if (fractions) {
    for (const [v, ch] of NICE_FRACTIONS) {
      if (Math.abs(frac - v) < 0.02) return whole ? `${whole} ${ch}` : ch;
    }
  }
  return (Math.round(x * 10 ** decimals) / 10 ** decimals).toString().replace(".", ",");
}

function fmtRange(min, max, fn) {
  if (Math.abs(max - min) < 1e-9) return fn(min);
  return `${fn(min)} à ${fn(max)}`;
}

function fmtMass(g) {
  if (g >= 1000) return `${fmtNum(g / 1000, { fractions: false })} kg`;
  return `${Math.round(g)} g`;
}

function fmtVol(ml) {
  if (ml >= 1000) return `${fmtNum(ml / 1000, { fractions: false })} L`;
  return `${Math.round(ml)} ml`;
}

const PLURAL_SKIP = STOP_WORDS;

export function pluralizeFr(phrase) {
  return phrase.replace(/[A-Za-zÀ-ÿœŒ]+/g, w => {
    const lw = w.toLowerCase();
    if (lw.length <= 2 || PLURAL_SKIP.has(lw) || /[sxz]$/.test(lw)) return w;
    if (/(eau|au|eu)$/.test(lw)) return w + "x";
    return w + "s";
  });
}

function joinMeasure(g) {
  const pre = g.approx ? "~" : "";
  let out;
  const units = [...g.units];
  if (g.dim === "mass") {
    if (units.length === 1 && units[0] === "lb") {
      out = `${fmtRange(g.min / 453.592, g.max / 453.592, v => fmtNum(v))} lb (${fmtRange(g.min, g.max, fmtMass)})`;
    } else if (units.length === 1 && units[0] === "oz") {
      out = `${fmtRange(g.min / 28.3495, g.max / 28.3495, v => fmtNum(v))} oz (${fmtRange(g.min, g.max, fmtMass)})`;
    } else {
      out = fmtRange(g.min, g.max, fmtMass);
    }
  } else if (g.dim === "vol") {
    const kitchen = units.every(u => u === "tasse" || u === "cs" || u === "ct");
    if (units.length === 1 && units[0] === "tasse") {
      const label = v => `${fmtNum(v)} ${v >= 2 ? "tasses" : "tasse"}`;
      out = `${fmtRange(g.min / 250, g.max / 250, label)} (${fmtRange(g.min, g.max, fmtVol)})`;
    } else if (units.length === 1 && units[0] === "cs") {
      out = fmtRange(g.min / 15, g.max / 15, v => `${fmtNum(v)} c. à soupe`);
    } else if (units.length === 1 && units[0] === "ct") {
      out = fmtRange(g.min / 5, g.max / 5, v => `${fmtNum(v)} c. à thé`);
    } else if (kitchen && g.max < 60 && g.min === g.max) {
      const cs = Math.floor((g.min + 1e-9) / 15);
      const ct = (g.min - cs * 15) / 5;
      const parts = [];
      if (cs) parts.push(`${fmtNum(cs)} c. à soupe`);
      if (ct > 0.01) parts.push(`${fmtNum(ct)} c. à thé`);
      out = `${parts.join(" + ")} (${fmtVol(g.min)})`;
    } else {
      out = fmtRange(g.min, g.max, fmtVol);
    }
  } else {
    if (units.length === 1 && units[0] === "douzaine" && g.min % 12 === 0 && g.max % 12 === 0) {
      out = fmtRange(g.min / 12, g.max / 12, v => `${fmtNum(v)} ${v >= 2 ? "douzaines" : "douzaine"}`);
    } else {
      out = fmtRange(g.min, g.max, v => fmtNum(v));
    }
  }
  if (g.extra) out += ` (${g.extra})`;
  if (g.advice) out += ` (${g.advice})`;
  if (g.ouPlus) out += " (ou plus)";
  return pre + out;
}

function joinPack(g) {
  const pre = g.approx ? "~" : "";
  const plural = g.max >= 2;
  const noun = plural ? (g.pluralForm || pluralizeFr(g.singularForm || g.noun)) : (g.singularForm || g.noun);
  let out = `${fmtRange(g.min, g.max, v => fmtNum(v))} ${noun}`;
  if (g.descriptor) out += ` (${g.descriptor})`;
  if (g.ouPlus) out += " (ou plus)";
  return pre + out;
}

// Additionne une liste de quantités textuelles. Une seule quantité est rendue telle quelle.
export function combineQtys(qtys) {
  const list = (qtys || []).map(q => String(q || "").trim()).filter(Boolean);
  if (list.length === 0) return "";
  const distinct = [...new Set(list)];
  if (list.length === 1) return list[0];

  const order = [];
  const measures = new Map();
  const packs = new Map();
  const texts = new Map();

  for (const q of list) {
    for (const t of parseQty(q)) {
      if (t.kind === "measure") {
        const key = `${t.dim}|${norm(t.extra)}`;
        let g = measures.get(key);
        if (!g) {
          g = { dim: t.dim, min: 0, max: 0, units: new Set(), approx: false, ouPlus: false, extra: t.extra };
          measures.set(key, g);
          order.push(["m", key]);
        }
        g.min += t.min;
        g.max += t.max;
        g.units.add(t.unit);
        g.approx = g.approx || t.approx;
        g.ouPlus = g.ouPlus || t.ouPlus;
      } else if (t.kind === "pack") {
        let g = packs.get(t.key);
        if (!g) {
          g = { min: 0, max: 0, noun: t.noun, descriptor: t.descriptor, size: t.size, approx: false, ouPlus: false, singularForm: null, pluralForm: null };
          packs.set(t.key, g);
          order.push(["p", t.key]);
        }
        g.min += t.min;
        g.max += t.max;
        if (t.max >= 2) g.pluralForm = g.pluralForm || t.noun;
        else g.singularForm = g.singularForm || t.noun;
        g.approx = g.approx || t.approx;
        g.ouPlus = g.ouPlus || t.ouPlus;
      } else {
        const k = norm(t.text);
        if (!texts.has(k)) texts.set(k, t.text);
      }
    }
  }

  // « 3 oignons » + « 1 » : un nombre seul compte des unités du même contenant.
  if (packs.size === 1) {
    const bare = measures.get("count|");
    const pack = [...packs.values()][0];
    if (bare && !bare.units.has("douzaine")) {
      pack.min += bare.min;
      pack.max += bare.max;
      pack.ouPlus = pack.ouPlus || bare.ouPlus;
      pack.approx = pack.approx || bare.approx;
      if (pack.max >= 2 && !pack.pluralForm && pack.singularForm) pack.pluralForm = pluralizeFr(pack.singularForm);
      measures.delete("count|");
      order.splice(order.findIndex(([k, key]) => k === "m" && key === "count|"), 1);
    }
  }

  // « 1 carton (900 ml) » + « ½ tasse (125 ml) » : total en mesure + nombre de contenants à acheter.
  const packAdvice = [];
  for (const [pkey, pack] of packs) {
    if (!pack.size) continue;
    const mkey = `${pack.size.dim}|`;
    const meas = measures.get(mkey);
    if (!meas) continue;
    const totalMin = meas.min + pack.min * pack.size.value;
    const totalMax = meas.max + pack.max * pack.size.value;
    const need = Math.ceil(totalMax / pack.size.value - 1e-9);
    const noun = need >= 2 ? (pack.pluralForm || pluralizeFr(pack.singularForm || pack.noun)) : (pack.singularForm || pack.noun);
    meas.min = totalMin;
    meas.max = totalMax;
    meas.units = new Set(["metric"]);
    meas.advice = `≈ ${need} ${noun} de ${pack.descriptor}`;
    meas.approx = meas.approx || pack.approx;
    meas.ouPlus = meas.ouPlus || pack.ouPlus;
    packs.delete(pkey);
    order.splice(order.findIndex(([k, key]) => k === "p" && key === pkey), 1);
    packAdvice.push(pkey);
  }

  const numeric = order.map(([kind, key]) => (kind === "m" ? joinMeasure(measures.get(key)) : joinPack(packs.get(key))));
  const textVals = [...texts.values()];
  if (numeric.length === 0) return distinct.length === 1 ? distinct[0] : textVals.join(" + ");
  let out = numeric.join(" + ");
  if (textVals.length) out += ` (+ ${textVals.map(t => t.charAt(0).toLowerCase() + t.slice(1)).join(", ")})`;
  return out;
}

// Détection automatique du rayon et de l'épicerie à partir du nom.
const AISLE_KEYWORDS = [
  { aisle: "Fruits & légumes", words: ["pomme", "patate", "carotte", "oignon", "ail", "citron", "orange", "laitue", "salade", "concombre", "celeri", "radis", "tomate fraiche", "basilic", "persil", "herbe", "thym", "romarin", "sauge", "fruit", "fraise", "bleuet", "raisin", "clementine", "banane", "melon", "chou", "poivron", "champignon", "brocoli", "epinard", "courge", "poireau", "echalote", "avocat", "lime", "gingembre", "coriandre", "aneth", "ciboulette", "betterave", "navet", "panais", "patate douce", "canneberge"] },
  { aisle: "Viandes & charcuteries", words: ["dinde", "saucisse", "boeuf", "poulet", "porc", "veau", "jambon", "creton", "bacon", "viande", "hache", "roti", "steak", "agneau", "saumon", "poisson", "crevette", "pancetta", "prosciutto", "salami"] },
  { aisle: "Produits laitiers & œufs", words: ["beurre", "lait", "creme", "oeuf", "fromage", "ricotta", "mozzarella", "parmesan", "cheddar", "yogourt", "yaourt", "feta", "brie", "mascarpone"] },
  { aisle: "Boulangerie", words: ["baguette", "pain", "croissant", "brioche", "tortilla", "miche", "bagel", "muffin anglais"] },
  { aisle: "Boissons", words: ["vin", "the", "chocolat chaud", "cafe", "jus", "eau", "biere", "cidre", "liqueur", "porto"] },
  { aisle: "Surgelés / desserts", words: ["tourtiere", "buche", "glace", "creme glacee", "surgele", "dessert", "gateau", "tarte"] },
  { aisle: "Essentiels cuisine", words: ["essuie-tout", "papier", "aluminium", "ficelle", "thermometre", "sac", "savon", "serviette", "pellicule", "chandelle"] }
];

export function detectAisle(name, fallback = "Épicerie / garde-manger") {
  const n = norm(name);
  if (!n) return fallback;
  for (const entry of AISLE_KEYWORDS) {
    for (const w of entry.words) {
      if (n.includes(w)) return entry.aisle;
    }
  }
  return fallback;
}

export function detectStore(name) {
  const n = norm(name);
  if (!n || n.includes("vinaigre")) return "";
  if (/\b(vins?|bieres?|cidres?|mousseux|champagne|prosecco|porto|whisky|vodka|gin|rhum|tequila|spiritueux|liqueur)\b/.test(n)) return "SAQ";
  return "";
}
