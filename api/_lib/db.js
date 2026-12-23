import { neon } from "@neondatabase/serverless";
import { defaultList } from "./seed.js";

const DB_URL =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  "";

let _sql = null;
// Pour les tests locaux : remplace le client Neon par un autre client compatible.
export function __setSql(client) {
  _sql = client;
}
export function sql() {
  if (_sql) return _sql;
  if (!DB_URL) {
    const err = new Error("DATABASE_URL manquant : branche une base Neon au projet Vercel.");
    err.status = 500;
    throw err;
  }
  if (!_sql) _sql = neon(DB_URL);
  return _sql;
}

export const SCHEMA = [
  `create table if not exists meals (
    id text primary key,
    title text not null,
    custom boolean not null default true,
    pos bigserial,
    created_by text,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists recipes (
    id text primary key,
    meal_id text references meals(id) on delete set null,
    title text not null,
    is_general boolean not null default false,
    custom boolean not null default true,
    excluded boolean not null default false,
    excludable boolean not null default false,
    exclude_label text,
    is_photo boolean not null default false,
    wide boolean not null default false,
    pos bigserial,
    created_by text,
    created_at timestamptz not null default now(),
    updated_by text,
    updated_at timestamptz not null default now()
  )`,
  `create table if not exists items (
    id text primary key,
    recipe_id text not null references recipes(id) on delete cascade,
    name text not null,
    qty text not null default '',
    aisle text not null default 'Épicerie / garde-manger',
    store text not null default '',
    grp text not null default '',
    note text not null default '',
    merge_key text,
    photo_mark text,
    checked boolean not null default false,
    checked_by text,
    checked_at timestamptz,
    pos bigserial,
    created_by text,
    created_at timestamptz not null default now(),
    updated_by text,
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists items_recipe_idx on items(recipe_id)`,
  `alter table items add column if not exists color text`,
  `create table if not exists events (
    id bigserial primary key,
    at timestamptz not null default now(),
    author text not null,
    type text not null,
    summary text not null
  )`,
  `create table if not exists settings (
    key text primary key,
    value text,
    updated_by text,
    updated_at timestamptz not null default now()
  )`
];

const SEED_AUTHOR = "Liste de départ";

