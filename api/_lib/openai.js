import { getSetting } from "./db.js";

export const DEFAULT_MODEL = "gpt-4o-mini";

export async function openaiConfig() {
  const [keyRow, modelRow] = await Promise.all([getSetting("openai_key"), getSetting("openai_model")]);
  const envKey = process.env.OPEN_AI_KEY || process.env.OPENAI_API_KEY || "";
  const key = (keyRow && keyRow.value) || envKey;
  const model = (modelRow && modelRow.value) || process.env.OPENAI_MODEL || DEFAULT_MODEL;
  return { key, model, keyRow, modelRow, fromEnv: !(keyRow && keyRow.value) && !!envKey, hasEnvKey: !!envKey };
}

export function keyHint(key) {
  if (!key) return "";
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}

export async function verifyKey(key) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${key}` },
      signal: ctrl.signal
    });
    if (r.status === 401) return { ok: false, message: "OpenAI a refusé cette clé." };
    return { ok: true };
  } catch {
    // Réseau lent : on enregistre quand même, l'erreur ressortira à la première analyse.
    return { ok: true };
  } finally {
    clearTimeout(t);
  }
}
