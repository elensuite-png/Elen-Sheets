# Architecture — Elen Sheets 1.0.0

## 1. Vue d'ensemble

```
┌─────────────────────────────────────────────────────────────┐
│ Application de bureau Tauri 2 (Windows 10/11)               │
│  WebView2 ── frontend/ (HTML/CSS/JS, sans build)            │
│     │  window.__TAURI__.core.invoke(...)                    │
│     ▼                                                       │
│  Rust (src-tauri/src/lib.rs)                                │
│   • dialog natif (plugin officiel)                          │
│   • notification (plugin officiel)                          │
│   • read_local_file / write_local_file (extensions, 60 Mo)  │
└───────────────┬─────────────────────────────────────────────┘
                │ fetch HTTPS (timeout, reconnexion, file)
┌───────────────▼─────────────────────────────────────────────┐
│ Backend Node.js (backend/server.js) — zéro dépendance       │
│  Auth (scrypt, sessions hachées)                            │
│  Documents versionnés • partage • liens • commentaires      │
│  Activité • audit • limitation de débit • CORS              │
│  IA distante facultative (/api/ai/chat)                     │
│  Stockage JSON (DATA_DIR/db.json) + audit.log               │
│  Sert aussi frontend/ (déploiement Render mono-service)     │
└─────────────────────────────────────────────────────────────┘
```

Le frontend est **autonome** : il démarre et fonctionne sans backend (stockage `localStorage`, IA locale, fichiers locaux). Le backend ajoute comptes, cloud, partage et IA distante.

## 2. Frontend (`frontend/`)

Aucun bundler, aucune dépendance npm, aucun CDN. Scripts classiques chargés en `defer` dans cet ordre :

| Fichier | Rôle |
|---|---|
| `js/engine.js` | Tokenizer, parser récursif, évaluateur avec mémo et détection de cycles ; ~70 fonctions FR/EN ; formatage (général, nombre, FCFA, %, date, motif personnalisé) ; conversion des formules en anglais ; `explainFormula` ; `FUNC_HELP` (suggestions). |
| `js/xlsx.js` | Écriture/lecture ZIP (CRC32, `CompressionStream`/`DecompressionStream`), export XLSX (OOXML, styles, largeurs, chaînes inline, formules anglaises), import XLSX (DOMParser), export/import CSV. |
| `js/pdf.js` | Générateur PDF minimal : A4 paysage, Helvetica/WinAnsi, en-têtes, grille, pagination automatique. |
| `js/templates.js` | Constructeur de feuilles (`build`), 15 modèles, catégories, `generateFromText` (AI Template Generator). |
| `js/charts.js` | `parseData` (plages simples, deux plages, tableaux avec en-têtes), `renderSVG` (barres, lignes, aires, camembert), `toPNG` (canvas). |
| `js/ai.js` | Elen AI local : `interpret(commande, ctx)` → `{ intent, reply, label, apply, destructive, remoteEligible }`. Aucune mutation sans passer par `apply()` appelé par l'interface après confirmation. |
| `js/api.js` | Client HTTP : timeout (`AbortController`), vérification `/api/health`, reconnexion à délai progressif, file de synchronisation `localStorage`, gestion des conflits 409, paramètres (`serverUrl`, `timeoutMs`, `theme`, `autoSync`, `remoteAi`). |
| `js/desktop.js` | Détection Tauri, `invoke`, dialogue natif ouvrir/enregistrer, notifications, version. Repli navigateur (input file, téléchargement). |
| `js/app.js` | Interface : accueil, éditeur, ruban, IA, graphiques, cloud, modales. |

### Modèle de document

```js
doc = {
  name, active,
  sheets: [{
    id, name, rows, cols,
    cells: { A1: { v: "=SOMME(B4:B9)", s: { b, i, u, color, bg, align, fmt, dec, pattern, ff, fs, bd } } },
    colW: { 1: 240 }, rowH: {},
    merges: [{ r1, c1, r2, c2 }],
    charts: [{ id, type: "bar|line|area|pie|kpi", title, range, range2?, x, y, w, h, color, value? }],
    rules: [{ id, range, op: "gt|gte|lt|lte|eq|between|contains", a, b, bg, color }],
    filter: { c, text } | null,
    gridlines: true
  }],
  meta: { id, createdAt, updatedAt, favorite, remoteId, version }
}
```

