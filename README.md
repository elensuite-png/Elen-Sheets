# ELEN SHEETS — AI POWERED SPREADSHEET & PRODUCTIVITY WORKSPACE

> **THINK SMARTER. WORK BETTER.**

Elen Sheets est le tableur intelligent de la suite **Elen** : un tableur professionnel (formules françaises et anglaises, graphiques, tableaux de bord, mise en forme conditionnelle, tri, filtre, fusion), une IA intégrée (**Elen AI**), et une application de bureau **Tauri 2** pour Windows 10 et 11.

- **Version :** 1.0.0
- **Licence :** MIT (voir `LICENSE`)
- **Nom commercial :** Elen Sheets — identifiant Tauri `com.elensuite.sheets`
- **Devise par défaut :** FCFA (`fr-FR`)

---

## 1. Ce que fait Elen Sheets

### Tableur
- Grille 26 colonnes × 100 lignes extensible (jusqu'à 120 × 2000), largeurs de colonnes redimensionnables.
- Sélection simple, multiple (glisser ou Maj+clic), copier / couper / coller tabulaire.
- Édition en place (double-clic ou F2), barre de formule, boîte de nom (`A1:B9`).
- Annuler / rétablir (80 actions), historique des modifications, enregistrement automatique.
- Plusieurs feuilles : ajout, suppression, renommage (double-clic), changement.
- Insertion / suppression de lignes et de colonnes, ajout rapide de lignes / colonnes.
- Fusion / défusion de cellules, quadrillage activable, zoom 80–125 %, ajustement automatique des colonnes.
- Mise en forme : police, taille, gras, italique, souligné, bordures, couleur du texte, fond, alignements.
- Formats : général, nombre, **FCFA**, pourcentage, date, format personnalisé (`#,##0 " FCFA"`, `0 %`, `0000`…), décimales.
- Mise en forme conditionnelle : règles (supérieur, inférieur, égal, entre, contient) sur une plage.
- Données : tri A→Z / Z→A, filtre par colonne, suppression des doublons, recherche dans la feuille (Ctrl+F).
- Raccourcis : Ctrl+Z/Y, Ctrl+B/I/U, Ctrl+S, Ctrl+F, Ctrl+C/X, Suppr, F2, Entrée, Tab, flèches.

### Moteur de formules (réel, aucun calcul simulé)
- `SOMME`, `MOYENNE`, `MIN`, `MAX`, `NB`, `NBVAL`, `NB.VIDE`, `PRODUIT`, `MEDIANE`, `ARRONDI`, `ARRONDI.SUP`, `ARRONDI.INF`, `ABS`, `RACINE`, `ENT`, `MOD`, `PUISSANCE`, `SIGNE`, `EXP`, `LN`, `LOG10`, `PI`.
- `ET`, `OU`, `NON`, `SI`, `SI.ERREUR`.
- `NB.SI`, `SOMME.SI`, `MOYENNE.SI`, `NB.SI.ENS`, `SOMME.SI.ENS`, `MOYENNE.SI.ENS`, `SOMMEPROD`.
- `RECHERCHEV`, `RECHERCHEX`, `INDEX`, `EQUIV`.
- `CONCAT`/`CONCATENER`, `GAUCHE`, `DROITE`, `STXT`, `MAJUSCULE`, `MINUSCULE`, `SUPPRESPACE`, `SUBSTITUE`, `TROUVE`, `CHERCHE`, `NBCAR`, `REPT`, `EXACT`, `CNUM`.
- `AUJOURDHUI`, `MAINTENANT`, `DATE`, `ANNEE`, `MOIS`, `JOUR`.
- `PREVISION`, `PENTE`, `ORDONNEE.ORIGINE`, `GRANDE.VALEUR`, `PETITE.VALEUR`.
- Les noms anglais (`SUM`, `IF`, `XLOOKUP`…) fonctionnent aussi ; l'export `.xlsx` convertit les formules en anglais.
- Gestion des erreurs : `#DIV/0!`, `#NAME?`, `#REF!`, `#VALUE!`, `#NUM!`, `#N/A`, `#CIRC!` (références circulaires).
- Références relatives, absolues et mixtes (`$A$1`, `A$1`, `$A1`), recalcul automatique, cache des résultats.
- Autocomplétion des fonctions dans la barre de formule (suggestions + Tab) et **explication en français** (`Expliquer la formule`, panneau IA).
Conventions de formule : arguments séparés par `;` (ou `,`), décimales avec `.` dans les formules (ex. `=ARRONDI(2.345;2)`), chaînes entre guillemets doubles.

### Elen AI (moteur local, hors ligne)
Elen AI travaille directement sur le classeur, sans réseau. Chaque action est **proposée puis appliquée après confirmation**, annulable avec Ctrl+Z. Les chiffres affichés viennent du moteur de calcul, jamais d'une invention.

Commandes reconnues (français) :
- « Analyse mes ventes », « Identifie les tendances », « Explique les résultats » → statistiques réelles (somme, moyenne, min, max), tendance par régression linéaire, points forts / faibles.
- « Trouve les erreurs » → liste des cellules en erreur dans toutes les feuilles.
- « Nettoie mes données » → aperçu du nombre d'espaces, lignes vides et doublons, puis nettoyage confirmé.
- « Crée une formule pour calculer les bénéfices » → propose et insère une colonne de formules réelles `=B4-C4` + total.
- « Génère un graphique » → barres, lignes, aires ou camembert à partir de la sélection réelle.
- « Transforme ces données en tableau de bord » → 3 indicateurs KPI + graphiques reliés aux cellules.
- « Prévois les ventes du prochain trimestre » → régression linéaire, ajoute une colonne de périodes et de vraies formules `=PREVISION(...)`.
- « Crée une automatisation qui colore les valeurs négatives » → règle de mise en forme conditionnelle.
- « Crée un tableau de gestion des dépenses avec catégories, graphiques, totaux et indicateurs » → **AI Template Generator** : classeur complet (modèle budget, ventes, stock, projet, RH, CRM ou générique).
- Question libre : en mode connecté avec une clé IA côté serveur, la question est envoyée à l'IA distante avec un résumé **calculé localement** (aucune donnée brute inutile). Sinon, Elen AI rappelle ce qu'il sait faire. Elen AI ne prétend jamais avoir appliqué une modification sans l'avoir fait.

### Bibliothèque et tableau de bord
- Accueil : menu latéral, recherche globale, hero, statistiques, documents récents, favoris, documents partagés, modèles, activité récente, profil, état de connexion.
- Miniatures visuelles des documents et des modèles ; états vides soignés.
- **15 modèles** dans 13 catégories : Budget mensuel, Devis client, Facture, Suivi des ventes, Gestion de stock, Liste du personnel, Planning de projet, Campagne marketing, Suivi des prospects, Budget personnel, Suivi de trésorerie, Journal comptable, Tableau de bord des ventes, Analyse des coûts, Rapport d'activité (et le générateur IA).
- Activité locale et distante, notifications toast, indicateur de sauvegarde.
- Thème clair / sombre (Concept B « Modern Office » + Concept A « Dark Premium »), accents terracotta / crème / sarcelle de la marque Elen.

### Graphiques et tableaux de bord
- Types : barres, lignes, aires, camembert, indicateurs **KPI**.
- Rendu SVG natif, actualisation automatique quand les données changent, déplacement à la souris, redimensionnement, changement de type, couleur, suppression, export PNG (×2).
- KPI reliés à une cellule réelle (`G4`…) ou calculés depuis la sélection.

### Import / export
| Format | Import | Export | Remarques |
|---|---|---|---|
| `.xlsx` | oui | oui | ZIP + OOXML écrits sans dépendance ; formules converties en anglais, styles, largeurs, chaînes inline. |
| `.csv` | oui | oui | Séparateur `;` à l'export (BOM UTF-8), détection `,` `;` ou tabulation à l'import. |
| `.pdf` | — | oui | Générateur PDF minimal (Helvetica, A4 paysage, pagination, en-tête). |
| `.elen` | oui | oui | Format natif JSON (`format: "elen-sheet"`) : feuilles, styles, graphiques, règles. |

Limites connues : les graphiques et la mise en forme conditionnelle ne sont pas exportés dans `.xlsx`/`.pdf` ; la fusion et les polices ne sont pas encore relues depuis un `.xlsx` externe.

### Collaboration et serveur (backend Node.js, zéro dépendance)
- Inscription / connexion (scrypt + jetons de session), déconnexion.
- Documents cloud : création, lecture, mise à jour avec **versionnement** et détection de conflit (HTTP 409), versions précédentes restaurables, favoris, suppression.
- Partage par e-mail avec permission **lecture** ou **écriture**, liens de partage sécurisés (jeton de capacité), commentaires par cellule.
- Activité, journal d'audit, limitation de débit, en-têtes CORS et de sécurité.
- IA distante facultative (fournisseur compatible OpenAI) via `/api/ai/chat`.
- **Mode hors ligne** : l'application démarre et fonctionne sans serveur. Le badge passe à « Hors ligne », les documents locaux restent accessibles, les mises à jour cloud sont mises en file d'attente et envoyées à la reconnexion (reconnexion automatique avec délai progressif). Un conflit est signalé et l'utilisateur choisit.
- URL du serveur, délai d'attente (timeout), synchronisation automatique et IA distante configurables dans **Paramètres**.

### Application de bureau Tauri 2
- `src-tauri/` : Tauri 2, Rust, plugins officiels `dialog` et `notification`, capabilities minimales (`core:default`, `dialog:default`, `notification:default`).
- Commandes Rust : `app_version`, `read_local_file`, `write_local_file` (extensions autorisées, taille max 60 Mo, dossier parent vérifié).
- Dialogues natifs « Ouvrir / Enregistrer », notifications natives, enregistrement `.elen` sur l'ordinateur.
- Cible Windows : installateur **NSIS `.exe`** et **MSI**, plus exécutable portable (`target/release/elen-sheets.exe`) ; icône `.ico` multi-tailles.
- L'utilisateur final n'installe ni Node.js, ni Rust, ni Cargo : uniquement l'installateur (WebView2 est déjà présent sur Windows 10/11 récents et géré par l'installateur NSIS).

