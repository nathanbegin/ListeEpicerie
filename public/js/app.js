import { AISLES, STORES, norm, itemKey, mergeKeyOf, combineQtys, detectAisle, detectStore } from "./qty.js";

"use strict";

// ==================== CONFIGURATION ====================
const LS = {
  name: "epicerie_nom",
  code: "epicerie_code",
  ui: "epicerie_ui_v1",
  cache: "epicerie_cache_v1",
  queue: "epicerie_queue_v1"
};
const APP_VERSION = "1.8.0";
const POLL_MS = 2500;
const SEED_AUTHOR = "Liste de départ";
const GENERAL_ID = "general";

// ==================== ÉTAT ====================
let me = localStorage.getItem(LS.name) || "";
let listCode = localStorage.getItem(LS.code) || "";
let serverState = { meals: [], recipes: [] };
let state = { meals: [], recipes: [] };
let latest = 0;
let events = [];
let queue = loadJson(LS.queue, []);
let flushing = false;
let online = true;
let loaded = false;
let pendingRender = false;
let toastTimer = null;
let confirmFn = null;
let needCode = false;

const ui = Object.assign(
  { activeTab: "recipe", filterMode: "all", search: "", collapsed: {}, storeFilter: "all" },
  loadJson(LS.ui, {})
);
ui.search = "";

function loadJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}
function saveJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage plein ou bloqué */ }
}
function saveUi() {
  saveJson(LS.ui, { activeTab: ui.activeTab, filterMode: ui.filterMode, collapsed: ui.collapsed, storeFilter: ui.storeFilter });
}

const $ = id => document.getElementById(id);

function uid(prefix) {
  const rnd = (crypto && crypto.randomUUID) ? crypto.randomUUID().slice(0, 13) : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now().toString(36)}-${rnd}`;
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

// ==================== API ====================
async function api(path, { method = "GET", body } = {}) {
  const headers = { "x-author": encodeURIComponent(me || "") };
  if (listCode) headers["x-list-code"] = encodeURIComponent(listCode);
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, cache: "no-store" });
  let data = {};
  try { data = await r.json(); } catch { /* réponse vide */ }
  if (!r.ok) {
    const err = new Error(data.error || `Erreur ${r.status}`);
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

function handleAuthError(err) {
  if (err && err.status === 401 && err.data && err.data.needCode) {
    needCode = true;
    listCode = "";
    localStorage.removeItem(LS.code);
    openWelcome();
    return true;
  }
  return false;
}

// ==================== SYNCHRO EN DIRECT ====================
let buildInfo = null;
let logos = {};
// Logos fournis par Nathan (chargés depuis leur site). Une image choisie dans Paramètres les remplace.
const DEFAULT_LOGOS = {
  "IGA": "https://upload.wikimedia.org/wikipedia/commons/9/93/IGA_%28Qu%C3%A9bec%29_logo.svg",
  "Maxi": "https://commons.wikimedia.org/wiki/Special:FilePath/Maxi_(Canadian_supermarket)_logo.svg",
  "Costco": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/Costco_Wholesale_logo_2010-10-26.svg/1280px-Costco_Wholesale_logo_2010-10-26.svg.png",
  "La Moisson": "https://lespagesvertes.ca/wp-content/uploads/2019/11/1376_geodir_logo_logo-lamoisson-new-1.png",
  "SAQ": "https://sadlp.ca/upload/repertoire/membre/logo_saq.png"
};
const brokenLogos = new Set();
function logoOf(store) {
  if (logos[store]) return logos[store];
  if (DEFAULT_LOGOS[store] && !brokenLogos.has(store)) return DEFAULT_LOGOS[store];
  return "";
}
function renderVersion() {
  const sha = buildInfo && buildInfo.sha ? ` (${buildInfo.sha})` : "";
  $("appVersion").textContent = `${APP_VERSION}${sha}`;
}

function receive(data, { silent = false } = {}) {
  if (!data) return;
  if (data.build && !buildInfo) {
    buildInfo = data.build;
    renderVersion();
  }
  const prevLatest = latest;
  if (typeof data.latest === "number") latest = data.latest;
  if (Array.isArray(data.events) && data.events.length) {
    const known = new Set(events.map(e => e.id));
    const fresh = data.events.filter(e => !known.has(e.id));
    events = [...fresh, ...events].sort((a, b) => b.id - a.id).slice(0, 120);
    if (!silent && loaded && prevLatest > 0) {
      const others = fresh.filter(e => e.id > prevLatest && e.author !== me);
      if (others.length) {
        const e = others[0];
        toast(`${e.author} ${e.summary}${others.length > 1 ? ` (+${others.length - 1} autre${others.length > 2 ? "s" : ""})` : ""}`);
      }
    }
    if ($("historyModal").classList.contains("open")) renderHistory();
  }
  if (data.logos) logos = data.logos;
  if (data.state) {
    serverState = data.state;
    rebuildState();
    saveJson(LS.cache, { state: serverState, latest, events: events.slice(0, 60) });
    loaded = true;
    requestRender();
  }
}

function rebuildState() {
  const s = clone(serverState);
  for (const op of queue) applyLocal(s, op);
  state = s;
}

async function poll() {
  if (!me || document.hidden || flushing) return;
  if (queue.length) { flush(); return; }
  try {
    const data = await api(`/api/sync?since=${latest}`);
    setOnline(true);
    if (!data.unchanged) receive(data);
  } catch (err) {
    if (!handleAuthError(err)) setOnline(false);
  }
}

async function fullSync() {
  try {
    const data = await api(`/api/sync?since=0`);
    setOnline(true);
    receive(data, { silent: true });
  } catch (err) {
    if (!handleAuthError(err)) {
      setOnline(false);
      if (!loaded) $("mainContent").innerHTML = `<div class="empty-state">Impossible de joindre le serveur : ${esc(err.message)}</div>`;
    }
  }
}

function doOp(type, payload) {
  const op = { id: uid("op"), type, payload };
  applyLocal(state, op);
  queue.push(op);
  saveJson(LS.queue, queue);
  requestRender(true);
  flush();
}

let retryTimer = null;
async function flush() {
  if (flushing || !queue.length || !me) return;
  flushing = true;
  updateStatus();
  let dropped = false;
  while (queue.length) {
    const op = queue[0];
    try {
      const data = await api("/api/op", { method: "POST", body: { type: op.type, payload: op.payload, since: latest } });
      queue.shift();
      saveJson(LS.queue, queue);
      setOnline(true);
      receive(data, { silent: true });
    } catch (err) {
      if (handleAuthError(err)) break;
      if (err.status && err.status >= 400 && err.status < 500) {
        queue.shift();
        saveJson(LS.queue, queue);
        dropped = true;
        toast(`Changement refusé : ${err.message}`);
        continue;
      }
      setOnline(false);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(flush, 4000);
      break;
    }
  }
  flushing = false;
  updateStatus();
  if (dropped) fullSync();
}

function setOnline(v) {
  online = v;
  $("offlineBanner").classList.toggle("show", !v);
  updateStatus();
}

function updateStatus() {
  const st = $("saveStatus");
  st.classList.remove("warn", "live", "pending");
  if (!online) {
    st.textContent = queue.length ? `Hors ligne · ${queue.length} en attente` : "Hors ligne";
    st.classList.add("warn");
  } else if (queue.length) {
    st.textContent = `Envoi… (${queue.length})`;
    st.classList.add("pending");
  } else {
    st.textContent = "En direct";
    st.classList.add("live");
  }
}

// ==================== APPLICATION LOCALE (OPTIMISTE) ====================
function findItem(s, id) {
  for (const r of s.recipes) {
    const idx = r.items.findIndex(i => i.id === id);
    if (idx > -1) return { recipe: r, item: r.items[idx], idx };
  }
  return null;
}

function applyLocal(s, op) {
  const p = op.payload || {};
  const now = new Date().toISOString();
  switch (op.type) {
    case "addItem": {
      const r = s.recipes.find(x => x.id === p.item.recipeId);
      if (r && !r.items.some(i => i.id === p.item.id)) {
        const { recipeId, ...rest } = p.item;
        r.items.push({ ...rest, checked: false, createdBy: me, createdAt: now, updatedBy: me, updatedAt: now });
      }
      break;
    }
    case "addItems": {
      const r = s.recipes.find(x => x.id === p.recipeId);
      if (r) for (const it of p.items) if (!r.items.some(i => i.id === it.id)) r.items.push({ ...it, checked: false, createdBy: me, createdAt: now });
      break;
    }
    case "updateItem": {
      const f = findItem(s, p.id);
      if (!f) break;
      const { recipeId, ...fields } = p.item;
      Object.assign(f.item, fields, { updatedBy: me, updatedAt: now });
      if (!fields.mergeKey) delete f.item.mergeKey;
      if (!fields.photoMark) delete f.item.photoMark;
      if (recipeId && recipeId !== f.recipe.id) {
        const target = s.recipes.find(x => x.id === recipeId);
        if (target) {
          f.recipe.items.splice(f.idx, 1);
          target.items.push(f.item);
        }
      }
      break;
    }
    case "deleteItem": {
      const f = findItem(s, p.id);
      if (f) f.recipe.items.splice(f.idx, 1);
      break;
    }
    case "deleteItems": {
      const ids = new Set(p.ids);
      for (const r of s.recipes) r.items = r.items.filter(i => !ids.has(i.id));
      break;
    }
    case "checkItems": {
      const ids = new Set(p.ids);
      for (const r of s.recipes) for (const it of r.items) {
        if (ids.has(it.id)) {
          it.checked = !!p.checked;
          it.checkedBy = p.checked ? me : undefined;
          it.checkedAt = p.checked ? now : undefined;
        }
      }
      break;
    }
    case "setStore": {
      const ids = new Set(p.ids);
      for (const r of s.recipes) for (const it of r.items) if (ids.has(it.id)) it.store = p.store;
      break;
    }
    case "addRecipe": {
      let mealId = p.recipe.mealId || null;
      if (p.newMeal) {
        if (!s.meals.some(m => m.id === p.newMeal.id)) s.meals.push({ id: p.newMeal.id, title: p.newMeal.title, custom: true });
        mealId = p.newMeal.id;
      }
      if (!s.recipes.some(r => r.id === p.recipe.id)) {
        s.recipes.push({
          id: p.recipe.id, mealId, title: p.recipe.title, custom: true, excluded: false, createdBy: me,
          items: (p.items || []).map(it => ({ ...it, checked: false, createdBy: me, createdAt: now }))
        });
      }
      break;
    }
    case "updateRecipe": {
      const r = s.recipes.find(x => x.id === p.id);
      if (!r) break;
      let mealId = p.mealId || null;
      if (p.newMeal) {
        if (!s.meals.some(m => m.id === p.newMeal.id)) s.meals.push({ id: p.newMeal.id, title: p.newMeal.title, custom: true });
        mealId = p.newMeal.id;
      }
      r.title = p.title;
      if (!r.isGeneral) r.mealId = mealId;
      r.updatedBy = me;
      break;
    }
    case "deleteRecipe":
      s.recipes = s.recipes.filter(r => r.id !== p.id || r.isGeneral);
      break;
    case "excludeRecipe": {
      const r = s.recipes.find(x => x.id === p.id);
      if (r) r.excluded = !!p.excluded;
      break;
    }
    case "uncheckAll":
      for (const r of s.recipes) for (const it of r.items) { it.checked = false; it.checkedBy = undefined; }
      break;
    default:
      break;
  }
}

// ==================== OUTILS D'AFFICHAGE ====================
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

function openModal(id) { $(id).classList.add("open"); }
function closeModal(id) { $(id).classList.remove("open"); }

function askConfirm(title, text, okLabel, cb) {
  $("confirmTitle").textContent = title;
  $("confirmText").textContent = text;
  $("confirmOkBtn").textContent = okLabel || "Confirmer";
  confirmFn = cb;
  openModal("confirmModal");
}

function svgIcon(type) {
  if (type === "edit") {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`;
  }
  if (type === "trash") {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>`;
  }
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
}

function fillSelect(selectEl, options, selectedVal) {
  selectEl.innerHTML = "";
  options.forEach(o => {
    const opt = document.createElement("option");
    opt.value = typeof o === "string" ? o : o.value;
    opt.textContent = typeof o === "string" ? o : o.label;
    if (opt.value === selectedVal) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

const COLOR_OPTIONS = [
  { value: "none", label: "Aucune" },
  { value: "pink", label: "Rose" },
  { value: "yellow", label: "Jaune" },
  { value: "green", label: "Vert" },
  { value: "blue", label: "Bleu" },
  { value: "purple", label: "Mauve" }
];
// Couleur affichée : celle choisie, sinon le rose d'origine de la photo.
function colorOf(item) {
  if (item.color) return item.color === "none" ? "" : item.color;
  return item.photoMark === "pink" || item.photoMark === "pink-check" ? "pink" : "";
}

// Épiceries : les 5 de base + celles ajoutées par quelqu'un (déduites des articles, donc partagées).
function allStores() {
  const extra = new Set();
  state.recipes.forEach(r => r.items.forEach(it => {
    if (it.store && !STORES.includes(it.store)) extra.add(it.store);
  }));
  return [...STORES, ...[...extra].sort((a, b) => a.localeCompare(b, "fr"))];
}
function storeOptions() {
  return [{ value: "", label: "À classer" }, ...allStores().map(s => ({ value: s, label: s }))];
}

function initials(name) {
  const words = String(name).split(/\s+/).filter(w => w.length > 1 || /[A-Z0-9]/.test(w));
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return String(name).slice(0, 3).toUpperCase();
}

// Logo choisi dans Paramètres, sinon un rond avec les initiales aux couleurs de l'épicerie.
function storeIcon(store, { large = false } = {}) {
  if (!store) return null;
  const src = logoOf(store);
  if (src) {
    const img = document.createElement("img");
    img.className = "store-icon" + (large ? " lg" : "");
    img.src = src;
    img.alt = store;
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => {
      // Image introuvable : on revient aux initiales.
      if (!logos[store]) brokenLogos.add(store);
      const fallback = document.createElement("span");
      fallback.className = "store-icon store-badge" + (large ? " lg" : "");
      fallback.dataset.store = store;
      fallback.textContent = initials(store);
      img.replaceWith(fallback);
    }, { once: true });
    return img;
  }
  const span = document.createElement("span");
  span.className = "store-icon store-badge" + (large ? " lg" : "");
  span.dataset.store = store;
  span.textContent = initials(store);
  span.setAttribute("aria-hidden", "true");
  return span;
}

function storeLabel(s) {
  return s || "À classer";
}

function makeStoreSelect(current, onChange, { mixed = false } = {}) {
  const sel = document.createElement("select");
  sel.className = "store-select";
  sel.setAttribute("aria-label", "Épicerie");
  const opts = mixed ? [{ value: "__mixed__", label: "Mixte" }, ...storeOptions()] : storeOptions();
  fillSelect(sel, opts, mixed ? "__mixed__" : (current || ""));
  sel.dataset.store = mixed ? "" : (current || "");
  sel.addEventListener("click", e => e.stopPropagation());
  sel.addEventListener("change", () => {
    if (sel.value === "__mixed__") return;
    sel.dataset.store = sel.value;
    onChange(sel.value);
  });
  return sel;
}


function matchesSearch(item, recipe, query) {
  if (!query) return true;
  const q = norm(query);
  return (
    norm(item.name).includes(q) ||
    norm(item.qty).includes(q) ||
    norm(item.note).includes(q) ||
    norm(item.aisle).includes(q) ||
    norm(item.group).includes(q) ||
    norm(storeLabel(item.store)).includes(q) ||
    norm(recipe.title).includes(q)
  );
}

function matchesFilter(isChecked) {
  if (ui.filterMode === "todo" && isChecked) return false;
  if (ui.filterMode === "done" && !isChecked) return false;
  return true;
}

function fmtWhen(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  const sameDay = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return `aujourd'hui à ${time}`;
  return `${d.toLocaleDateString("fr-CA", { day: "numeric", month: "short" })} à ${time}`;
}

