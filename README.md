# Liste d'épicerie partagée

Application web (PWA) de liste d'épicerie collaborative, tirée de la « Liste d'épicerie de Noël — 25 & 26 décembre ».
Hébergée sur **Vercel** avec une base **Neon Postgres**. Aucun Vercel Blob.

## Ce que fait l'app

- **Par recette / Par repas** : la liste d'origine, avec la catégorie **Général** pour les articles sans recette.
- **Liste unifiée** : un article qui revient dans plusieurs recettes n'apparaît qu'une fois et ses quantités sont additionnées
  (ex. sirop d'érable, sel, beurre, bouillon). Les unités sont converties (g/kg/lb, ml/L/tasse/c. à soupe/c. à thé, contenants, intervalles « 1 à 2 »).
  Le détail par recette est affiché sous l'article. Cocher une ligne coche l'article dans toutes ses recettes.
- **Par épicerie** : IGA, SAQ, La Moisson, Maxi, Costco et « À classer ». Chaque article a un menu pour changer d'épicerie.
  Le vin, la bière, etc. vont à la SAQ automatiquement.
- **Collaboration en direct** : chaque personne entre son nom à l'ouverture. Les changements des autres apparaissent en 2 à 3 secondes,
  avec une notification (« Marie a coché « Beurre » ») et un **Historique** complet (qui a ajouté, modifié ou coché quoi).
- **Hors ligne** : l'app s'ouvre sans réseau; les changements faits hors ligne sont envoyés au retour de la connexion.
- **Import avec l'IA** : captures d'écran, photos ou texte d'une recette → OpenAI extrait les ingrédients, qu'on corrige avant de les ajouter.
  La clé OpenAI vient de la variable Vercel `OPEN_AI_KEY`; on peut la remplacer dans **Paramètres**. Elle reste sur le serveur et n'est jamais renvoyée à l'appareil.
- Installable sur téléphone (« Ajouter à l'écran d'accueil »), impression, export/import JSON (compatible avec l'ancien fichier).

## Pourquoi pas de WebSocket

Les fonctions Vercel ne gardent pas de connexion WebSocket ouverte. L'app interroge `/api/sync?since=N` toutes les 2,5 secondes
pendant qu'elle est à l'écran : la réponse fait quelques octets quand rien n'a changé (une seule requête `max(id)` sur Neon),
et la liste complète seulement après un changement. Ça reste dans les paliers gratuits de Vercel et Neon.
Pour un vrai WebSocket, il faudrait un service externe (Ably, Pusher…) avec son propre compte.

## Structure

```
public/            interface (HTML, CSS, JS) servie telle quelle
  js/app.js        interface, synchro en direct, file d'attente hors ligne
  js/qty.js        addition des quantités et détection rayon/épicerie (partagé avec le serveur)
  sw.js            service worker (PWA)
api/               fonctions Vercel (Node)
  sync.js          GET  : changements depuis l'événement N
  op.js            POST : une modification (ajout, coche, épicerie, recette…), journalisée avec l'auteur
  settings.js      GET/POST : clé et modèle OpenAI
  extract.js       POST : analyse d'images ou de texte par OpenAI
  _lib/db.js       schéma, données de départ, requêtes Neon
db/schema.sql      schéma de référence (créé automatiquement au premier appel)
test/              tests de l'addition des quantités (npm test)
```

## Déploiement

1. Dans Vercel, brancher une base Neon au projet (Storage → Neon). Ça ajoute `DATABASE_URL`.
2. Déployer (`main` sur GitHub ou `vercel --prod`). Aucune commande de build.
3. Au premier appel, les tables sont créées et la liste de Noël est chargée.

### Variables d'environnement

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | oui | Ajoutée par l'intégration Neon |
| `LIST_CODE` | non | Si définie, un code d'accès est demandé à l'ouverture (en plus du nom) |
| `OPEN_AI_KEY` | non | Clé OpenAI par défaut (gardée côté serveur). Une clé entrée dans Paramètres la remplace. `OPENAI_API_KEY` est aussi accepté |
| `OPENAI_MODEL` | non | Modèle par défaut (sinon `gpt-4o-mini`) |

## Développement

```
npm install
npm test
```