---

## 2. Structure du projet

```
ELEN-SHEETS-FULL-PROJECT/
├── frontend/                 Application web (HTML/CSS/JS sans dépendance, servie par Tauri)
│   ├── index.html
│   ├── css/styles.css, css/workspace.css
│   ├── js/engine.js          Moteur de formules et de formatage
│   ├── js/xlsx.js            ZIP, XLSX, CSV
│   ├── js/pdf.js             Export PDF
│   ├── js/templates.js       15 modèles + AI Template Generator
│   ├── js/charts.js          Graphiques SVG + export PNG
│   ├── js/ai.js              Elen AI local
│   ├── js/api.js             Client serveur, file de synchronisation, paramètres
│   ├── js/desktop.js         Pont Tauri 2 (dialogue, fichiers, notifications)
│   ├── js/app.js             Interface complète
│   └── img/elen-sheets.png
├── backend/                  API Node.js (sans dépendance externe)
│   ├── server.js
│   └── package.json
├── src-tauri/                Application de bureau Tauri 2
│   ├── Cargo.toml, build.rs, tauri.conf.json
│   ├── capabilities/default.json
│   ├── icons/ (icon.ico, 32x32.png, 128x128.png, 128x128@2x.png, icon.png)
│   └── src/main.rs, src/lib.rs
├── assets/                   Logo et icônes sources (brand/, icons/, img/)
├── scripts/                  Démarrage, compilation Windows, icônes, vérification, ZIP
├── tests/                    Tests automatisés (node:test)
├── docs/                     Documentation technique
├── deploy/                   render.yaml, Caddyfile.example
├── .env.example
├── README.md, LICENSE, CHANGELOG.md, package.json, .gitignore
```

