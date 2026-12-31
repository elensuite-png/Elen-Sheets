# Changelog

## 1.1.0 — Elen Signature + Neon
- Refonte visuelle de l'espace de travail avec une identité Elen plus premium (sarcelle, sauge, crème, terracotta), surfaces, navigation, cartes et états de focus affinés.
- Ajout d'un stockage PostgreSQL Neon via `@neondatabase/serverless`, initialisé automatiquement au démarrage.
- Le stockage JSON local reste disponible pour le mode local et les tests.
- Configuration Render mise à jour pour installer le driver backend et utiliser `DATABASE_URL`.
- Vérifications : 56 tests automatisés réussis et `node scripts/check.js` réussi.

# Journal des modifications — Elen Sheets

## [1.0.0] — 2026-12-30

### Ajouté
- **Espace de travail** : tableau de bord d'accueil (menu latéral, recherche globale, récents, favoris, partagés, modèles, activité, profil, état serveur, hero, miniatures, états vides), thème clair/sombre.
- **Ruban complet** : onglets Accueil, Insertion, Formules, Données, Mise en page, Graphiques, Automatisation, IA, Affichage.
- **Tableur** : polices, tailles, bordures, formats personnalisés, fusion, insertion/suppression de lignes et colonnes, tri, filtre, suppression des doublons, recherche (Ctrl+F), mise en forme conditionnelle, historique, zoom, quadrillage, ajustement des colonnes.
- **Moteur de formules** : `SOMME.SI.ENS`, `NB.SI.ENS`, `MOYENNE.SI.ENS`, `RECHERCHEX`, `INDEX`, `EQUIV`, `SOMMEPROD`, `PREVISION`, `PENTE`, `ORDONNEE.ORIGINE`, `GRANDE.VALEUR`, `PETITE.VALEUR`, formats personnalisés, explication de formule en français, autocomplétion.
- **Elen AI local** : analyse, erreurs, nettoyage, formules, graphiques, tableaux de bord, prévisions par régression linéaire, automatisations, générateur de modèle, explications ; toutes les actions sont prévisualisées puis confirmées et annulables.
- **Graphiques** : barres, lignes, aires, camembert, KPI ; déplacement, redimensionnement, changement de type, couleur, actualisation automatique, export PNG.
- **16 modèles** professionnels sur 13 catégories + AI Template Generator.
- **Exports** : `.xlsx`, `.csv`, `.pdf` (générateur PDF intégré), projet natif `.elen` ; import `.xlsx`, `.csv`, `.elen`.
- **Backend Node.js sans dépendance** : comptes, sessions, documents versionnés, conflits 409, favoris, partage lecture/écriture, liens de partage, commentaires, versions, activité, audit, limitation de débit, CORS, IA distante facultative.
- **Mode hors ligne / connecté** : démarrage sans serveur, file de synchronisation, reconnexion automatique, résolution de conflit, messages d'erreur clairs.
- **Tauri 2** : projet `src-tauri/` complet (Rust, plugins dialog/notification, capabilities, configuration Windows NSIS/MSI, icônes `.ico` et PNG), pont `desktop.js`.
- **Qualité** : 6 fichiers de tests automatisés (`node:test`), script de vérification `scripts/check.js`, script d'empaquetage `scripts/package-zip.js`, documentation complète.

### Limites connues
- Compilation Tauri/Windows non exécutée dans l'environnement de livraison (Rust/Windows absents).
- Collaboration temps réel, interface de commentaires et export des graphiques/règles vers `.xlsx` : non implémentés.
- IA distante nécessite une clé côté serveur ; l'IA locale reste disponible sans réseau.