function itemMetaText(it) {
  if (it.checked && it.checkedBy) return `Coché par ${it.checkedBy}${it.checkedAt ? ` · ${fmtWhen(it.checkedAt)}` : ""}`;
  if (it.updatedBy && it.updatedBy !== SEED_AUTHOR && it.updatedBy !== it.createdBy) return `Modifié par ${it.updatedBy}`;
  if (it.createdBy && it.createdBy !== SEED_AUTHOR) return `Ajouté par ${it.createdBy}`;
  return "";
}

function sortedRecipes() {
  return state.recipes;
}

function generalRecipe() {
  return state.recipes.find(r => r.isGeneral || r.id === GENERAL_ID);
}

function updateProgress() {
  let activeTotal = 0;
  let activeDone = 0;
  let excludedCount = 0;
  state.recipes.forEach(r => {
    if (r.excluded) {
      excludedCount += r.items.length;
      return;
    }
    r.items.forEach(it => {
      activeTotal++;
      if (it.checked) activeDone++;
    });
  });
  const pct = activeTotal > 0 ? Math.round((activeDone / activeTotal) * 100) : 0;
  const exHtml = excludedCount > 0 ? `<span class="progress-excluded">(${excludedCount} exclus)</span>` : "";
  $("progressSummary").innerHTML = `<strong>${activeDone} / ${activeTotal}</strong> articles cochés ${exHtml}`;
  $("progressPct").textContent = `${pct} %`;
  $("progressFill").style.width = `${pct}%`;
  $("progressBar").setAttribute("aria-valuenow", String(pct));
}

// ==================== MODALES ARTICLE & RECETTE ====================
function recipeOptions() {
  const opts = [];
  const g = generalRecipe();
  if (g) opts.push({ value: g.id, label: "Général (sans recette)" });
  state.meals.forEach(m => {
    state.recipes.filter(r => r.mealId === m.id && !r.isGeneral).forEach(r => opts.push({ value: r.id, label: `${r.title} — ${m.title}` }));
  });
  state.recipes.filter(r => !r.isGeneral && !state.meals.some(m => m.id === r.mealId)).forEach(r => opts.push({ value: r.id, label: r.title }));
  return opts;
}

function allItems() {
  const out = [];
  state.recipes.forEach(r => r.items.forEach(it => out.push({ recipe: r, item: it })));
  return out;
}

function nameForMergeKey(key, excludeId) {
  const hit = allItems().find(({ item }) => item.id !== excludeId && mergeKeyOf(item) === key);
  return hit ? hit.item.name : key;
}