let readyPromise = null;
export function ensureReady() {
  if (!readyPromise) {
    readyPromise = init().catch(err => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

async function init() {
  const db = sql();
  try {
    await db.transaction(SCHEMA.map(q => db.query(q)));
  } catch (e) {
    // Deux instances qui créent les tables en même temps : on réessaie une fois.
    await new Promise(r => setTimeout(r, 400));
    await db.transaction(SCHEMA.map(q => db.query(q)));
  }
  const seeded = await db`select 1 from settings where key = 'seeded'`;
  if (seeded.length === 0) {
    await db.transaction([...seedQueries(db), db`insert into settings(key, value) values ('seeded', '1') on conflict (key) do nothing`]);
  }
}

// --- Insertion en lot ------------------------------------------------------
function bulkInsert(db, table, columns, rows, conflict = "on conflict (id) do nothing") {
  if (rows.length === 0) return [];
  const queries = [];
  const chunk = 200;
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params = [];
    const values = part.map(row => {
      const ph = row.map(v => {
        params.push(v);
        return `$${params.length}`;
      });
      return `(${ph.join(", ")})`;
    });
    queries.push(db.query(`insert into ${table} (${columns.join(", ")}) values ${values.join(", ")} ${conflict}`, params));
  }
  return queries;
}

function mealRow(m, author) {
  return [m.id, clip(m.title, 200), m.custom !== false, author];
}
const MEAL_COLS = ["id", "title", "custom", "created_by"];

function recipeRow(r, author) {
  return [
    r.id,
    r.mealId || null,
    clip(r.title, 200),
    !!r.isGeneral,
    r.custom !== false,
    !!r.excluded,
    !!r.excludable,
    r.excludeLabel || null,
    !!(r.isPhotoRecipe || r.isPhoto),
    !!r.wide,
    author,
    author
  ];
}
const RECIPE_COLS = ["id", "meal_id", "title", "is_general", "custom", "excluded", "excludable", "exclude_label", "is_photo", "wide", "created_by", "updated_by"];

function itemRow(it, recipeId, author) {
  return [
    it.id,
    recipeId,
    clip(it.name, 200) || "Article",
    clip(it.qty, 120),
    clip(it.aisle, 60) || "Épicerie / garde-manger",
    clip(it.store, 40),
    clip(it.group, 120),
    clip(it.note, 300),
    it.mergeKey ? clip(it.mergeKey, 200) : null,
    validMark(it.photoMark),
    validColor(it.color),
    !!it.checked,
    it.checked ? it.checkedBy || author : null,
    it.createdBy || author,
    it.updatedBy || author
  ];
}
const ITEM_COLS = ["id", "recipe_id", "name", "qty", "aisle", "store", "grp", "note", "merge_key", "photo_mark", "color", "checked", "checked_by", "created_by", "updated_by"];

// Couleur de surlignage : null = celle du repère d'origine (rose de la photo), "none" = aucune.
export const COLORS = ["none", "pink", "yellow", "green", "blue", "purple"];
const MARKS = ["check", "tilde", "pink", "pink-check"];
function validColor(c) {
  return COLORS.includes(c) ? c : null;
}
function validMark(m) {
  return MARKS.includes(m) ? m : null;
}

function listQueries(db, { meals, recipes }, author) {
  const items = [];
  for (const r of recipes) for (const it of r.items || []) items.push(itemRow(it, r.id, author));
  return [
    ...bulkInsert(db, "meals", MEAL_COLS, meals.map(m => mealRow(m, author))),
    ...bulkInsert(db, "recipes", RECIPE_COLS, recipes.map(r => recipeRow(r, author))),
    ...bulkInsert(db, "items", ITEM_COLS, items)
  ];
}

function seedQueries(db) {
  return listQueries(db, defaultList(), SEED_AUTHOR);
}

export function clip(v, max) {
  return String(v == null ? "" : v).trim().slice(0, max);
}

// --- Lecture ---------------------------------------------------------------
export async function loadState(since = 0) {
  const db = sql();
  const [meals, recipes, items, latestRows, events, logoRows] = await db.transaction([
    db`select id, title, custom from meals order by pos`,
    db`select * from recipes order by pos`,
    db`select * from items order by pos`,
    db`select coalesce(max(id), 0)::bigint as latest from events`,
    since > 0
      ? db`select id, at, author, type, summary from events where id > ${since} order by id desc limit 60`
      : db`select id, at, author, type, summary from events order by id desc limit 60`,
    db`select key, value from settings where key like 'store_logo:%'`
  ]);
  const logos = {};
  for (const row of logoRows) logos[row.key.slice("store_logo:".length)] = row.value;
  const byRecipe = new Map();
  for (const it of items) {
    if (!byRecipe.has(it.recipe_id)) byRecipe.set(it.recipe_id, []);
    byRecipe.get(it.recipe_id).push({
      id: it.id,
      name: it.name,
      qty: it.qty,
      aisle: it.aisle,
      store: it.store,
      group: it.grp,
      note: it.note,
      mergeKey: it.merge_key || undefined,
      photoMark: it.photo_mark || undefined,
      color: it.color || undefined,
      checked: it.checked,
      checkedBy: it.checked_by || undefined,
      checkedAt: it.checked_at || undefined,
      createdBy: it.created_by || undefined,
      createdAt: it.created_at,
      updatedBy: it.updated_by || undefined,
      updatedAt: it.updated_at
    });
  }
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || "";
  return {
    latest: Number(latestRows[0].latest),
    build: { sha: sha.slice(0, 7) },
    logos,
    events: events.map(e => ({ ...e, id: Number(e.id) })),
    state: {
      meals: meals.map(m => ({ id: m.id, title: m.title, custom: m.custom })),
      recipes: recipes.map(r => ({
        id: r.id,
        mealId: r.meal_id,
        title: r.title,
        isGeneral: r.is_general,
        custom: r.custom,
        excluded: r.excluded,
        excludable: r.excludable,
        excludeLabel: r.exclude_label || undefined,
        isPhotoRecipe: r.is_photo,
        wide: r.wide,
        createdBy: r.created_by || undefined,
        updatedBy: r.updated_by || undefined,
        updatedAt: r.updated_at,
        items: byRecipe.get(r.id) || []
      }))
    }
  };
}

export async function latestEventId() {
  const db = sql();
  const rows = await db`select coalesce(max(id), 0)::bigint as latest from events`;
  return Number(rows[0].latest);
}

// --- Écriture : chaque opération devient une transaction + un événement -----
const q = s => `« ${clip(s, 80)} »`;

function badRequest(msg) {
  const e = new Error(msg);
  e.status = 400;
  return e;
}

function itemFields(it) {
  return {
    name: clip(it.name, 200),
    qty: clip(it.qty, 120),
    aisle: clip(it.aisle, 60) || "Épicerie / garde-manger",
    store: clip(it.store, 40),
    group: clip(it.group, 120),
    note: clip(it.note, 300),
    mergeKey: it.mergeKey ? clip(it.mergeKey, 200) : null,
    color: validColor(it.color),
    photoMark: validMark(it.photoMark)
  };
}

function idList(ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw badRequest("Aucun article.");
  return ids.slice(0, 500).map(id => clip(id, 100));
}

export function buildOp(db, op, author) {
  const p = op.payload || {};
  const label = clip(p.label, 120);
  switch (op.type) {
    case "addItem": {
      const it = p.item || {};
      const f = itemFields(it);
      if (!f.name) throw badRequest("Nom manquant.");
      if (!it.id || !it.recipeId) throw badRequest("Article incomplet.");
      return {
        queries: [
          db`insert into items (id, recipe_id, name, qty, aisle, store, grp, note, merge_key, color, photo_mark, created_by, updated_by)
             values (${clip(it.id, 100)}, ${clip(it.recipeId, 100)}, ${f.name}, ${f.qty}, ${f.aisle}, ${f.store}, ${f.group}, ${f.note}, ${f.mergeKey}, ${f.color}, ${f.photoMark}, ${author}, ${author})
             on conflict (id) do nothing`
        ],
        summary: `a ajouté ${q(f.name)}${f.qty ? ` (${f.qty})` : ""}${label ? ` dans ${q(label)}` : ""}`
      };
    }
    case "updateItem": {
      const f = itemFields(p.item || {});
      const id = clip(p.id, 100);
      if (!id || !f.name) throw badRequest("Article incomplet.");
      const recipeId = p.item.recipeId ? clip(p.item.recipeId, 100) : null;
      return {
        queries: [
          db`update items set name = ${f.name}, qty = ${f.qty}, aisle = ${f.aisle}, store = ${f.store}, grp = ${f.group},
             note = ${f.note}, merge_key = ${f.mergeKey}, color = ${f.color}, photo_mark = ${f.photoMark},
             recipe_id = coalesce(${recipeId}, recipe_id),
             updated_by = ${author}, updated_at = now()
             where id = ${id}`
        ],
        summary: `a modifié ${q(f.name)}${f.qty ? ` (${f.qty})` : ""}`
      };
    }
    case "deleteItem": {
      const id = clip(p.id, 100);
      return {
        queries: [db`delete from items where id = ${id}`],
        summary: `a supprimé ${q(label || "un article")}`
      };
    }
    case "deleteItems": {
      const ids = idList(p.ids);
      return {
        queries: [db`delete from items where id = any(${ids}::text[])`],
        summary: `a supprimé ${q(label || `${ids.length} article(s)`)}${ids.length > 1 ? ` (${ids.length} recettes)` : ""}`
      };
    }
    case "checkItems": {
      const ids = idList(p.ids);
      const checked = !!p.checked;
      return {
        queries: [
          db`update items set checked = ${checked}, checked_by = ${checked ? author : null}, checked_at = ${checked ? new Date().toISOString() : null}
             where id = any(${ids}::text[])`
        ],
        summary: `${checked ? "a coché" : "a décoché"} ${q(label || `${ids.length} article(s)`)}`
      };
    }
    case "setStore": {
      const ids = idList(p.ids);
      const store = clip(p.store, 40);
      return {
        queries: [db`update items set store = ${store}, updated_by = ${author}, updated_at = now() where id = any(${ids}::text[])`],
        summary: `a classé ${q(label || `${ids.length} article(s)`)} ${store ? `chez ${store}` : "dans « À classer »"}`
      };
    }
    case "addRecipe": {
      const r = p.recipe || {};
      const title = clip(r.title, 200);
      if (!r.id || !title) throw badRequest("Recette incomplète.");
      const queries = [];
      let mealId = r.mealId ? clip(r.mealId, 100) : null;
      if (p.newMeal && p.newMeal.id && clip(p.newMeal.title, 200)) {
        mealId = clip(p.newMeal.id, 100);
        queries.push(db`insert into meals (id, title, custom, created_by) values (${mealId}, ${clip(p.newMeal.title, 200)}, true, ${author}) on conflict (id) do nothing`);
      }
      queries.push(db`insert into recipes (id, meal_id, title, custom, created_by, updated_by) values (${clip(r.id, 100)}, ${mealId}, ${title}, true, ${author}, ${author}) on conflict (id) do nothing`);
      const items = (p.items || []).slice(0, 300).filter(it => it && it.id && clip(it.name, 200));
      queries.push(...bulkInsert(db, "items", ITEM_COLS, items.map(it => itemRow({ ...it, checked: false, createdBy: author, updatedBy: author }, clip(r.id, 100), author))));
      return { queries, summary: `a créé la recette ${q(title)}${items.length ? ` (${items.length} article${items.length > 1 ? "s" : ""})` : ""}` };
    }
    case "addItems": {
      // Plusieurs articles d'un coup (analyse IA vers une recette existante ou Général)
      const recipeId = clip(p.recipeId, 100);
      const items = (p.items || []).slice(0, 300).filter(it => it && it.id && clip(it.name, 200));
      if (!recipeId || items.length === 0) throw badRequest("Aucun article.");
      return {
        queries: bulkInsert(db, "items", ITEM_COLS, items.map(it => itemRow({ ...it, checked: false, createdBy: author, updatedBy: author }, recipeId, author))),
        summary: `a ajouté ${items.length} article${items.length > 1 ? "s" : ""}${label ? ` dans ${q(label)}` : ""}`
      };
    }
    case "updateRecipe": {
      const id = clip(p.id, 100);
      const title = clip(p.title, 200);
      if (!id || !title) throw badRequest("Recette incomplète.");
      const queries = [];
      let mealId = p.mealId ? clip(p.mealId, 100) : null;
      if (p.newMeal && p.newMeal.id && clip(p.newMeal.title, 200)) {
        mealId = clip(p.newMeal.id, 100);
        queries.push(db`insert into meals (id, title, custom, created_by) values (${mealId}, ${clip(p.newMeal.title, 200)}, true, ${author}) on conflict (id) do nothing`);
      }
      queries.push(db`update recipes set title = ${title}, meal_id = case when is_general then null else ${mealId} end, updated_by = ${author}, updated_at = now() where id = ${id}`);
      return { queries, summary: `a modifié la recette ${q(title)}` };
    }
    case "deleteRecipe": {
      const id = clip(p.id, 100);
      return {
        queries: [db`delete from recipes where id = ${id} and not is_general`],
        summary: `a supprimé la recette ${q(label || "sans nom")}`
      };
    }
    case "excludeRecipe": {
      const id = clip(p.id, 100);
      const excluded = !!p.excluded;
      return {
        queries: [db`update recipes set excluded = ${excluded}, updated_by = ${author}, updated_at = now() where id = ${id}`],
        summary: `${excluded ? "a exclu" : "a réintégré"} ${q(label || "une recette")} ${excluded ? "de l'épicerie" : "dans l'épicerie"}`
      };
    }
    case "uncheckAll":
      return {
        queries: [db`update items set checked = false, checked_by = null, checked_at = null where checked`],
        summary: "a tout décoché"
      };
    case "factoryReset":
      return {
        queries: [db`delete from items`, db`delete from recipes`, db`delete from meals`, ...seedQueries(db)],
        summary: "a restauré la liste de départ"
      };
    case "importState": {
      const meals = Array.isArray(p.meals) ? p.meals.filter(m => m && m.id) : [];
      const recipes = Array.isArray(p.recipes) ? p.recipes.filter(r => r && r.id) : [];
      if (recipes.length === 0) throw badRequest("Fichier vide.");
      const mealIds = new Set(meals.map(m => m.id));
      const clean = {
        meals,
        recipes: recipes.map(r => ({
          ...r,
          mealId: r.mealId && mealIds.has(r.mealId) ? r.mealId : null,
          isGeneral: r.id === "general" || !!r.isGeneral,
          items: (r.items || []).filter(it => it && it.id && it.name)
        }))
      };
      if (!clean.recipes.some(r => r.id === "general")) {
        clean.recipes.unshift({ id: "general", mealId: null, title: "Général (sans recette)", isGeneral: true, custom: false, items: [] });
      }
      return {
        queries: [db`delete from items`, db`delete from recipes`, db`delete from meals`, ...listQueries(db, clean, author)],
        summary: "a importé une sauvegarde (.json)"
      };
    }
    default:
      throw badRequest("Opération inconnue.");
  }
}

export async function applyOp(op, author) {
  const db = sql();
  const { queries, summary } = buildOp(db, op, author);
  await db.transaction([...queries, db`insert into events (author, type, summary) values (${author}, ${op.type}, ${clip(summary, 400)})`]);
}

// --- Paramètres ------------------------------------------------------------
export async function getSetting(key) {
  const db = sql();
  const rows = await db`select value, updated_by, updated_at from settings where key = ${key}`;
  return rows[0] || null;
}

export async function setSetting(key, value, author) {
  const db = sql();
  if (value === null) {
    await db`delete from settings where key = ${key}`;
  } else {
    await db`insert into settings (key, value, updated_by, updated_at) values (${key}, ${value}, ${author}, now())
             on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  }
}

export async function logEvent(author, type, summary) {
  const db = sql();
  await db`insert into events (author, type, summary) values (${author}, ${type}, ${clip(summary, 400)})`;
}