- Bibliothèque locale : index `elen-sheets:index:v2`, documents `elen-sheets:doc:v2:<id>`.
- Tout est en valeurs de chaînes (`cell.v`) ; les formules commencent par `=`. Le document complet est sérialisé pour l'historique (undo/redo, 80 pas).
- Les graphiques sont des objets du document, rendus dans `#chartLayer` au-dessus de la grille et recalculés à chaque `refresh()`.
- La mise en forme conditionnelle est appliquée dans `renderCells()` via `cellStyleFor()` (un style de base + règles).
- La recherche utilise une barre dédiée (`Ctrl+F`) qui marque les cellules (`found`) et navigue.

### Flux IA

1. L'utilisateur envoie une commande (`#aiForm`, puces, ruban IA).
2. `AI.interpret()` analyse la commande et le contexte réel (`E.createEvaluator(sheet)`).
3. Réponse affichée ; si `apply` existe, un bouton « Appliquer » apparaît avec une note (confirmation, annulation Ctrl+Z, caractère destructif éventuel).
4. `applyAiResult()` capture un instantané, exécute `apply()`, empile l'undo, reconstruit la grille et enregistre.
5. Question libre : si connecté + serveur en ligne + IA distante configurée + option activée → `/api/ai/chat` avec un résumé **calculé localement** ; sinon aide locale. Jamais de succès affiché sans réponse réelle.

### Flux cloud

- Au démarrage : `GET /api/health` (non bloquant, timeout court). L'interface n'est jamais bloquée par le réseau.
- `PUT /api/documents/:id` avec `baseVersion` ; en cas de 409, l'utilisateur choisit de forcer sa version locale.
- Hors ligne : `enqueue()` stocke l'opération ; à la reconnexion, `flushQueue()` envoie les opérations, résout les conflits 409 et signale les échecs.
- Un classeur synchronisé déclenche une synchronisation différée (2,5 s) après chaque modification si la synchronisation automatique est active.

## 3. Backend (`backend/server.js`)

- HTTP natif Node.js (`node:http`, `node:crypto`, `node:fs`), aucune dépendance.
- `createApp({ dataDir, frontendDir })` exporté pour les tests ; `require.main === module` démarre le serveur.
- Stockage : `DATA_DIR/db.json` (écriture atomique via `.tmp` + renommage, regroupée) :
  `users`, `sessions`, `documents`, `shares`, `favorites`, `comments`, `versions` (20 dernières par document), `activity`, `shareLinks`.
- Mots de passe : `scrypt` (64 octets, sel aléatoire de 16 octets), comparaison à temps constant.
- Sessions : jeton aléatoire 32 octets (base64url), stocké haché en SHA-256, durée 30 jours.
- Autorisation : `roleFor(doc, user)` → `owner` | `write` | `read` | `null`, vérifié sur chaque route.
- Sécurité HTTP : CORS limité (origines locales, Tauri, `CORS_ORIGINS`), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, limite de corps 25 Mo, limite de débit sur `/api/auth/*` et `/api/ai/chat`.
- Audit : chaque événement d'auth et de document est ajouté à `audit.log` (JSON lignes).
- Frontend statique servi depuis `FRONTEND_DIR` avec protection contre la traversée (`path.resolve` + préfixe) et repli SPA sur `index.html`.

## 4. Tauri (`src-tauri/`)

- `tauri.conf.json` : `productName: "Elen Sheets"`, `version: "1.0.0"`, `identifier: "com.elensuite.sheets"`, `frontendDist: "../frontend"`, `withGlobalTauri: true`, CSP restrictive (`connect-src` limité à self, IPC, localhost et HTTPS), fenêtre 1360×860 min 960×600, bundle NSIS + MSI, icônes.
- `capabilities/default.json` : fenêtre `main`, permissions `core:default`, `dialog:default`, `notification:default` (aucune permission filesystem générique : l'accès disque passe par les deux commandes Rust contrôlées).
- `src/lib.rs` : `check_extension` (liste blanche), `check_readable_file`, `read_local_file`, `write_local_file`, `app_version`, tests unitaires Rust.
- `icons/` générées par `scripts/make-icons.py` depuis le logo Elen (ICO 16/32/48/256 + PNG 32/128/256/512).

## 5. Décisions techniques

- **Zéro dépendance frontend/backend** : démarrage immédiat, pas de chaîne de build fragile, fonctionnement hors ligne, ZIP léger.
- **Tauri 2** avec `withGlobalTauri` : le frontend existant appelle les API officielles sans bundler.
- **IA locale par intentions** : déterministe, testable, sans clé, sans invention de chiffres ; l'IA générative distante est un complément optionnel pour les questions libres.
- **Calculs réels** : toutes les valeurs affichées par les KPI, analyses et prévisions proviennent du moteur ou d'une régression calculée à partir des cellules.