function openItemModal({ editItem = null, recipeId = "", aisle = "", store = null }) {
  const isEdit = !!editItem;
  $("itemModalTitle").textContent = isEdit ? "Modifier l'article" : "Ajouter un article";
  $("itemSubmitBtn").textContent = isEdit ? "Enregistrer" : "Ajouter";
  $("itemEditId").value = isEdit ? editItem.id : "";
  $("itemDeleteBtn").style.display = isEdit ? "" : "none";
  $("itemName").value = isEdit ? editItem.name : "";
  $("itemQty").value = isEdit ? (editItem.qty || "") : "";
  $("itemGroup").value = isEdit ? (editItem.group || "") : "";
  $("itemNote").value = isEdit ? (editItem.note || "") : "";

  const mergeInp = $("itemMerge");
  mergeInp.value = isEdit && editItem.mergeKey ? nameForMergeKey(editItem.mergeKey, editItem.id) : "";
  mergeInp.dataset.original = mergeInp.value;
  mergeInp.dataset.originalKey = isEdit && editItem.mergeKey ? editItem.mergeKey : "";
  const names = [...new Set(allItems().map(x => x.item.name))].sort((a, b) => a.localeCompare(b, "fr"));
  $("mergeOptions").innerHTML = names.map(n => `<option value="${esc(n)}"></option>`).join("");

  fillSelect($("itemAisle"), AISLES, isEdit ? editItem.aisle : (aisle || "Épicerie / garde-manger"));
  fillSelect($("itemColor"), COLOR_OPTIONS, isEdit ? (colorOf(editItem) || "none") : "none");
  fillSelect($("itemStore"), [...storeOptions(), { value: "__new__", label: "+ Nouvelle épicerie…" }], isEdit ? (editItem.store || "") : (store != null ? store : ""));
  $("newStoreWrap").style.display = "none";
  $("newStoreName").value = "";
  $("itemStore").dataset.touched = isEdit || store != null ? "1" : "";
  const g = generalRecipe();
  fillSelect($("itemRecipe"), recipeOptions(), recipeId || (g && g.id) || "");

  const meta = [];
  if (isEdit) {
    if (editItem.createdBy) meta.push(`Ajouté par <strong>${esc(editItem.createdBy)}</strong>${editItem.createdAt && editItem.createdBy !== SEED_AUTHOR ? ` ${esc(fmtWhen(editItem.createdAt))}` : ""}`);
    if (editItem.updatedBy && editItem.updatedBy !== editItem.createdBy) meta.push(`modifié par <strong>${esc(editItem.updatedBy)}</strong> ${esc(fmtWhen(editItem.updatedAt))}`);
    if (editItem.checked && editItem.checkedBy) meta.push(`coché par <strong>${esc(editItem.checkedBy)}</strong> ${esc(fmtWhen(editItem.checkedAt))}`);
  }
  $("itemMeta").innerHTML = meta.join(" · ");

  openModal("itemModal");
  setTimeout(() => $("itemName").focus(), 40);
}

function resolveMergeKey(name) {
  const inp = $("itemMerge");
  const val = inp.value.trim();
  if (!val) return null;
  if (val === inp.dataset.original && inp.dataset.originalKey) return inp.dataset.originalKey;
  const match = allItems().find(({ item }) => norm(item.name) === norm(val));
  const key = match ? mergeKeyOf(match.item) : itemKey(val);
  return key === itemKey(name) ? null : key;
}

function addStructRow(name = "", qty = "", aisle = "") {
  const container = $("structuredRows");
  const row = document.createElement("div");
  row.className = "structured-row";

  const nInp = document.createElement("input");
  nInp.type = "text";
  nInp.className = "form-input sr-name";
  nInp.placeholder = "Ingrédient";
  nInp.value = name;

  const qInp = document.createElement("input");
  qInp.type = "text";
  qInp.className = "form-input sr-qty";
  qInp.placeholder = "Qté";
  qInp.value = qty;

  const aSel = document.createElement("select");
  aSel.className = "form-select sr-aisle";
  fillSelect(aSel, AISLES, aisle || "Épicerie / garde-manger");

  nInp.addEventListener("input", () => {
    const d = detectAisle(nInp.value, "");
    if (d) aSel.value = d;
  });

  const del = document.createElement("button");
  del.type = "button";
  del.className = "icon-btn danger";
  del.innerHTML = "&times;";
  del.addEventListener("click", () => row.remove());

  row.append(nInp, qInp, aSel, del);
  container.appendChild(row);
}

function mealOptions(withNew = true) {
  const opts = state.meals.map(m => ({ value: m.id, label: m.title }));
  if (withNew) opts.push({ value: "__new__", label: "+ Créer un nouveau repas…" });
  return opts;
}

function openRecipeModal({ editRecipe = null, mealId = "" }) {
  const isEdit = !!editRecipe;
  $("recipeModalTitle").textContent = isEdit ? "Modifier la recette" : "Nouvelle recette";
  $("recipeSubmitBtn").textContent = isEdit ? "Enregistrer" : "Créer la recette";
  $("recipeEditId").value = isEdit ? editRecipe.id : "";
  $("recipeTitle").value = isEdit ? editRecipe.title : "";
  $("recipeBulk").value = "";
  $("structuredRows").innerHTML = "";
  $("newMealWrap").style.display = "none";
  $("newMealTitle").value = "";
  $("recipeNewIngredientsSection").style.display = isEdit ? "none" : "block";
  $("recipeMealWrap").style.display = isEdit && editRecipe.isGeneral ? "none" : "block";
  fillSelect($("recipeMeal"), mealOptions(), isEdit ? editRecipe.mealId : (mealId || (state.meals[0] && state.meals[0].id) || "__new__"));
  if ($("recipeMeal").value === "__new__") $("newMealWrap").style.display = "block";
  $("recipeMeta").innerHTML = isEdit && editRecipe.createdBy
    ? `Créée par <strong>${esc(editRecipe.createdBy)}</strong>${editRecipe.updatedBy && editRecipe.updatedBy !== editRecipe.createdBy ? ` · modifiée par <strong>${esc(editRecipe.updatedBy)}</strong>` : ""}`
    : "";
  openModal("recipeModal");
  setTimeout(() => $("recipeTitle").focus(), 40);
}

// Ligne « Nom — quantité » ou « Nom : quantité »
function splitBulkLine(line) {
  const clean = line.replace(/^[-•*]\s*/, "").trim();
  const m = clean.match(/^(.+?)\s+[—–-]\s+(.+)$/) || clean.match(/^(.+?)\s*:\s+(.+)$/);
  if (m) return { name: m[1].trim(), qty: m[2].trim() };
  return { name: clean, qty: "" };
}

// ==================== RENDU : LIGNE D'ARTICLE ====================
function buildItemRow(item, recipe) {
  const li = document.createElement("li");
  li.className = "item-row";
  if (item.checked) li.classList.add("is-checked");
  const color = colorOf(item);
  if (color) li.classList.add(`hl-${color}`);

  const chk = document.createElement("input");
  chk.type = "checkbox";
  chk.className = "item-checkbox";
  chk.id = `chk-${item.id}`;
  chk.checked = !!item.checked;
  chk.addEventListener("change", () => {
    doOp("checkItems", { ids: [item.id], checked: chk.checked, label: item.name });
  });

  const label = document.createElement("label");
  label.className = "item-label";
  label.htmlFor = chk.id;

  const mainLine = document.createElement("div");
  mainLine.className = "item-main-line";
  const nameSpan = document.createElement("span");
  nameSpan.className = "item-name";
  nameSpan.textContent = item.name;
  mainLine.appendChild(nameSpan);
  if (item.qty) {
    const qtySpan = document.createElement("span");
    qtySpan.className = "item-qty";
    qtySpan.textContent = `— ${item.qty}`;
    mainLine.appendChild(qtySpan);
  }
  label.appendChild(mainLine);

  if (item.note) {
    const noteEl = document.createElement("span");
    noteEl.className = "item-note-text";
    noteEl.textContent = item.note;
    label.appendChild(noteEl);
  }

  const badges = document.createElement("div");
  badges.className = "badges-line";
  const key = mergeKeyOf(item);
  const shared = state.recipes.some(r => !r.excluded && r.items.some(i => i.id !== item.id && mergeKeyOf(i) === key));
  if (shared) {
    const b = document.createElement("span");
    b.className = "badge badge-shared";
    b.textContent = "Partagé";
    b.title = "Aussi dans une autre recette : additionné dans la liste unifiée";
    badges.appendChild(b);
  }
  if (badges.children.length) label.appendChild(badges);

  const metaTxt = itemMetaText(item);
  if (metaTxt) {
    const meta = document.createElement("span");
    meta.className = "item-meta";
    meta.textContent = metaTxt;
    label.appendChild(meta);
  }

  const actions = document.createElement("div");
  actions.className = "item-actions";
  const itemIcon = item.store && logoOf(item.store) ? storeIcon(item.store) : null;
  if (itemIcon) actions.appendChild(itemIcon);
  actions.appendChild(makeStoreSelect(item.store, store => doOp("setStore", { ids: [item.id], store, label: item.name })));

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "icon-btn";
  editBtn.title = "Modifier l'article";
  editBtn.innerHTML = svgIcon("edit");
  editBtn.addEventListener("click", () => openItemModal({ editItem: item, recipeId: recipe.id }));

  const delBtn = document.createElement("button");
  delBtn.type = "button";
  delBtn.className = "icon-btn danger";
  delBtn.title = "Supprimer l'article";
  delBtn.innerHTML = svgIcon("trash");
  delBtn.addEventListener("click", () => {
    askConfirm("Supprimer cet article ?", `Retirer « ${item.name} » de « ${recipe.title} » pour tout le monde ?`, "Supprimer", () => {
      doOp("deleteItem", { id: item.id, label: item.name });
      toast("Article supprimé");
    });
  });

  actions.append(editBtn, delBtn);
  li.append(chk, label, actions);
  return li;
}

