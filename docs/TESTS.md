# Tests et vérifications — Elen Sheets 1.0.0

## 1. Suite automatisée (`node --test tests/*.test.js`)

| Fichier | Ce qui est réellement vérifié | Exécution |
|---|---|---|
| `engine.test.js` | SOMME/MOYENNE/MIN/MAX/NB/NBVAL, FR+EN, SI/SI.ERREUR, erreurs (#DIV/0!, #NAME?, #REF!, #N/A, #CIRC!), NB.SI/SOMME.SI/ENS, RECHERCHEV/RECHERCHEX/INDEX/EQUIV, texte, dates, PREVISION/PENTE/ORDONNEE/GRANDE.VALEUR/SOMMEPROD, références absolues, conversion anglaise, formats (FCFA, %, personnalisé), explications. | Node |
| `templates.test.js` | Les 15 modèles existent, couvrent 11+ catégories, et **toutes leurs formules se calculent sans erreur** ; totaux du budget, devis, stock (476 000 FCFA, 2 alertes), KPI du tableau de bord (15 650 000), budget personnel ; AI Template Generator (budget, stock, ventes, projet, RH, CRM, générique). | Node |
| `charts-ai.test.js` | `parseData` (catégories, séries, en-têtes, plage vide), SVG valide pour barres/lignes/aires/camembert, KPI sans SVG ; IA : analyse réelle (somme 600, tendance), erreurs (#DIV/0!, #NAME?), nettoyage confirmé, formule de bénéfice appliquée (`=B4-C4` → 200), graphique + tableau de bord (KPI), prévision (formules PREVISION → 300/350/400), automatisation (règle < 0), modèle créé, question libre, explication de formule. | Node |
| `files.test.js` | ZIP aller-retour (deflate), XLSX (parties OOXML, formule `SUM(B1:B2)`, valeur en cache 270000, styles, nom de feuille), CSV FR (BOM, `;`, guillemets), PDF (en-tête `%PDF-1.4`, xref valide, texte, pagination multi-pages). | Node |
| `backend.test.js` | Vraie API HTTP sur port temporaire : santé + frontend statique + anti-traversée ; inscription/validation/doublon ; login/session/logout ; docs (CRUD, versions, conflit 409, force, favori, activité) ; partage lecture/écriture/403/400/404 ; lien de partage read/write/404 ; commentaires ; suppression ; IA non configurée → 503 ; JSON invalides rejetés. | Node |
| `frontend-static.test.js` | Toutes les ressources `css/js/img` référencées existent, ordre des 9 scripts, éléments clés et 9 onglets du ruban présents, exports xlsx/csv/pdf/elen présents, cohérence Tauri (Cargo, conf, capabilities, commandes Rust, icônes), absence de `.env`/clé API/jeton GitHub, absence de CDN. | Node |

### Résultat réel (machine de livraison, 2026-12-30)

```
node --test tests/*.test.js
# tests 56 · pass 56 · fail 0
```

Répartition : moteur + modèles + graphiques/IA + fichiers = 41, backend = 10, statique = 5.

- Node.js v24.22.1 (Linux).
- `node scripts/check.js` : structure, syntaxe, JSON, icônes → aucun problème.
- Remarque : sous Node 24, `node --test tests/` (dossier seul) n'est pas accepté ; utilisez `npm test` ou `node --test tests/*.test.js`.

## 2. Vérifications effectuées dans le navigateur (via l'aperçu, serveur réel sur port 3000)

- Page d'accueil : rendu complet (barre latérale, héros, statistiques, sections), état « Serveur en ligne ».
- Galerie : 15 modèles affichés ; ouverture de « Tableau de bord des ventes » → éditeur, grille, 9 onglets du ruban, 2 graphiques SVG + 3 cartes KPI (15 650 000 FCFA).
- Elen AI : « Analyse mes données » → statistiques réelles (somme 15 650 000 FCFA, total exclu) ; « Crée un graphique » → proposition, bouton « Insérer le graphique », application (6 graphiques), annulation Ctrl+Z (retour à 5).
- Thème sombre : bascule OK.
- Cloud : création de compte depuis la modale, envoi du classeur ouvert, vérification côté serveur (`GET /api/documents` → « Tableau de bord des ventes » v1).
- Aucune erreur JavaScript non gérée relevée pendant ces parcours.

Non vérifié visuellement : redimensionnement des colonnes, glisser-déposer de graphiques, import XLSX réel, export PDF ouvert dans un lecteur, mode bureau Tauri.

## 3. Non exécuté / non vérifiable ici

| Élément | Raison | Comment vérifier |
|---|---|---|
| Compilation Rust/Tauri (`cargo check`, `cargo build`, `cargo test`) | Conteneur Linux sans Rust/Cargo | `docs/COMPILATION-TAURI.md` |
| Installateurs Windows NSIS / MSI et exécutable portable | Pas de Windows ni MSVC/WiX | `scripts/build-windows.ps1` |
| Ouverture des `.xlsx` exportés dans Microsoft Excel | Excel absent | ouvrir le fichier dans Excel/LibreOffice |
| Import d'un `.xlsx` produit par Excel | DOMParser absent sous Node (non testé en Node) | ouvrir un fichier Excel réel dans l'application |
| Tests end-to-end navigateur automatisés (Playwright) | Non inclus dans la suite livrée | ajouter Playwright si souhaité |
| IA distante réelle | Aucune clé fournisseur dans l'environnement | définir `AI_API_KEY`, tester « question libre » en mode connecté |
