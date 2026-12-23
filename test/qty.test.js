import { test } from "node:test";
import assert from "node:assert/strict";
import { combineQtys, itemKey, detectStore, parseNumber } from "../public/js/qty.js";

test("une seule quantité reste telle quelle", () => {
  assert.equal(combineQtys(["1 lb (453 g)"]), "1 lb (453 g)");
});

test("additionne des mesures métriques", () => {
  assert.equal(combineQtys(["250 ml", "125 ml"]), "375 ml");
  assert.equal(combineQtys(["500 g", "1 kg"]), "1,5 kg");
  assert.equal(combineQtys(["1 L", "500 ml"]), "1,5 L");
});

test("additionne les mesures de cuisine", () => {
  assert.equal(combineQtys(["½ tasse (125 ml)", "1 tasse (250 ml)"]), "1 ½ tasse (375 ml)");
  assert.equal(combineQtys(["½ c. à thé", "½ c. à thé", "Au besoin"]), "1 c. à thé (+ au besoin)");
  assert.equal(combineQtys(["2 c. à soupe", "1 c. à thé"]), "2 c. à soupe + 1 c. à thé (35 ml)");
  assert.equal(combineQtys(["1 1/2 tasse", "1/2 tasse"]), "2 tasses (500 ml)");
});

test("livres avec équivalent métrique", () => {
  assert.equal(combineQtys(["1 lb (453 g)", "1 lb (453 g)"]), "2 lb (906 g)");
});

test("contenants et intervalles", () => {
  assert.equal(combineQtys(["1 à 2 paquets", "1 paquet"]), "2 à 3 paquets");
  assert.equal(combineQtys(["2 conserves (5,6 oz / 156 ml)", "1 conserve (5,6 oz / 156 ml)"]), "3 conserves (5,6 oz / 156 ml)");
  assert.equal(combineQtys(["3 oignons", "1"]), "4 oignons");
  assert.equal(combineQtys(["1 petite bouteille", "1 petite bouteille"]), "2 petites bouteilles");
});

test("contenant + mesure donne le total et le nombre de contenants", () => {
  assert.equal(combineQtys(["1 carton (900 ml)", "½ tasse (125 ml)"]), "1,02 L (≈ 2 cartons de 900 ml)");
});

test("le sirop d'érable de deux recettes se combine", () => {
  assert.equal(combineQtys(["Optionnel", "1 bouteille/canne"]), "1 bouteille/canne (+ optionnel)");
  assert.equal(combineQtys(["250 ml", "½ tasse"]), "375 ml");
});

test("douzaine et « ou plus »", () => {
  assert.equal(combineQtys(["1 douzaine (ou plus)", "1"]), "13 (ou plus)");
});

test("texte seulement", () => {
  assert.equal(combineQtys(["Au besoin", "Au besoin"]), "Au besoin");
  assert.equal(combineQtys(["Au besoin", "Au choix"]), "Au besoin + Au choix");
});

test("clé de regroupement", () => {
  assert.equal(itemKey("Œufs"), itemKey("Œuf (gros)"));
  assert.equal(itemKey("Carottes fraîches"), itemKey("carotte fraiche"));
});

test("épicerie détectée", () => {
  assert.equal(detectStore("Vin blanc sec"), "SAQ");
  assert.equal(detectStore("Vinaigre de cidre"), "");
  assert.equal(detectStore("Beurre"), "");
});

test("nombres", () => {
  assert.equal(parseNumber("1 ½"), 1.5);
  assert.equal(parseNumber("5,6"), 5.6);
  assert.equal(parseNumber("3/4"), 0.75);
});