// ==================== RENDU : CARTE DE RECETTE ====================
function buildRecipeCard(recipe) {
  const card = document.createElement("article");
  card.className = "card";
  const collapsed = !!ui.collapsed[recipe.id];
  if (recipe.wide) card.classList.add("card-wide");
  if (collapsed) card.classList.add("is-collapsed");
  if (recipe.excluded) card.classList.add("is-excluded");

  const total = recipe.items.length;
  const done = recipe.items.filter(i => i.checked).length;

  const header = document.createElement("div");
  header.className = "card-header";
  header.addEventListener("click", e => {
    if (e.target.closest("button")) return;
    ui.collapsed[recipe.id] = !ui.collapsed[recipe.id];
    saveUi();
    card.classList.toggle("is-collapsed", !!ui.collapsed[recipe.id]);
  });

  const left = document.createElement("div");
  left.className = "card-header-left";
  left.innerHTML = `<span class="chevron" aria-hidden="true">${svgIcon("chevron")}</span>`;
  const h3 = document.createElement("h3");
  h3.className = "card-title";
  h3.textContent = recipe.isGeneral ? "Articles sans recette" : recipe.title;
  left.appendChild(h3);

  const right = document.createElement("div");
  right.className = "card-header-right";
  const badge = document.createElement("span");
  badge.className = "count-badge";
  if (recipe.excluded) {
    badge.classList.add("excluded");
    badge.textContent = "Exclue";
  } else {
    badge.textContent = `${done}/${total}`;
    if (total > 0 && done === total) badge.classList.add("done");
  }
  right.appendChild(badge);

  if (!recipe.isGeneral) {
    const editRecBtn = document.createElement("button");
    editRecBtn.type = "button";
    editRecBtn.className = "icon-btn";
    editRecBtn.title = "Modifier la recette";
    editRecBtn.innerHTML = svgIcon("edit");
    editRecBtn.addEventListener("click", e => {
      e.stopPropagation();
      openRecipeModal({ editRecipe: recipe });
    });
    right.appendChild(editRecBtn);

    const delRecBtn = document.createElement("button");
    delRecBtn.type = "button";
    delRecBtn.className = "icon-btn danger";
    delRecBtn.title = "Supprimer cette recette";
    delRecBtn.innerHTML = svgIcon("trash");
    delRecBtn.addEventListener("click", e => {
      e.stopPropagation();
      askConfirm("Supprimer cette recette ?", `Supprimer « ${recipe.title} » et ses ${recipe.items.length} article(s) pour tout le monde ?`, "Supprimer", () => {
        doOp("deleteRecipe", { id: recipe.id, label: recipe.title });
        toast("Recette supprimée");
      });
    });
    right.appendChild(delRecBtn);
  }

  header.append(left, right);
  card.appendChild(header);

  if (recipe.excludable) {
    const bar = document.createElement("div");
    bar.className = "card-special-bar";
    const grp = document.createElement("div");
    grp.className = "special-btn-group";

    if (recipe.excludable) {
      const exBtn = document.createElement("button");
      exBtn.type = "button";
      exBtn.className = "toggle-exclude-btn" + (recipe.excluded ? " active" : "");
      exBtn.textContent = recipe.excluded ? "✓ Déjà préparée (exclue)" : (recipe.excludeLabel || "Déjà préparée (exclure de l'épicerie)");
      exBtn.addEventListener("click", () => {
        doOp("excludeRecipe", { id: recipe.id, excluded: !recipe.excluded, label: recipe.title });
        toast(!recipe.excluded ? "Recette réintégrée dans l'épicerie" : "Recette exclue de la liste d'épicerie");
      });
      grp.appendChild(exBtn);
    }

    bar.appendChild(grp);
    card.appendChild(bar);
  }

  const body = document.createElement("div");
  body.className = "card-body";

  const q = ui.search;
  const visibleItems = recipe.items.filter(it => matchesSearch(it, recipe, q) && matchesFilter(it.checked));

  if (visibleItems.length === 0) {
    const empty = document.createElement("p");
    empty.style.cssText = "font-size:0.86rem;color:var(--ink-faint);font-style:italic;margin:0.25rem 0;";
    empty.textContent = recipe.items.length === 0 && recipe.isGeneral
      ? "Ajoute ici ce qui n'appartient à aucune recette (essuie-tout, café, collations…)."
      : "Aucun article affiché avec les filtres actuels.";
    body.appendChild(empty);
  } else {
    const groups = [];
    const map = {};
    visibleItems.forEach(it => {
      const g = it.group || "";
      if (!map[g]) { map[g] = []; groups.push(g); }
      map[g].push(it);
    });
    groups.forEach(gName => {
      if (gName) {
        const h4 = document.createElement("h4");
        h4.className = "subgroup-title";
        h4.textContent = gName;
        body.appendChild(h4);
      }
      const ul = document.createElement("ul");
      ul.className = "item-list";
      map[gName].forEach(it => ul.appendChild(buildItemRow(it, recipe)));
      body.appendChild(ul);
    });
  }

  const footer = document.createElement("div");
  footer.className = "card-footer-add";
  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "btn btn-sm";
  addBtn.textContent = "+ Article";
  addBtn.addEventListener("click", () => openItemModal({ recipeId: recipe.id }));
  footer.appendChild(addBtn);
  body.appendChild(footer);

  card.appendChild(body);
  return card;
}

function sectionHeader(title, done, total, extraBtn) {
  const head = document.createElement("div");
  head.className = "meal-section-header";
  const h2 = document.createElement("h2");
  h2.className = "meal-section-title";
  h2.textContent = title;
  head.appendChild(h2);
  const meta = document.createElement("div");
  meta.className = "meal-section-meta";
  const span = document.createElement("span");
  span.textContent = `${done}/${total} articles`;
  meta.appendChild(span);
  if (extraBtn) meta.appendChild(extraBtn);
  head.appendChild(meta);
  return head;
}

function smallBtn(text, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn btn-sm";
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}

// ==================== VUE « PAR RECETTE » ====================
function renderRecipeView(main) {
  const g = generalRecipe();
  if (g) {
    const sec = document.createElement("section");
    sec.className = "meal-section general-section";
    sec.appendChild(sectionHeader("Général", g.items.filter(i => i.checked).length, g.items.length, smallBtn("+ Article", () => openItemModal({ recipeId: g.id }))));
    const grid = document.createElement("div");
    grid.className = "cards-grid";
    grid.appendChild(buildRecipeCard(g));
    sec.appendChild(grid);
    main.appendChild(sec);
  }

  const groups = state.meals.map(m => ({ meal: m, recs: state.recipes.filter(r => r.mealId === m.id && !r.isGeneral) }));
  const orphans = state.recipes.filter(r => !r.isGeneral && !state.meals.some(m => m.id === r.mealId));
  if (orphans.length) groups.push({ meal: { id: "", title: "Autres recettes" }, recs: orphans });

  groups.forEach(({ meal, recs }) => {
    if (recs.length === 0) return;
    const sec = document.createElement("section");
    sec.className = "meal-section";
    let total = 0, done = 0;
    recs.forEach(r => {
      if (r.excluded) return;
      total += r.items.length;
      done += r.items.filter(i => i.checked).length;
    });
    sec.appendChild(sectionHeader(meal.title, done, total, smallBtn("+ Recette", () => openRecipeModal({ mealId: meal.id }))));
    const grid = document.createElement("div");
    grid.className = "cards-grid";
    recs.forEach(r => grid.appendChild(buildRecipeCard(r)));
    sec.appendChild(grid);
    main.appendChild(sec);
  });
}

// ==================== VUE « PAR REPAS » ====================
function renderMealView(main) {
  const q = ui.search;
  const groups = [];
  const g = generalRecipe();
  if (g) groups.push({ meal: { title: "Général (sans recette)" }, recs: [g] });
  state.meals.forEach(m => groups.push({ meal: m, recs: state.recipes.filter(r => r.mealId === m.id && !r.isGeneral) }));

  groups.forEach(({ meal, recs }) => {
    if (recs.length === 0) return;
    let total = 0, done = 0;
    recs.forEach(r => {
      if (r.excluded) return;
      total += r.items.length;
      done += r.items.filter(i => i.checked).length;
    });
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    const card = document.createElement("section");
    card.className = "meal-summary-card";
    card.innerHTML = `
      <div class="meal-summary-head">
        <h2 class="meal-summary-title">${esc(meal.title)}</h2>
        <span class="count-badge ${total > 0 && done === total ? "done" : ""}">${done}/${total} (${pct} %)</span>
      </div>
      <div class="mini-progress"><div class="mini-progress-fill" style="width:${pct}%"></div></div>
    `;

    recs.forEach(r => {
      const visible = r.items.filter(it => matchesSearch(it, r, q) && matchesFilter(it.checked));
      if (visible.length === 0 && (q || ui.filterMode !== "all" || r.isGeneral)) return;
      const block = document.createElement("div");
      block.className = "meal-recipe-block" + (r.excluded ? " is-excluded" : "");
      const rd = r.items.filter(i => i.checked).length;
      block.innerHTML = `
        <div class="meal-recipe-title">
          <span>${esc(r.isGeneral ? "Articles sans recette" : r.title)}</span>
          <span class="count-badge ${r.excluded ? "excluded" : ""}">${r.excluded ? "Exclue" : `${rd}/${r.items.length}`}</span>
        </div>
      `;
      const ul = document.createElement("ul");
      ul.className = "item-list";
      visible.forEach(it => ul.appendChild(buildItemRow(it, r)));
      block.appendChild(ul);
      card.appendChild(block);
    });
    main.appendChild(card);
  });
}