---

## 3. Démarrage rapide (web local)

Prérequis : **Node.js 20+** uniquement (aucun `npm install` nécessaire).

```bash
node backend/server.js
# puis ouvrir http://127.0.0.1:8787
```

Ou : `bash scripts/start-dev.sh` (Linux/macOS) ou `scripts\start-dev.bat` (Windows).

Le backend sert le frontend et l'API sur le même port. Sans backend, le frontend fonctionne aussi en mode purement local avec n'importe quel serveur statique :

```bash
python3 -m http.server 3000 --directory frontend
```

### Configuration
Copiez `.env.example` en `.env` (ou renseignez les variables dans Render) :
- `PORT`, `HOST`, `DATA_DIR`, `FRONTEND_DIR`, `CORS_ORIGINS` ;
- `AI_API_KEY`, `AI_API_URL`, `AI_MODEL` (IA distante facultative).

Aucune clé secrète n'est présente dans le dépôt. Les données du serveur local sont stockées dans `backend/data/` (exclu du ZIP).

---

## 4. Tests

```bash
node --test tests/*.test.js               # toute la suite
npm test                         # identique
node scripts/check.js            # structure, syntaxe JS, JSON, icônes
```

- `tests/engine.test.js` — fonctions, erreurs, formats, explications.
- `tests/templates.test.js` — 16 modèles, calculs sans erreur, générateur IA.
- `tests/charts-ai.test.js` — graphiques, Elen AI (analyse, nettoyage, formules, prévision, tableau de bord, automatisation).
- `tests/files.test.js` — ZIP, XLSX, CSV, PDF.
- `tests/backend.test.js` — API réelle sur un port temporaire (auth, documents, conflits, partage, liens, commentaires, IA non configurée, sécurité).
- `tests/frontend-static.test.js` — ressources, éléments d'interface, configuration Tauri, absence de secret/CDN.

