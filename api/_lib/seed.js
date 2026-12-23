// Liste de départ : la liste d'épicerie de Noël (25 & 26 décembre), reprise du fichier original.

function buildManonLasagnaRecipe() {
  return {
    id: "lasagne-manon",
    mealId: "diner26",
    title: "Lasagne sauce à la viande à la Manon",
    excludable: true,
    excludeLabel: "Déjà préparée (exclure de l'épicerie)",
    excluded: false,
    collapsed: false,
    wide: true,
    isPhotoRecipe: true,
    custom: false,
    items: [
      // SOUS-SECTION "Sauce à la viande" (15 ingrédients)
      { id: "lm-01", name: "Saucisse italienne douce", qty: "1 lb (453 g)", aisle: "Viandes & charcuteries", group: "Sauce à la viande", note: "Annotation manuscrite : douce", checked: false },
      { id: "lm-02", name: "Bœuf haché maigre", qty: "1 lb (453 g)", aisle: "Viandes & charcuteries", group: "Sauce à la viande", photoMark: "check", checked: false },
      { id: "lm-03", name: "Oignon blanc (gros)", qty: "1", aisle: "Fruits & légumes", group: "Sauce à la viande", note: "Haché", photoMark: "check", checked: false },
      { id: "lm-04", name: "Ail frais", qty: "5 gousses", aisle: "Fruits & légumes", group: "Sauce à la viande", note: "Émincées", mergeKey: "ail", photoMark: "tilde", checked: false },
      { id: "lm-05", name: "Tomates en dés (conserve)", qty: "1 conserve (28 oz)", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", photoMark: "tilde", checked: false },
      { id: "lm-06", name: "Pâte de tomate (conserve)", qty: "2 conserves (5,6 oz / 156 ml)", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", checked: false },
      { id: "lm-07", name: "Sauce tomate (conserve)", qty: "1 conserve (15 oz)", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", photoMark: "tilde", checked: false },
      { id: "lm-08", name: "Bouillon de poulet", qty: "½ tasse (125 ml)", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", mergeKey: "bouillon-poulet", photoMark: "check", checked: false },
      { id: "lm-09", name: "Sucre", qty: "2 c. à soupe", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", photoMark: "check", checked: false },
      { id: "lm-10", name: "Basilic frais", qty: "½ tasse (125 ml)", aisle: "Fruits & légumes", group: "Sauce à la viande", photoMark: "tilde", checked: false },
      { id: "lm-11", name: "Graines de fenouil", qty: "1 c. à thé", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", photoMark: "check", checked: false },
      { id: "lm-12", name: "Origan", qty: "1 c. à thé", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", photoMark: "check", checked: false },
      { id: "lm-13", name: "Sel", qty: "½ c. à thé", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", note: "Pour la sauce", mergeKey: "sel", photoMark: "check", checked: false },
      { id: "lm-14", name: "Poivre", qty: "¼ c. à thé", aisle: "Épicerie / garde-manger", group: "Sauce à la viande", note: "Pour la sauce", mergeKey: "poivre", photoMark: "check", checked: false },
      { id: "lm-15", name: "Persil frais", qty: "¼ tasse (65 ml) + 2 c. à soupe", aisle: "Fruits & légumes", group: "Sauce à la viande", checked: false },
      // SOUS-SECTION "Pâtes, fromages & assemblage" (7 ingrédients)
      { id: "lm-16", name: "Pâtes de lasagne", qty: "1 lb (453 g)", aisle: "Épicerie / garde-manger", group: "Pâtes, fromages & assemblage", note: "Annotation manuscrite : cuites dans l'eau", checked: false },
      { id: "lm-17", name: "Fromage ricotta", qty: "850 g", aisle: "Produits laitiers & œufs", group: "Pâtes, fromages & assemblage", photoMark: "pink", checked: false },
      { id: "lm-18", name: "Œuf (gros)", qty: "1", aisle: "Produits laitiers & œufs", group: "Pâtes, fromages & assemblage", note: "Pour le mélange ricotta", mergeKey: "oeufs", photoMark: "pink-check", checked: false },
      { id: "lm-19", name: "Sel", qty: "½ c. à thé", aisle: "Épicerie / garde-manger", group: "Pâtes, fromages & assemblage", note: "Pour le mélange ricotta", mergeKey: "sel", photoMark: "check", checked: false },
      { id: "lm-20", name: "Muscade", qty: "⅛ c. à thé", aisle: "Épicerie / garde-manger", group: "Pâtes, fromages & assemblage", note: "Pour le mélange ricotta", photoMark: "check", checked: false },
      { id: "lm-21", name: "Mozzarella râpée", qty: "453 g", aisle: "Produits laitiers & œufs", group: "Pâtes, fromages & assemblage", photoMark: "tilde", checked: false },
      { id: "lm-22", name: "Parmesan râpé", qty: "1 tasse (250 ml)", aisle: "Produits laitiers & œufs", group: "Pâtes, fromages & assemblage", photoMark: "pink", checked: false }
    ]
  };
}

function createDefaultState() {
  return {
    version: 3,
    meals: [
      { id: "souper25", title: "25 décembre — Souper", custom: false },
      { id: "dej26", title: "26 décembre — Déjeuner", custom: false },
      { id: "diner26", title: "26 décembre — Dîner", custom: false }
    ],
    recipes: [
      {
        id: "dinde-rotie",
        mealId: "souper25",
        title: "Dinde rôtie et sa sauce maison",
        excluded: false,
        collapsed: false,
        wide: true,
        custom: false,
        items: [
          { id: "dr-1", name: "Dinde entière", qty: "~500 g/personne", aisle: "Viandes & charcuteries", note: "Frais ou à décongeler d'avance", checked: false },
          { id: "dr-2", name: "Beurre non salé", qty: "1 bloc (454 g)", aisle: "Produits laitiers & œufs", note: "Ramolli pour beurre composé (partagé)", mergeKey: "beurre", checked: false },
          { id: "dr-3", name: "Herbes fraîches (thym, romarin, sauge, persil)", qty: "1 bouquet", aisle: "Fruits & légumes", note: "Beurre composé + cavité", checked: false },
          { id: "dr-4", name: "Ail frais", qty: "1 tête", aisle: "Fruits & légumes", note: "Beurre composé + cavité", mergeKey: "ail", checked: false },
          { id: "dr-5", name: "Citron ou orange", qty: "1", aisle: "Fruits & légumes", note: "Zeste dans le beurre, fruit dans la cavité", checked: false },
          { id: "dr-6", name: "Épices à volaille (ou paprika)", qty: "Au besoin", aisle: "Épicerie / garde-manger", checked: false },
          { id: "dr-7", name: "Oignon jaune", qty: "1", aisle: "Fruits & légumes", note: "Pour la cavité", checked: false },
          { id: "dr-8", name: "Vin blanc sec", qty: "1 petite bouteille", aisle: "Boissons", note: "Pour déglacer la rôtissoire", checked: false },
          { id: "dr-9", name: "Farine tout usage", qty: "Au besoin", aisle: "Épicerie / garde-manger", note: "Pour le roux de la sauce", checked: false },
          { id: "dr-10", name: "Bouillon de poulet ou de dinde", qty: "1 carton (900 ml)", aisle: "Épicerie / garde-manger", note: "Idéalement faible en sodium", mergeKey: "bouillon-poulet", checked: false },
          { id: "dr-11", name: "Sel", qty: "Au besoin", aisle: "Épicerie / garde-manger", mergeKey: "sel", checked: false },
          { id: "dr-12", name: "Poivre", qty: "Au besoin", aisle: "Épicerie / garde-manger", mergeKey: "poivre", checked: false },
          { id: "dr-13", name: "Papier essuie-tout", qty: "1 rouleau", aisle: "Essentiels cuisine", note: "Pour bien assécher la peau", checked: false },
          { id: "dr-14", name: "Thermomètre à viande", qty: "À vérifier", aisle: "Essentiels cuisine", checked: false },
          { id: "dr-15", name: "Ficelle de cuisine & papier d'aluminium", qty: "À vérifier", aisle: "Essentiels cuisine", checked: false }
        ]
      },
      {
        id: "tourtiere",
        mealId: "souper25",
        title: "Tourtière Le Caveau",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "to-1", name: "Tourtière Le Caveau", qty: "1 (ou plus)", aisle: "Surgelés / desserts", note: "À acheter ou récupérer", checked: false },
          { id: "to-2", name: "Ketchup aux fruits ou ordinaire", qty: "1 pot", aisle: "Épicerie / garde-manger", note: "Au choix pour le service", checked: false }
        ]
      },
      {
        id: "patates-pilees",
        mealId: "souper25",
        title: "Patates pilées",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "pp-1", name: "Pommes de terre (Yukon Gold ou Russet)", qty: "1 sac", aisle: "Fruits & légumes", checked: false },
          { id: "pp-2", name: "Beurre", qty: "Au besoin", aisle: "Produits laitiers & œufs", note: "Partagé avec la dinde", mergeKey: "beurre", checked: false },
          { id: "pp-3", name: "Lait (ou crème 15 % / 35 %)", qty: "Au besoin", aisle: "Produits laitiers & œufs", mergeKey: "lait", checked: false },
          { id: "pp-4", name: "Sel", qty: "Au besoin", aisle: "Épicerie / garde-manger", mergeKey: "sel", checked: false },
          { id: "pp-5", name: "Poivre", qty: "Au besoin", aisle: "Épicerie / garde-manger", mergeKey: "poivre", checked: false }
        ]
      },
      {
        id: "carottes",
        mealId: "souper25",
        title: "Carottes",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "ca-1", name: "Carottes fraîches", qty: "1 sac ou botte", aisle: "Fruits & légumes", checked: false },
          { id: "ca-2", name: "Beurre", qty: "Au besoin", aisle: "Produits laitiers & œufs", mergeKey: "beurre", checked: false },
          { id: "ca-3", name: "Sirop d'érable", qty: "Optionnel", aisle: "Épicerie / garde-manger", note: "Si carottes glacées", mergeKey: "sirop-erable", checked: false },
          { id: "ca-4", name: "Sel", qty: "Au besoin", aisle: "Épicerie / garde-manger", mergeKey: "sel", checked: false },
          { id: "ca-5", name: "Poivre", qty: "Au besoin", aisle: "Épicerie / garde-manger", mergeKey: "poivre", checked: false }
        ]
      },
      {
        id: "betteraves",
        mealId: "souper25",
        title: "Betteraves",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "be-1", name: "Betteraves marinées en pot", qty: "1 pot", aisle: "Épicerie / garde-manger", note: "Ou fraîches + vinaigre et sucre", checked: false }
        ]
      },
      {
        id: "salade-verte",
        mealId: "souper25",
        title: "Salade verte croquante",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "sv-1", name: "Laitue croquante (romaine ou iceberg)", qty: "1 à 2 têtes", aisle: "Fruits & légumes", checked: false },
          { id: "sv-2", name: "Légumes croquants (concombre anglais, céleri, radis, tomates cerises)", qty: "Au choix", aisle: "Fruits & légumes", checked: false },
          { id: "sv-3", name: "Vinaigrette (ou huile d'olive, vinaigre/citron, moutarde de Dijon)", qty: "1 bouteille", aisle: "Épicerie / garde-manger", checked: false }
        ]
      },
      {
        id: "pain-baguette",
        mealId: "souper25",
        title: "Pain baguette",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "pb-1", name: "Baguettes fraîches", qty: "1 à 2", aisle: "Boulangerie", checked: false },
          { id: "pb-2", name: "Beurre pour la table", qty: "1 unité", aisle: "Produits laitiers & œufs", note: "Salé ou demi-sel", mergeKey: "beurre-table", checked: false }
        ]
      },
      {
        id: "buche-noel",
        mealId: "souper25",
        title: "Dessert — Bûche de Noël et sa glace",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "bn-1", name: "Bûche de Noël", qty: "1 (ou plus)", aisle: "Surgelés / desserts", checked: false },
          { id: "bn-2", name: "Crème glacée / glace (vanille ou assortie)", qty: "1 contenant", aisle: "Surgelés / desserts", checked: false }
        ]
      },
      // Déjeuner 26
      {
        id: "oeufs-jambon-cretons",
        mealId: "dej26",
        title: "Œufs, jambon & cretons",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "oj-1", name: "Œufs", qty: "1 douzaine (ou plus)", aisle: "Produits laitiers & œufs", mergeKey: "oeufs", checked: false },
          { id: "oj-2", name: "Jambon à déjeuner (en tranches)", qty: "1 paquet", aisle: "Viandes & charcuteries", checked: false },
          { id: "oj-3", name: "Cretons", qty: "1 contenant", aisle: "Viandes & charcuteries", checked: false }
        ]
      },
      {
        id: "saucisses-sirop",
        mealId: "dej26",
        title: "Petites saucisses dans le sirop",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "ss-1", name: "Petites saucisses à déjeuner (ou cocktail)", qty: "1 à 2 paquets", aisle: "Viandes & charcuteries", checked: false },
          { id: "ss-2", name: "Sirop d'érable", qty: "1 bouteille/canne", aisle: "Épicerie / garde-manger", note: "Cuisson et service", mergeKey: "sirop-erable", checked: false }
        ]
      },
      {
        id: "beans-melasse",
        mealId: "dej26",
        title: "Petites beans & mélasse",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "bm-1", name: "Petites beans (fèves au lard en conserve)", qty: "1 à 2 conserves", aisle: "Épicerie / garde-manger", checked: false },
          { id: "bm-2", name: "Mélasse", qty: "1 bouteille", aisle: "Épicerie / garde-manger", checked: false }
        ]
      },
      {
        id: "pain-toasts-cereales",
        mealId: "dej26",
        title: "Pain, toasts & céréales",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "pt-1", name: "Pain tranché", qty: "1 miche", aisle: "Boulangerie", checked: false },
          { id: "pt-2", name: "Garnitures (confitures, beurre d'arachide)", qty: "À vérifier", aisle: "Épicerie / garde-manger", checked: false },
          { id: "pt-3", name: "Céréales", qty: "1 boîte", aisle: "Épicerie / garde-manger", checked: false }
        ]
      },
      {
        id: "fruits-frais",
        mealId: "dej26",
        title: "Fruits frais",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "ff-1", name: "Assortiment de fruits frais (fraises, bleuets, raisins, clémentines, bananes ou melon)", qty: "Au choix", aisle: "Fruits & légumes", checked: false }
        ]
      },
      {
        id: "boissons-dejeuner",
        mealId: "dej26",
        title: "Boissons (thé, chocolat chaud & lait)",
        excluded: false,
        collapsed: false,
        custom: false,
        items: [
          { id: "bd-1", name: "Sachets de thé (ou thé en vrac)", qty: "1 boîte", aisle: "Boissons", checked: false },
          { id: "bd-2", name: "Chocolat chaud (poudre ou mélange)", qty: "1 contenant", aisle: "Boissons", checked: false },
          { id: "bd-3", name: "Lait", qty: "1 grand format (2 L ou 4 L)", aisle: "Produits laitiers & œufs", note: "Sert aussi aux patates pilées et céréales", mergeKey: "lait", checked: false }
        ]
      },
      // Dîner 26 — Lasagne exacte de la photo
      buildManonLasagnaRecipe()
    ],
    ui: {
      activeTab: "recipe",
      filterMode: "all",
      search: ""
    }
  };
}

// Retourne { meals, recipes } prêts à insérer. Ajoute la catégorie Général et l'épicerie connue (SAQ pour le vin).
export function defaultList() {
  const s = createDefaultState();
  const recipes = [
    { id: "general", mealId: null, title: "Général (sans recette)", isGeneral: true, custom: false, items: [] },
    ...s.recipes
  ];
  for (const r of recipes) {
    for (const it of r.items) {
      if (!it.store) it.store = /^vin\b/i.test(it.name) ? "SAQ" : "";
    }
  }
  return { meals: s.meals, recipes };
}