// ==================== LISTE UNIFIÉE (FUSION DES QUANTITÉS) ====================
function buildEntries({ byStore = false } = {}) {
  const index = new Map();
  const list = [];
  const q = ui.search;
  state.recipes.forEach(recipe => {
    if (recipe.excluded) return;
    recipe.items.forEach(item => {
      if (!matchesSearch(item, recipe, q)) return;
      const base = mergeKeyOf(item);
      const key = byStore ? `${item.store || ""}|${base}` : base;
      let e = index.get(key);
      if (!e) {
        e = { key, name: item.name, aisle: AISLES.includes(item.aisle) ? item.aisle : "Épicerie / garde-manger", occurrences: [] };
        index.set(key, e);
        list.push(e);
      }
      e.occurrences.push({ recipe, item });
    });
  });
  list.forEach(e => {
    e.qty = combineQtys(e.occurrences.map(o => o.item.qty));
    e.stores = [...new Set(e.occurrences.map(o => o.item.store || ""))];
    e.checkedCount = e.occurrences.filter(o => o.item.checked).length;
    e.allDone = e.checkedCount === e.occurrences.length;
    e.someDone = e.checkedCount > 0 && !e.allDone;
    e.ids = e.occurrences.map(o => o.item.id);
    e.store = e.stores.length === 1 ? e.stores[0] : null;
  });
  return list;
}

function buildEntryRow(entry, { showStoreBadge = false } = {}) {
  const li = document.createElement("li");
  li.className = "item-row" + (entry.allDone ? " is-checked" : "");
  const entryColor = entry.occurrences.map(o => colorOf(o.item)).find(Boolean);
  if (entryColor) li.classList.add(`hl-${entryColor}`);

  const chk = document.createElement("input");
  chk.type = "checkbox";
  chk.className = "item-checkbox";
  chk.id = `u-${entry.key}`.replace(/[^A-Za-z0-9_-]/g, "_");
  chk.checked = entry.allDone;
  chk.indeterminate = entry.someDone;
  chk.addEventListener("change", () => {
    doOp("checkItems", { ids: entry.ids, checked: !entry.allDone, label: entry.name });
  });

  const label = document.createElement("label");
  label.className = "item-label";
  label.htmlFor = chk.id;

  const line = document.createElement("div");
  line.className = "item-main-line";
  const nameSpan = document.createElement("span");
  nameSpan.className = "item-name";
  nameSpan.textContent = entry.name;
  line.appendChild(nameSpan);
  if (entry.qty) {
    const qSpan = document.createElement("span");
    qSpan.className = "item-qty";
    qSpan.textContent = `— ${entry.qty}`;
    line.appendChild(qSpan);
  }
  label.appendChild(line);

  const badges = document.createElement("div");
  badges.className = "badges-line";
  if (entry.occurrences.length > 1) {
    const recipeCount = new Set(entry.occurrences.map(o => o.recipe.id)).size;
    const mb = document.createElement("span");
    mb.className = "badge badge-shared";
    mb.textContent = recipeCount > 1 ? `×${recipeCount} recettes` : `×${entry.occurrences.length}`;
    badges.appendChild(mb);
  }
  if (showStoreBadge && entry.stores.length > 1) {
    entry.stores.forEach(s => {
      const sb = document.createElement("span");
      sb.className = "store-badge";
      sb.dataset.store = s;
      sb.textContent = storeLabel(s);
      badges.appendChild(sb);
    });
  }
  if (entry.occurrences.length === 1) {
    const o = entry.occurrences[0];
    const sb = document.createElement("span");
    sb.className = "badge";
    sb.textContent = o.recipe.isGeneral ? "Général" : o.recipe.title;
    badges.appendChild(sb);
  }
  label.appendChild(badges);

  if (entry.occurrences.length > 1) {
    const src = document.createElement("span");
    src.className = "item-sources";
    src.innerHTML = entry.occurrences
      .map(o => `<b>${esc(o.recipe.isGeneral ? "Général" : o.recipe.title)}</b> : ${esc(o.item.qty || "—")}`)
      .join(" · ");
    label.appendChild(src);
  }
  const notes = [...new Set(entry.occurrences.map(o => o.item.note).filter(Boolean))];
  if (notes.length && entry.occurrences.length === 1) {
    const n = document.createElement("span");
    n.className = "item-note-text";
    n.textContent = notes.join(" · ");
    label.appendChild(n);
  }
  const checkers = [...new Set(entry.occurrences.filter(o => o.item.checked && o.item.checkedBy).map(o => o.item.checkedBy))];
  const metaTxt = checkers.length ? `Coché par ${checkers.join(", ")}` : (entry.occurrences.length === 1 ? itemMetaText(entry.occurrences[0].item) : "");
  if (metaTxt) {
    const meta = document.createElement("span");
    meta.className = "item-meta";
    meta.textContent = metaTxt;
    label.appendChild(meta);
  }

  const actions = document.createElement("div");
  actions.className = "item-actions";
  const entryIcon = entry.store && logoOf(entry.store) ? storeIcon(entry.store) : null;
  if (entryIcon) actions.appendChild(entryIcon);
  actions.appendChild(makeStoreSelect(entry.store, store => doOp("setStore", { ids: entry.ids, store, label: entry.name }), { mixed: entry.store === null }));
  if (entry.occurrences.length === 1) {
    const o = entry.occurrences[0];
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "icon-btn";
    editBtn.title = "Modifier l'article";
    editBtn.innerHTML = svgIcon("edit");
    editBtn.addEventListener("click", () => openItemModal({ editItem: o.item, recipeId: o.recipe.id }));
    actions.appendChild(editBtn);
  }
  const delBtn = document.createElement("button");
  delBtn.type = "button";
  delBtn.className = "icon-btn danger";
  delBtn.title = "Supprimer l'article";
  delBtn.innerHTML = svgIcon("trash");
  delBtn.addEventListener("click", () => {
    const names = [...new Set(entry.occurrences.map(o => (o.recipe.isGeneral ? "Général" : o.recipe.title)))];
    const where = names.length > 1 ? `de ses ${names.length} recettes (${names.join(", ")})` : `de « ${names[0]} »`;
    askConfirm("Supprimer cet article ?", `Retirer « ${entry.name} » ${where} pour tout le monde ?`, "Supprimer", () => {
      doOp("deleteItems", { ids: entry.ids, label: entry.name });
      toast("Article supprimé");
    });
  });
  actions.appendChild(delBtn);

  li.append(chk, label, actions);
  return li;
}

function entryCard(title, entries, { addOpts = {}, groupByAisle = false, showStoreBadge = false, store = null } = {}) {
  const card = document.createElement("article");
  card.className = "card";
  const doneCount = entries.filter(e => e.allDone).length;
  const header = document.createElement("div");
  header.className = "card-header";
  header.innerHTML = `
    <div class="card-header-left"><h3 class="card-title">${esc(title)}</h3></div>
    <div class="card-header-right">
      <span class="count-badge ${doneCount === entries.length ? "done" : ""}">${doneCount}/${entries.length}</span>
    </div>
  `;
  const addBtn = smallBtn("+ Article", e => {
    e.stopPropagation();
    openItemModal(addOpts);
  });
  header.querySelector(".card-header-right").appendChild(addBtn);
  const icon = store ? storeIcon(store, { large: true }) : null;
  if (icon) {
    const h3 = header.querySelector(".card-title");
    h3.style.display = "flex";
    h3.style.alignItems = "center";
    h3.prepend(icon);
  }
  card.appendChild(header);

  const body = document.createElement("div");
  body.className = "card-body";
  if (groupByAisle) {
    AISLES.forEach(a => {
      const sub = entries.filter(e => e.aisle === a);
      if (!sub.length) return;
      const h4 = document.createElement("h4");
      h4.className = "subgroup-title";
      h4.textContent = a;
      body.appendChild(h4);
      const ul = document.createElement("ul");
      ul.className = "item-list";
      sub.forEach(e => ul.appendChild(buildEntryRow(e, { showStoreBadge })));
      body.appendChild(ul);
    });
  } else {
    const ul = document.createElement("ul");
    ul.className = "item-list";
    entries.forEach(e => ul.appendChild(buildEntryRow(e, { showStoreBadge })));
    body.appendChild(ul);
  }
  card.appendChild(body);
  return card;
}