Résultats réels obtenus sur la machine de livraison : voir `docs/TESTS.md`.

---

## 5. Compiler l'application Windows (Tauri 2)

Prérequis de **développement** (pas pour l'utilisateur final) : Windows 10/11, Node.js 20+, **Rust stable MSVC** (rustup), **Visual Studio Build Tools 2022** (C++ Desktop), Tauri CLI 2 (`cargo install tauri-cli --version "^2" --locked`).

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
# ou
scripts\build-windows.bat
```

Résultats attendus dans `src-tauri\target\release\bundle\` :
- `nsis\Elen Sheets_1.0.0_x64-setup.exe` (installateur `.exe`) ;
- `msi\Elen Sheets_1.0.0_x64_fr-FR.msi` (installateur `.msi`) ;
- version portable : `src-tauri\target\release\elen-sheets.exe`.

Développement avec rechargement :

```bash
node backend/server.js          # terminal 1 : API + frontend sur http://localhost:8787
cd src-tauri && cargo tauri dev # terminal 2 : fenêtre de bureau
```

Guide détaillé : `docs/COMPILATION-TAURI.md`.

> **Statut de compilation Windows dans cette livraison :** l'environnement de livraison est un conteneur Linux sans Rust/Cargo ni chaîne MSVC. La compilation Tauri et la génération de l'installateur Windows **n'ont donc pas été exécutées**. Les configurations et le code Rust ont été relus et vérifiés statiquement (`scripts/check.js`, tests), mais ils doivent être compilés sur une machine Windows équipée pour produire les installateurs. Voir `docs/COMPILATION-TAURI.md` et `docs/TESTS.md`.

---

## 6. Déploiement du serveur

- **Render** : `deploy/render.yaml` (installation du driver Neon, `node backend/server.js`, health check `/api/health`, variable `DATABASE_URL` à saisir dans le tableau de bord, ainsi que `AI_API_KEY` et `CORS_ORIGINS` si nécessaires). Le backend crée automatiquement la table `elen_sheets_state`. Le stockage JSON local reste disponible si `DATABASE_URL` n'est pas défini. Le stockage Neon actuel charge l'état complet en mémoire et sauvegarde en JSONB : utiliser une seule instance Render.
- **VPS / Docker-like** : `node backend/server.js` derrière un proxy HTTPS (exemple Caddy/Nginx dans `deploy/Caddyfile.example`).
- En application de bureau, renseignez l'URL HTTPS du serveur dans **Paramètres → Adresse du serveur Elen**.

Détails : `docs/DEPLOIEMENT.md`.

---

## 7. Sécurité
- Mots de passe hachés avec scrypt + sel, jetons de session aléatoires stockés hachés (SHA-256), expiration 30 jours.
- Contrôle des permissions sur chaque route ; seul le propriétaire partage ou supprime.
- Validation des corps JSON, limite 25 Mo, limitation de débit, protection contre la traversée de répertoire.
- Commandes Rust limitées aux extensions de classeur, taille max 60 Mo.
- Aucun secret dans le frontend ni dans le ZIP : `.env` et `backend/data/` sont exclus (`.env.example` fourni).
- Journal d'audit serveur (`data/audit.log`) et journalisation des opérations importantes.

---

## 8. Limites restantes
- Compilation Windows (Tauri/MSI/NSIS) non exécutée dans cet environnement (pas de Rust/Windows) → à lancer avec `scripts/build-windows.ps1`.
- Collaboration en temps réel (curseurs multi-utilisateurs) non implémentée ; la synchronisation est séquentielle avec versionnement et résolution de conflit. Les commentaires existent côté API mais n'ont pas encore d'interface dans l'éditeur.
- Graphiques et mise en forme conditionnelle non exportés en `.xlsx`/`.pdf`.
- Mise à jour automatique (Tauri updater) non branchée : prévue via GitHub Releases et `checkUpdates` à ajouter quand l'infrastructure de signature existera.
- IA distante : nécessite une clé fournisseur compatible OpenAI côté serveur ; sinon Elen AI local uniquement.
- Import PDF non pris en charge (export PDF uniquement).
- Pas de tests end-to-end navigateur dans la suite automatisée (voir `docs/TESTS.md` pour les vérifications effectuées).

Voir `CHANGELOG.md` pour l'historique.
