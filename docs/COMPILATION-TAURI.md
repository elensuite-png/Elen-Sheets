# Compilation Tauri 2 — guide pas à pas

> **Statut dans la livraison :** NON EXÉCUTÉE. L'environnement de préparation est un conteneur Linux sans Rust, sans Cargo et sans Windows/MSVC. Ne considérez pas les installateurs Windows comme déjà produits : lancez ce guide sur une machine Windows 10/11 de développement.

## 1. Prérequis (machine de développement uniquement)

1. **Windows 10/11 64 bits**.
2. **Node.js 20+** — https://nodejs.org (nécessaire seulement pour le script de vérification ; l'application compilée n'en a pas besoin).
3. **Rust stable MSVC** via https://rustup.rs — cochez la cible `x86_64-pc-windows-msvc`. Installe Rust, Cargo et `rustc`.
4. **Visual Studio Build Tools 2022** : installeur VS Build Tools → charge de travail « Développement Desktop en C++ » (MSVC v143 + Windows SDK 10/11). Redémarrez le terminal après installation.
5. **WebView2 Runtime** : déjà présent sur Windows 11 et Windows 10 récents. Sinon, l'installateur NSIS de Tauri 2 peut le télécharger/déployer avec le mode `downloadBootstrapper` (par défaut).
6. **Tauri CLI 2** :
   ```powershell
   cargo install tauri-cli --version "^2" --locked
   cargo tauri --version
   ```
7. Vérifiez :
   ```powershell
   node --version
   rustc --version
   cargo --version
   cargo tauri --version
   ```

## 2. Configuration du projet

- `src-tauri/tauri.conf.json` :
  - `productName: "Elen Sheets"`, `version: "1.0.0"`, `identifier: "com.elensuite.sheets"` ;
  - `build.frontendDist: "../frontend"` (le frontend est embarqué tel quel dans le binaire) ;
  - `build.devUrl: "http://localhost:8787"` (utilisé par `cargo tauri dev` avec le backend démarré) ;
  - `app.withGlobalTauri: true` (le frontend utilise `window.__TAURI__.core.invoke`, `dialog`, `notification` sans bundler) ;
  - CSP stricte dans `app.security.csp` (`connect-src` autorise `ipc:`, `http://ipc.localhost`, `http://localhost:*` et `https://*` pour le serveur Elen) ;
  - `bundle.targets: ["nsis", "msi"]`, `bundle.windows.nsis.installMode: "perMachine"`, langue française ;
  - `bundle.icon` : 32x32.png, 128x128.png, 128x128@2x.png, icon.ico, icon.png.
- `src-tauri/capabilities/default.json` : fenêtre `main`, permissions `core:default`, `dialog:default`, `notification:default`.
- `src-tauri/Cargo.toml` : `tauri = "2"`, `tauri-plugin-dialog = "2"`, `tauri-plugin-notification = "2"`, `serde`, `serde_json`.
- Commandes Rust exposées : `app_version`, `read_local_file`, `write_local_file` (voir `src/lib.rs`, tests unitaires inclus).

### Icônes
```bash
python scripts\make-icons.py     # régénère src-tauri/icons/* depuis assets/img/elen-sheets.png
```
(Script déjà exécuté dans cette livraison ; les icônes sont présentes.)

## 3. Compiler

Depuis la racine du projet :

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
```
ou double-clic sur `scripts\build-windows.bat`.

Le script :
1. vérifie Node.js, Cargo, rustc, la version de Node ;
2. installe Tauri CLI s'il manque ;
3. régénère les icônes si Python est présent ;
4. exécute `node scripts/check.js` ;
5. lance `cargo tauri build --bundles nsis` (par défaut) dans `src-tauri/`.

Variantes :
```powershell
# MSI uniquement
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Target msi
# Les deux installateurs
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Target all
# Binaire seul (version portable), sans installateur
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -NoBundle
# Compilation directe
cd src-tauri
cargo tauri build --bundles nsis
cargo tauri build --bundles msi
cargo test            # tests unitaires Rust (extensions, version)
```

Première compilation : téléchargement des crates et compilation (5 à 15 min). Les suivantes sont beaucoup plus rapides.

## 4. Résultats attendus

| Fichier | Description |
|---|---|
| `src-tauri/target/release/bundle/nsis/Elen Sheets_1.0.0_x64-setup.exe` | Installateur Windows NSIS (par utilisateur machine). |
| `src-tauri/target/release/bundle/msi/Elen Sheets_1.0.0_x64_fr-FR.msi` | Installateur Windows MSI (WiX). |
| `src-tauri/target/release/elen-sheets.exe` | Exécutable autonome — **version portable** (copier le fichier). |

Le nom exact des fichiers dépend de la version de Tauri CLI ; cherchez dans `bundle/`.

L'utilisateur final n'a besoin d'aucun outil de développement. L'installateur embarque le frontend, le code Rust compilé et l'icône officielle.

## 5. Développement

```powershell
# Terminal 1 : backend (sert aussi le frontend sur http://localhost:8787)
node backend/server.js

# Terminal 2 : fenêtre Tauri avec le WebView sur devUrl
cd src-tauri
cargo tauri dev
```
Pour tester sans backend, modifiez temporairement `devUrl` ou utilisez l'application compilée (qui charge `frontendDist`, donc fonctionne sans serveur).

## 6. Signature et distribution (recommandations)

- Signez `elen-sheets.exe` et les installateurs avec un certificat Authenticode (`signtool`) pour éviter les avertissements SmartScreen. Tauri accepte un certificat via les variables d'environnement de signature WiX/NSIS (voir la documentation Tauri 2 « Windows Code Signing »).
- Publiez les artefacts dans GitHub Releases.
- Mises à jour : ajouter le plugin officiel `tauri-plugin-updater`, un endpoint `latest.json` et une clé publique de signature ; l'infrastructure n'est pas encore en place, cette étape est donc documentée comme tâche restante (le frontend expose déjà `ElenDesktop.appVersion()`).

## 7. Erreurs fréquentes

| Erreur | Cause | Correction |
|---|---|---|
| `link.exe not found` | Build Tools C++ absents | installez la charge « Développement Desktop C++ » |
| `failed to run custom build command for webview2-com-sys` | Windows SDK manquant | ajoutez le Windows SDK 10/11 dans VS Installer |
| `cargo tauri` inconnu | Tauri CLI non installé ou PATH | `cargo install tauri-cli --version "^2" --locked` puis rouvrir le terminal |
| Écran blanc au lancement | CSP ou `frontendDist` incorrect | vérifiez `build.frontendDist: "../frontend"` ; ouvrez les outils de développement (F12 en debug) |
| Pas d'accès aux fichiers | Permission manquante | vérifiez `capabilities/default.json` (`dialog:default`, `notification:default`, `core:default`) |
| MSI échoue avec caractères spéciaux | Nom de produit / langue WiX | utilisez `-Target nsis` ou vérifiez `bundle.windows.wix.language` (`fr-FR`) |