function renderUnifiedView(main) {
  const intro = document.createElement("p");
  intro.className = "view-intro";
  intro.textContent = "Chaque article n'apparaît qu'une fois : les quantités des recettes sont additionnées. Cocher ici coche l'article dans toutes ses recettes.";
  main.appendChild(intro);

  const entries = buildEntries().filter(e => matchesFilter(e.allDone));
  const grid = document.createElement("div");
  grid.className = "cards-grid";
  AISLES.forEach(aisle => {
    const list = entries.filter(e => e.aisle === aisle);
    if (!list.length) return;
    grid.appendChild(entryCard(aisle, list, { addOpts: { aisle }, showStoreBadge: true }));
  });
  if (!grid.children.length) {
    main.insertAdjacentHTML("beforeend", `<div class="empty-state">Aucun article à afficher avec les filtres sélectionnés.</div>`);
  } else {
    main.appendChild(grid);
  }
}

// ==================== VUE « PAR ÉPICERIE » ====================
function renderStoreView(main) {
  const all = buildEntries({ byStore: true });
  const storeKeys = [...allStores(), ""];

  const row = document.createElement("div");
  row.className = "subfilter-row";
  const pill = (value, text) => {
    const remaining = all.filter(e => (value === "all" || (e.stores[0] || "") === value) && !e.allDone).length;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pill-btn" + (ui.storeFilter === value ? " active" : "");
    b.textContent = `${text} (${remaining})`;
    b.addEventListener("click", () => {
      ui.storeFilter = value;
      saveUi();
      render();
    });
    return b;
  };
  row.appendChild(pill("all", "Toutes"));
  storeKeys.forEach(s => row.appendChild(pill(s, storeLabel(s))));
  main.appendChild(row);

  const entries = all.filter(e => matchesFilter(e.allDone));
  const grid = document.createElement("div");
  grid.className = "cards-grid";
  storeKeys.forEach(s => {
    if (ui.storeFilter !== "all" && ui.storeFilter !== s) return;
    const list = entries.filter(e => (e.stores[0] || "") === s);
    if (!list.length) return;
    const card = entryCard(storeLabel(s), list, { addOpts: { store: s }, groupByAisle: true, store: s });
    if (ui.storeFilter !== "all") card.classList.add("card-wide");
    grid.appendChild(card);
  });
  if (!grid.children.length) {
    main.insertAdjacentHTML("beforeend", `<div class="empty-state">${ui.storeFilter === "all" ? "Aucun article à afficher." : `Rien à acheter chez ${esc(storeLabel(ui.storeFilter))} avec ces filtres.`}</div>`);
  } else {
    main.appendChild(grid);
  }
}

// ==================== RENDU GLOBAL ====================
function requestRender(force = false) {
  const active = document.activeElement;
  if (!force && active && $("mainContent").contains(active) && (active.tagName === "SELECT" || active.tagName === "INPUT")) {
    pendingRender = true;
    return;
  }
  render();
}

function render() {
  pendingRender = false;
  const main = $("mainContent");
  const scrollY = window.scrollY;
  main.innerHTML = "";

  document.querySelectorAll(".tab-btn").forEach(btn => {
    const active = btn.dataset.tab === ui.activeTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".pill-btn[data-filter]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === ui.filterMode);
  });
  $("searchClear").classList.toggle("show", !!ui.search);
  $("whoChip").textContent = me ? `👤 ${me}` : "Moi";

  if (!loaded && !state.recipes.length) {
    main.innerHTML = `<div class="empty-state">Chargement de la liste…</div>`;
  } else if (ui.activeTab === "unified") renderUnifiedView(main);
  else if (ui.activeTab === "store") renderStoreView(main);
  else if (ui.activeTab === "meal") renderMealView(main);
  else renderRecipeView(main);

  updateProgress();
  updateStatus();
  window.scrollTo(0, scrollY);
}

// ==================== HISTORIQUE ====================
function renderHistory() {
  const ul = $("historyList");
  if (!events.length) {
    ul.innerHTML = `<li>Aucun changement pour l'instant.</li>`;
    return;
  }
  ul.innerHTML = events
    .map(e => `<li><time datetime="${esc(e.at)}">${esc(fmtWhen(e.at))}</time><strong>${esc(e.author)}</strong> ${esc(e.summary)}</li>`)
    .join("");
}

// ==================== BIENVENUE (NOM) ====================
function openWelcome() {
  $("welcomeName").value = me;
  $("welcomeCodeWrap").style.display = needCode ? "block" : "none";
  $("welcomeCode").required = needCode;
  openModal("welcomeModal");
  setTimeout(() => (me ? $("welcomeCode") : $("welcomeName")).focus(), 60);
}

// ==================== PARAMÈTRES ====================
let logoTarget = "";
function renderLogoRows() {
  const wrap = $("logoRows");
  wrap.innerHTML = "";
  allStores().forEach(store => {
    const row = document.createElement("div");
    row.className = "logo-row";
    row.appendChild(storeIcon(store, { large: true }));
    const name = document.createElement("span");
    name.className = "logo-name";
    name.textContent = store;
    row.appendChild(name);
    row.appendChild(smallBtn(logoOf(store) ? "Changer" : "Choisir", () => {
      logoTarget = store;
      $("logoInput").click();
    }));
    if (logos[store]) {
      const rm = smallBtn("Retirer", async () => {
        try {
          await api("/api/settings", { method: "POST", body: { removeLogo: store } });
          delete logos[store];
          renderLogoRows();
          render();
          toast(`Logo de ${store} retiré`);
        } catch (err) {
          toast(err.message);
        }
      });
      row.appendChild(rm);
    }
    wrap.appendChild(row);
  });
}

function logoFromFile(file, side = 128) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, side / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      let data = canvas.toDataURL("image/png");
      if (data.length > 85000) data = canvas.toDataURL("image/jpeg", 0.85);
      resolve(data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image illisible"));
    };
    img.src = url;
  });
}

async function openSettings() {
  $("setName").value = me;
  $("setKey").value = "";
  $("setKeyStatus").textContent = "Lecture…";
  $("setRemoveKey").style.display = "none";
  renderLogoRows();
  openModal("settingsModal");
  try {
    const s = await api("/api/settings");
    $("setModel").value = s.model || "";
    $("setModel").placeholder = s.defaultModel || "gpt-4o-mini";
    if (s.hasKey) {
      $("setKeyStatus").textContent = s.fromEnv
        ? "La clé configurée dans Vercel (OPEN_AI_KEY) est utilisée. Entre une autre clé ici seulement pour la remplacer."
        : `Clé enregistrée : ${s.keyHint}${s.keyUpdatedBy ? ` (par ${s.keyUpdatedBy})` : ""}. Laisse vide pour la garder.${s.hasEnvKey ? " Si tu la retires, la clé de Vercel reprend le relais." : ""}`;
      $("setRemoveKey").style.display = s.fromEnv ? "none" : "";
    } else {
      $("setKeyStatus").textContent = "Aucune clé enregistrée. Crée-en une sur platform.openai.com, section API keys.";
    }
  } catch (err) {
    $("setKeyStatus").textContent = `Impossible de lire les paramètres : ${err.message}`;
  }
}

// ==================== IMPORT IA ====================
let aiImages = [];
let aiResult = null;

function resetAi() {
  aiImages = [];
  aiResult = null;
  $("aiThumbs").innerHTML = "";
  $("aiText").value = "";
  $("aiStepInput").style.display = "block";
  $("aiStepReview").style.display = "none";
  $("aiAnalyzeBtn").disabled = false;
  $("aiAnalyzeBtn").textContent = "Analyser";
}

function downscale(file, maxSide = 1600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image illisible"));
    };
    img.src = url;
  });
}

const MAX_AI_FILES = 4;
const MAX_PDF_BYTES = 3 * 1024 * 1024;

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function readAsText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

function isPdf(f) {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}
function isText(f) {
  return f.type.startsWith("text/") || /\.(txt|md)$/i.test(f.name);
}

async function addAiFiles(files) {
  for (const f of [...files]) {
    try {
      if (isText(f)) {
        const txt = (await readAsText(f)).trim();
        if (txt) {
          const area = $("aiText");
          area.value = (area.value.trim() ? `${area.value.trim()}\n\n` : "") + txt.slice(0, 20000);
          toast(`Texte de « ${f.name} » ajouté`);
        }
        continue;
      }
      if (aiImages.length >= MAX_AI_FILES) {
        toast(`${MAX_AI_FILES} fichiers au maximum`);
        break;
      }
      if (isPdf(f)) {
        if (f.size > MAX_PDF_BYTES) {
          toast(`« ${f.name} » dépasse 3 Mo : envoie plutôt des captures des pages utiles`);
          continue;
        }
        aiImages.push({ kind: "pdf", name: f.name, data: await readAsDataUrl(f) });
      } else if (f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name)) {
        aiImages.push({ kind: "image", name: f.name, data: await downscale(f) });
      } else {
        toast(`« ${f.name} » : format non pris en charge (image, PDF ou texte)`);
      }
    } catch {
      toast(`« ${f.name} » n'a pas pu être lue`);
    }
  }
  renderAiThumbs();
}

