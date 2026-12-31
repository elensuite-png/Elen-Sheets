# Déploiement — Elen Sheets

## 1. Render (recommandé pour le backend + frontend)

Le dépôt contient `deploy/render.yaml` (Blueprint) :

- **Service web Node.js**, `rootDir: .`
- **Build Command** : `node --version` (aucune dépendance à installer)
- **Start Command** : `node backend/server.js`
- **Health Check** : `/api/health`
- **Disque persistant** : `/var/data` monté sur `DATA_DIR=/var/data/elen` (pour conserver `db.json` et `audit.log`)
- **Variables** à définir dans le tableau de bord Render (ne jamais les committer) :
  - `DATABASE_URL` (recommandé — chaîne de connexion Neon PostgreSQL) ;
  - `AI_API_KEY` (facultatif — active l'IA distante pour les questions libres)
  - `AI_MODEL` (`gpt-4o-mini` par défaut)
  - `AI_API_URL` (par défaut `https://api.openai.com/v1`)
  - `CORS_ORIGINS` (domaines web autorisés, séparés par des virgules)
  - `HOST=0.0.0.0` (déjà dans le Blueprint)

Étapes :
1. Pousser ce projet sur un dépôt GitHub (sans `.env`, sans `backend/data/`).
2. Dans Render : **New → Blueprint** → sélectionner le dépôt, ou **New → Web Service** avec les commandes ci-dessus.
3. Renseigner les variables (au minimum aucune n'est obligatoire pour démarrer ; `AI_API_KEY` est facultative).
4. Après déploiement, ouvrir `https://<service>.onrender.com/api/health` → `{ "status": "ok", "storage": "neon-postgresql" }` et vérifier le frontend à la racine.
5. Dans l'application de bureau : **Paramètres → Adresse du serveur Elen** = `https://<service>.onrender.com`. Créer un compte via **Cloud → Créer un compte**.

> En production, renseignez `DATABASE_URL` avec la chaîne de connexion Neon (pooler recommandé). Le serveur crée automatiquement `elen_sheets_state` au démarrage. Sans `DATABASE_URL`, il revient au stockage JSON local. Le stockage JSONB actuel charge l'état en mémoire et le sauvegarde par lot : déployez une seule instance du service pour éviter les écritures concurrentes.

## 2. VPS Linux avec HTTPS

```bash
# Node.js 20+ installé
git clone <dépôt> /opt/elen-sheets && cd /opt/elen-sheets
mkdir -p /var/lib/elen
PORT=8787 HOST=127.0.0.1 DATA_DIR=/var/lib/elen FRONTEND_DIR=/opt/elen-sheets/frontend \
  node backend/server.js
```

Service systemd (exemple) :

```ini
[Unit]
Description=Elen Sheets API
After=network.target

[Service]
WorkingDirectory=/opt/elen-sheets
Environment=PORT=8787
Environment=HOST=127.0.0.1
Environment=DATA_DIR=/var/lib/elen
Environment=CORS_ORIGINS=https://elen.exemple.com
EnvironmentFile=-/etc/elen-sheets.env
ExecStart=/usr/bin/node backend/server.js
Restart=always
User=elen

[Install]
WantedBy=multi-user.target
```

Proxy TLS : voir `deploy/Caddyfile.example` (Caddy automatique) ou le bloc Nginx commenté.

Sauvegarde : copier périodiquement `DATA_DIR/db.json` (et `audit.log`).

## 3. GitHub

- Le projet n'a pas de workflow CI fourni ; une CI minimale peut lancer `node --test tests/*.test.js` et `node scripts/check.js` sur `ubuntu-latest` (Node 20). La compilation Windows peut être ajoutée sur `windows-latest` avec rustup + Visual Studio Build Tools + `cargo tauri build`.
- Ne commitez jamais `.env`, `backend/data/`, `src-tauri/target/`, `src-tauri/gen/`, `node_modules/` (déjà dans `.gitignore`).
- Les clés (`AI_API_KEY`, certificats de signature) vont dans les secrets GitHub / Render.

## 4. Application de bureau

L'application Tauri 2 est autonome et n'a pas besoin du serveur pour démarrer (mode local). Le serveur distant est configuré par l'utilisateur dans **Paramètres**. Pour embarquer une URL par défaut, modifiez `defaultServerUrl()` dans `frontend/js/api.js` avant compilation.

## 5. Vérification après déploiement

1. `GET /api/health` → `status: "ok"`.
2. Ouvrir le frontend : l'accueil s'affiche, le bandeau « Serveur connecté » apparaît.
3. Créer un compte, créer un classeur, vérifier qu'il apparaît dans **Récents** avec le chip « Synchronisé ».
4. Se connecter avec un second compte, partager par e-mail (lecture), vérifier que le second compte voit le document dans **Partagés**.
5. Couper le serveur : l'application continue de fonctionner en local, les modifications sont mises en file ; relancer le serveur → synchronisation automatique.
