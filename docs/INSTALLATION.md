# Guide d'installation — Elen Sheets

## A. Utilisateur final (application de bureau Windows)

1. Récupérez l'installateur fourni par l'équipe Elen (voir dossier `bundle` après compilation) :
   - `Elen Sheets_1.0.0_x64-setup.exe` (NSIS, recommandé) ou `Elen Sheets_1.0.0_x64_fr-FR.msi`.
2. Double-cliquez et suivez l'assistant. Aucun prérequis à installer manuellement : ni Node.js, ni Rust, ni Cargo, ni PowerShell supplémentaire. WebView2 est déjà présent sur Windows 10/11 à jour (l'installateur NSIS sait le vérifier/installer si besoin).
3. Lancez **Elen Sheets** depuis le menu Démarrer.
4. Version portable : copiez `elen-sheets.exe` où vous voulez et lancez-le ; aucune installation.

L'application démarre toujours en mode local. Pour le cloud, ouvrez **Paramètres → Adresse du serveur Elen** et saisissez l'URL HTTPS fournie par Elen (facultatif).

> Si vous n'avez pas encore d'installateur : il doit être produit à partir des sources avec `scripts/build-windows.ps1` sur une machine Windows de développement (voir `docs/COMPILATION-TAURI.md`).

## B. Utilisateur web / local (sans installer)

Option 1 — serveur complet (frontend + API) :

```bash
# Node.js 20+ requis ; aucune dépendance à installer
node backend/server.js
# Ouvrir http://127.0.0.1:8787
```

Option 2 — frontend seul (mode local uniquement) :

```bash
python3 -m http.server 3000 --directory frontend
# Ouvrir http://localhost:3000
```

Le frontend fonctionne aussi en ouvrant `frontend/index.html` via un serveur local (certains navigateurs bloquent `fetch`/`crypto` sur `file://` ; préférez http).

## C. Développeur reprenant le projet

### Prérequis
| Outil | Version | Utilité |
|---|---|---|
| Node.js | 20 ou plus (testé sur 24) | exécuter le backend, les tests, la vérification, le ZIP |
| Python 3 | 3.8+ | régénérer les icônes (`scripts/make-icons.py`) — facultatif |
| Rust (rustup) | stable, ≥ 1.77.2 | compiler Tauri (développement bureau) |
| Tauri CLI | `cargo install tauri-cli --version "^2" --locked` | commandes `cargo tauri` |
| Visual Studio Build Tools 2022 | charge « Développement Desktop C++ » | lier le binaire Windows |
| WebView2 Runtime | fourni avec Windows 10/11 récents | moteur d'affichage de l'application |

### Installation
```bash
# 1. Récupérer les sources (ZIP ou git)
unzip ELEN-SHEETS-FULL-PROJECT.zip && cd ELEN-SHEETS-FULL-PROJECT

# 2. Aucune dépendance npm ! Vérifier l'environnement
node --version        # >= 20
node scripts/check.js

# 3. Lancer les tests
node --test tests/*.test.js

# 4. Démarrer en local
node backend/server.js
```

### Variables d'environnement
```bash
cp .env.example .env
# Éditez .env : PORT, DATA_DIR, CORS_ORIGINS, éventuellement AI_API_KEY / AI_MODEL
```
Le serveur lit directement `process.env` ; `node backend/server.js` n'exécute pas `.env` automatiquement. Utilisez votre gestionnaire habituel ou définissez les variables dans le shell / Render. Ne commitez jamais `.env`.

### Données locales
- Navigateur/WebView : `localStorage` (clés `elen-sheets:*`). Effacer les données du site réinitialise la bibliothèque locale.
- Serveur : `backend/data/db.json` et `backend/data/audit.log` (dossier exclu du ZIP et de git).

### Dépannage
| Symptôme | Cause probable | Solution |
|---|---|---|
| « Mode local », badge « Hors ligne » | backend arrêté ou mauvaise URL | démarrez `node backend/server.js` ; en bureau, renseignez `http://localhost:8787` ou l'URL HTTPS |
| « Délai d’attente dépassé » | serveur lent / timeout trop court | augmentez le délai dans Paramètres (ms) |
| `#NAME?` dans une cellule | fonction inconnue ou formule mal orthographiée | vérifiez l'orthographe (`SOMME`, `RECHERCHEX`…) via l'explication de formule |
| IA libre « non configurée » | `AI_API_KEY` absente côté serveur | l'IA locale reste disponible ; configurez la clé sur le serveur pour les questions libres |
| Compilation Tauri : `cargo` introuvable | Rust non installé ou hors PATH | installez rustup puis rouvrez le terminal |