function renderAiThumbs() {
  const wrap = $("aiThumbs");
  wrap.innerHTML = "";
  aiImages.forEach((entry, i) => {
    const fig = document.createElement("figure");
    if (entry.kind === "pdf") {
      const box = document.createElement("div");
      box.className = "file-thumb";
      box.innerHTML = `<strong>PDF</strong>${esc(entry.name)}`;
      fig.appendChild(box);
    } else {
      const img = document.createElement("img");
      img.src = entry.data;
      img.alt = entry.name || `Image ${i + 1}`;
      fig.appendChild(img);
    }
    const del = document.createElement("button");
    del.type = "button";
    del.innerHTML = "&times;";
    del.setAttribute("aria-label", "Retirer le fichier");
    del.addEventListener("click", () => {
      aiImages.splice(i, 1);
      renderAiThumbs();
    });
    fig.appendChild(del);
    wrap.appendChild(fig);
  });
}

async function analyzeAi() {
  const text = $("aiText").value.trim();
  if (!aiImages.length && !text) {
    toast("Ajoute une image ou colle un texte");
    return;
  }
  const btn = $("aiAnalyzeBtn");
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>Analyse…`;
  try {
    const images = aiImages.filter(e => e.kind === "image").map(e => e.data);
    const files = aiImages.filter(e => e.kind === "pdf").map(e => ({ name: e.name, data: e.data }));
    const size = images.reduce((a, d) => a + d.length, 0) + files.reduce((a, f) => a + f.data.length, 0) + text.length;
    if (size > 4200000) {
      toast("C'est trop lourd pour un envoi : retire un fichier et réessaie");
      return;
    }
    aiResult = await api("/api/extract", { method: "POST", body: { images, files, text } });
    if (!aiResult.items.length) {
      toast("Aucun ingrédient trouvé dans ce document");
      return;
    }
    showAiReview();
  } catch (err) {
    if (handleAuthError(err)) return;
    if (err.data && err.data.needKey) {
      closeModal("aiModal");
      toast("Ajoute d'abord une clé OpenAI");
      openSettings();
      return;
    }
    toast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Analyser";
  }
}

function aiRow(it) {
  const row = document.createElement("div");
  row.className = "ai-row";
  const chk = document.createElement("input");
  chk.type = "checkbox";
  chk.checked = true;
  chk.className = "ai-on";
  chk.setAttribute("aria-label", "Inclure");
  chk.addEventListener("change", () => row.classList.toggle("off", !chk.checked));
  const name = document.createElement("input");
  name.className = "form-input ai-name";
  name.value = it.name || "";
  name.placeholder = "Article";
  const qty = document.createElement("input");
  qty.className = "form-input ai-qty";
  qty.value = it.qty || "";
  qty.placeholder = "Qté";
  const aisle = document.createElement("select");
  aisle.className = "form-select ai-aisle";
  fillSelect(aisle, AISLES, it.aisle || detectAisle(it.name));
  const store = document.createElement("select");
  store.className = "form-select ai-store";
  fillSelect(store, storeOptions(), it.store || "");
  const note = document.createElement("input");
  note.className = "form-input ai-note";
  note.value = it.note || "";
  note.placeholder = "Note";
  row.dataset.group = it.group || "";
  name.addEventListener("input", () => {
    const d = detectAisle(name.value, "");
    if (d) aisle.value = d;
  });
  row.append(chk, name, qty, aisle, store, note);
  return row;
}

function showAiReview() {
  $("aiStepInput").style.display = "none";
  $("aiStepReview").style.display = "block";
  const targetOpts = [{ value: "__new__", label: "Une nouvelle recette" }, ...recipeOptions()];
  fillSelect($("aiTarget"), targetOpts, "__new__");
  fillSelect($("aiMeal"), mealOptions(), (state.meals[0] && state.meals[0].id) || "__new__");
  $("aiRecipeTitle").value = aiResult.title || "";
  $("aiNewMeal").value = "";
  updateAiTargetUi();
  const rows = $("aiRows");
  rows.innerHTML = "";
  aiResult.items.forEach(it => rows.appendChild(aiRow(it)));
  $("aiCount").textContent = `${aiResult.items.length} article(s) trouvé(s) — décoche ce que tu as déjà`;
}

function updateAiTargetUi() {
  const isNew = $("aiTarget").value === "__new__";
  $("aiTitleWrap").style.display = isNew ? "block" : "none";
  $("aiMealWrap").style.display = isNew ? "block" : "none";
  $("aiNewMealWrap").style.display = isNew && $("aiMeal").value === "__new__" ? "block" : "none";
}

function confirmAi() {
  const items = [];
  $("aiRows").querySelectorAll(".ai-row").forEach(row => {
    if (!row.querySelector(".ai-on").checked) return;
    const name = row.querySelector(".ai-name").value.trim();
    if (!name) return;
    items.push({
      id: uid("it"),
      name,
      qty: row.querySelector(".ai-qty").value.trim(),
      aisle: row.querySelector(".ai-aisle").value,
      store: row.querySelector(".ai-store").value,
      note: row.querySelector(".ai-note").value.trim(),
      group: row.dataset.group || ""
    });
  });
  if (!items.length) {
    toast("Aucun article coché");
    return;
  }
  const target = $("aiTarget").value;
  if (target === "__new__") {
    const title = $("aiRecipeTitle").value.trim();
    if (!title) {
      $("aiRecipeTitle").focus();
      toast("Donne un nom à la recette");
      return;
    }
    let mealId = $("aiMeal").value;
    let newMeal = null;
    if (mealId === "__new__") {
      const t = $("aiNewMeal").value.trim();
      if (!t) {
        $("aiNewMeal").focus();
        return;
      }
      newMeal = { id: uid("meal"), title: t };
      mealId = newMeal.id;
    }
    doOp("addRecipe", { recipe: { id: uid("rec"), mealId, title }, newMeal, items });
    toast(`Recette « ${title} » ajoutée (${items.length} articles)`);
  } else {
    const r = state.recipes.find(x => x.id === target);
    doOp("addItems", { recipeId: target, items, label: r ? (r.isGeneral ? "Général" : r.title) : "" });
    toast(`${items.length} article(s) ajouté(s)`);
  }
  closeModal("aiModal");
  resetAi();
}

// ==================== ÉVÉNEMENTS ====================
function bindEvents() {
  $("btnAddItemGlobal").addEventListener("click", () => openItemModal({}));
  $("btnNewRecipeGlobal").addEventListener("click", () => openRecipeModal({}));
  $("btnAiImport").addEventListener("click", () => {
    resetAi();
    openModal("aiModal");
  });
  $("whoChip").addEventListener("click", openWelcome);

  document.querySelectorAll("[data-close]").forEach(btn => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-backdrop").forEach(bd => {
    bd.addEventListener("click", e => {
      if (e.target === bd && bd.id !== "welcomeModal") bd.classList.remove("open");
    });
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".modal-backdrop.open").forEach(bd => {
      if (bd.id !== "welcomeModal" || me) bd.classList.remove("open");
    });
  });

  $("confirmOkBtn").addEventListener("click", () => {
    closeModal("confirmModal");
    if (typeof confirmFn === "function") {
      const fn = confirmFn;
      confirmFn = null;
      fn();
    }
  });

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      ui.activeTab = btn.dataset.tab;
      saveUi();
      render();
    });
  });
  document.querySelectorAll(".pill-btn[data-filter]").forEach(btn => {
    btn.addEventListener("click", () => {
      ui.filterMode = btn.dataset.filter;
      saveUi();
      render();
    });
  });

  const searchInp = $("searchInput");
  searchInp.addEventListener("input", () => {
    ui.search = searchInp.value;
    render();
  });
  $("searchClear").addEventListener("click", () => {
    searchInp.value = "";
    ui.search = "";
    render();
    searchInp.focus();
  });

  $("btnExpandAll").addEventListener("click", () => {
    ui.collapsed = {};
    saveUi();
    render();
  });
  $("btnCollapseAll").addEventListener("click", () => {
    state.recipes.forEach(r => { ui.collapsed[r.id] = true; });
    saveUi();
    render();
  });
  $("btnHistory").addEventListener("click", () => {
    renderHistory();
    openModal("historyModal");
  });
  $("btnSettings").addEventListener("click", openSettings);
  $("btnPrint").addEventListener("click", () => window.print());

  $("btnExport").addEventListener("click", () => {
    const data = { version: 4, exportedAt: new Date().toISOString(), meals: state.meals, recipes: state.recipes };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "liste_epicerie.json";
    a.click();
    URL.revokeObjectURL(url);
    toast("Fichier .json exporté !");
  });

  $("btnImport").addEventListener("click", () => $("importInput").click());
  $("importInput").addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed || !Array.isArray(parsed.meals) || !Array.isArray(parsed.recipes)) {
          toast("Fichier JSON invalide");
          return;
        }
        askConfirm("Remplacer la liste ?", "La sauvegarde remplacera la liste actuelle pour tout le monde.", "Importer", async () => {
          try {
            const data = await api("/api/op", { method: "POST", body: { type: "importState", payload: { meals: parsed.meals, recipes: parsed.recipes }, since: latest } });
            receive(data, { silent: true });
            toast("Sauvegarde importée !");
          } catch (err) {
            toast(`Import impossible : ${err.message}`);
          }
        });
      } catch {
        toast("Erreur de lecture du fichier");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  $("btnReset").addEventListener("click", () => openModal("resetModal"));
  $("btnUncheckAll").addEventListener("click", () => {
    closeModal("resetModal");
    doOp("uncheckAll", {});
    toast("Tous les articles ont été décochés");
  });
  $("btnFactoryReset").addEventListener("click", () => {
    closeModal("resetModal");
    askConfirm("Restaurer la liste de départ ?", "Les recettes et articles ajoutés seront effacés pour tout le monde.", "Restaurer", async () => {
      try {
        const data = await api("/api/op", { method: "POST", body: { type: "factoryReset", payload: {}, since: latest } });
        receive(data, { silent: true });
        toast("Liste de départ restaurée !");
      } catch (err) {
        toast(`Impossible : ${err.message}`);
      }
    });
  });

  // Formulaire Article
  $("itemName").addEventListener("input", e => {
    if ($("itemEditId").value) return;
    const d = detectAisle(e.target.value, "");
    if (d) $("itemAisle").value = d;
    if (!$("itemStore").dataset.touched) $("itemStore").value = detectStore(e.target.value);
  });
  $("itemDeleteBtn").addEventListener("click", () => {
    const id = $("itemEditId").value;
    const f = id ? findItem(state, id) : null;
    if (!f) return;
    askConfirm("Supprimer cet article ?", `Retirer « ${f.item.name} » de « ${f.recipe.isGeneral ? "Général" : f.recipe.title} » pour tout le monde ?`, "Supprimer", () => {
      closeModal("itemModal");
      doOp("deleteItem", { id, label: f.item.name });
      toast("Article supprimé");
    });
  });
  $("itemStore").addEventListener("change", () => {
    $("itemStore").dataset.touched = "1";
    const isNew = $("itemStore").value === "__new__";
    $("newStoreWrap").style.display = isNew ? "block" : "none";
    if (isNew) $("newStoreName").focus();
  });

  $("itemForm").addEventListener("submit", e => {
    e.preventDefault();
    const editId = $("itemEditId").value;
    const name = $("itemName").value.trim();
    if (!name) return;
    let store = $("itemStore").value;
    if (store === "__new__") {
      const typed = $("newStoreName").value.trim().slice(0, 40);
      if (!typed) {
        $("newStoreName").focus();
        return;
      }
      store = allStores().find(x => norm(x) === norm(typed)) || typed;
    }
    const fields = {
      name,
      qty: $("itemQty").value.trim(),
      aisle: $("itemAisle").value,
      store,
      group: $("itemGroup").value.trim(),
      note: $("itemNote").value.trim(),
      mergeKey: resolveMergeKey(name),
      color: $("itemColor").value,
      recipeId: $("itemRecipe").value
    };
    if (editId) {
      doOp("updateItem", { id: editId, item: fields });
      toast("Article modifié");
    } else {
      const r = state.recipes.find(x => x.id === fields.recipeId);
      doOp("addItem", { item: { id: uid("it"), ...fields }, label: r ? (r.isGeneral ? "Général" : r.title) : "" });
      toast(`« ${name} » ajouté !`);
    }
    closeModal("itemModal");
  });

  // Formulaire Recette
  $("recipeMeal").addEventListener("change", e => {
    const isNew = e.target.value === "__new__";
    $("newMealWrap").style.display = isNew ? "block" : "none";
    if (isNew) $("newMealTitle").focus();
  });
  $("btnAddStructRow").addEventListener("click", () => addStructRow());

  $("recipeForm").addEventListener("submit", e => {
    e.preventDefault();
    const editId = $("recipeEditId").value;
    const title = $("recipeTitle").value.trim();
    let mealId = $("recipeMeal").value;
    if (!title) return;
    let newMeal = null;
    if (mealId === "__new__") {
      const newTitle = $("newMealTitle").value.trim();
      if (!newTitle) {
        $("newMealTitle").focus();
        return;
      }
      newMeal = { id: uid("meal"), title: newTitle };
      mealId = newMeal.id;
    }

    if (editId) {
      doOp("updateRecipe", { id: editId, title, mealId, newMeal });
      toast("Recette modifiée");
    } else {
      const items = [];
      const bulk = $("recipeBulk").value.trim();
      if (bulk) {
        bulk.split(/\r?\n/).forEach(line => {
          const { name, qty } = splitBulkLine(line);
          if (!name) return;
          items.push({ id: uid("it"), name, qty, aisle: detectAisle(name), store: detectStore(name), group: "", note: "" });
        });
      }
      document.querySelectorAll("#structuredRows .structured-row").forEach(row => {
        const n = row.querySelector(".sr-name").value.trim();
        if (!n) return;
        items.push({ id: uid("it"), name: n, qty: row.querySelector(".sr-qty").value.trim(), aisle: row.querySelector(".sr-aisle").value, store: detectStore(n), group: "", note: "" });
      });
      doOp("addRecipe", { recipe: { id: uid("rec"), mealId, title }, newMeal, items });
      toast(`Recette « ${title} » ajoutée !`);
    }
    closeModal("recipeModal");
  });

  // Bienvenue
  $("welcomeForm").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("welcomeName").value.trim().slice(0, 60);
    if (!name) return;
    const wasFirst = !me;
    me = name;
    localStorage.setItem(LS.name, me);
    if (needCode) {
      listCode = $("welcomeCode").value.trim();
      if (!listCode) return;
      localStorage.setItem(LS.code, listCode);
      needCode = false;
    }
    closeModal("welcomeModal");
    render();
    if (wasFirst) toast(`Bienvenue ${me} !`);
    await fullSync();
    flush();
  });

  // Paramètres
  $("settingsForm").addEventListener("submit", async e => {
    e.preventDefault();
    const newName = $("setName").value.trim().slice(0, 60);
    if (newName && newName !== me) {
      me = newName;
      localStorage.setItem(LS.name, me);
      render();
    }
    const body = { model: $("setModel").value.trim() };
    const key = $("setKey").value.trim();
    if (key) body.apiKey = key;
    const btn = $("setSaveBtn");
    btn.disabled = true;
    try {
      await api("/api/settings", { method: "POST", body });
      $("setKey").value = "";
      closeModal("settingsModal");
      toast(key ? "Clé OpenAI enregistrée" : "Paramètres enregistrés");
    } catch (err) {
      $("setKeyStatus").textContent = err.message;
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
  $("logoInput").addEventListener("change", async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || !logoTarget) return;
    try {
      const data = await logoFromFile(file);
      await api("/api/settings", { method: "POST", body: { logo: { store: logoTarget, data } } });
      logos[logoTarget] = data;
      renderLogoRows();
      render();
      toast(`Logo de ${logoTarget} enregistré`);
    } catch (err) {
      toast(err.message);
    }
  });
  $("setRemoveKey").addEventListener("click", () => {
    askConfirm("Retirer la clé OpenAI ?", "L'import par IA ne fonctionnera plus jusqu'à l'ajout d'une nouvelle clé.", "Retirer", async () => {
      try {
        await api("/api/settings", { method: "POST", body: { removeKey: true } });
        toast("Clé retirée");
        openSettings();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  // Import IA
  const drop = $("aiDrop");
  drop.addEventListener("click", () => $("aiFiles").click());
  $("aiPickFiles").addEventListener("click", () => $("aiFiles").click());
  $("aiPickPhotos").addEventListener("click", () => $("aiPhotos").click());
  $("aiPhotos").addEventListener("change", e => {
    addAiFiles(e.target.files);
    e.target.value = "";
  });
  drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("aiFiles").click(); } });
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("drag"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", e => {
    e.preventDefault();
    drop.classList.remove("drag");
    addAiFiles(e.dataTransfer.files);
  });
  $("aiFiles").addEventListener("change", e => {
    addAiFiles(e.target.files);
    e.target.value = "";
  });
  document.addEventListener("paste", e => {
    if (!$("aiModal").classList.contains("open") || $("aiStepInput").style.display === "none") return;
    const files = [...(e.clipboardData ? e.clipboardData.files : [])];
    if (files.length) {
      e.preventDefault();
      addAiFiles(files);
    }
  });
  $("aiAnalyzeBtn").addEventListener("click", analyzeAi);
  $("aiBackBtn").addEventListener("click", () => {
    $("aiStepInput").style.display = "block";
    $("aiStepReview").style.display = "none";
  });
  $("aiTarget").addEventListener("change", updateAiTargetUi);
  $("aiMeal").addEventListener("change", updateAiTargetUi);
  $("aiAddRow").addEventListener("click", () => $("aiRows").appendChild(aiRow({ name: "", qty: "" })));
  $("aiConfirmBtn").addEventListener("click", confirmAi);

  // Rendu différé quand un menu de la liste est ouvert
  $("mainContent").addEventListener("focusout", () => {
    setTimeout(() => { if (pendingRender) requestRender(); }, 50);
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) poll();
  });
  window.addEventListener("online", () => { flush(); poll(); });
  window.addEventListener("offline", () => setOnline(false));
}

// ==================== DÉMARRAGE ====================
function boot() {
  const cache = loadJson(LS.cache, null);
  if (cache && cache.state) {
    serverState = cache.state;
    latest = 0; // forcer une lecture complète au démarrage
    events = cache.events || [];
    rebuildState();
    loaded = true;
  }
  bindEvents();
  renderVersion();
  render();
  if (!me) openWelcome();
  else {
    fullSync().then(flush);
  }
  setInterval(poll, POLL_MS);
  setInterval(() => { if ($("historyModal").classList.contains("open")) renderHistory(); }, 30000);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
}

boot();
