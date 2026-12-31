# API Elen Sheets — référence

Base : `http://HOST:PORT` (défaut local `http://127.0.0.1:8787`). Toutes les réponses sont en JSON UTF-8. Les erreurs ont la forme `{ "error": "code", "message": "texte lisible en français" }`.

Authentification : en-tête `Authorization: Bearer <token>` obtenu par `/api/auth/register` ou `/api/auth/login`.

## Santé

### `GET /api/health`
Réponse 200 : `{ "status": "ok", "name": "Elen Sheets API", "version": "1.0.0", "time": "...", "uptime": 12, "ai": false, "storage": "json-file" }`

### `GET /api/ai/status`
Réponse 200 : `{ "configured": false, "model": "gpt-4o-mini" }`

## Authentification

| Méthode et route | Corps | Réponse | Erreurs |
|---|---|---|---|
| `POST /api/auth/register` | `{ email, password, name? }` | 201 `{ user, token }` | 400 `invalid_email`, `weak_password` (min. 8) ; 409 `email_taken` ; 429 `rate_limited` |
| `POST /api/auth/login` | `{ email, password }` | 200 `{ user, token }` | 401 `invalid_credentials` ; 429 |
| `POST /api/auth/logout` | — | 200 `{ ok: true }` | — |
| `GET /api/auth/me` | — | 200 `{ user }` | 401 `unauthorized` |

`user` : `{ id, name, email, createdAt }`. Le mot de passe et le sel ne sont jamais renvoyés.

## Documents (authentification requise)

Un classeur est `{ id, name, data: { name, active, sheets }, version, favorite, role, ownerId, ownerName, createdAt, updatedAt, sharedWith }`.

| Méthode et route | Permission | Corps | Réponse |
|---|---|---|---|
| `GET /api/documents` | connecté | — | 200 `{ documents }` (possédés + partagés) |
| `POST /api/documents` | connecté | `{ name?, data }` | 201 `{ document }` (version 1) |
| `GET /api/documents/:id` | lecture | — | 200 `{ document }` |
| `PUT /api/documents/:id` | écriture | `{ name?, data?, baseVersion?, force? }` | 200 `{ document }` ; **409** `{ error: "conflict", document }` si `baseVersion ≠ version` et `force !== true` |
| `DELETE /api/documents/:id` | propriétaire | — | 200 `{ ok: true }` |
| `POST /api/documents/:id/favorite` | lecture | `{ favorite: true }` | 200 `{ favorite }` |
| `POST /api/documents/:id/share` | propriétaire | `{ email, role: "read"\|"write" }` | 200 `{ sharedWith }` ; 404 `user_not_found` ; 400 `invalid_share` |
| `POST /api/documents/:id/share-link` | propriétaire | `{ role }` | 201 `{ token, role, path }` (`path` = `/api/share/<token>`) |
| `GET /api/documents/:id/comments` | lecture | — | 200 `{ comments }` |
| `POST /api/documents/:id/comments` | lecture | `{ text, cell? }` | 201 `{ comment }` |
| `GET /api/documents/:id/versions` | lecture | — | 200 `{ versions: [{ version, name, savedAt }] }` |
| `GET /api/documents/:id/versions/:n` | lecture | — | 200 `{ version: { version, name, data, savedAt, savedBy } }` |

Validation : `data.sheets` doit être un tableau non vide ; taille maximale du corps 25 Mo. Chaque mise à jour conserve l'ancienne version (20 dernières par document).

## Lien de partage (jeton de capacité, sans compte)

| Méthode et route | Corps | Réponse |
|---|---|---|
| `GET /api/share/:token` | — | 200 `{ document: { id, name, data, version, role, ownerName, updatedAt } }` ; 404 |
| `PUT /api/share/:token` | `{ name?, data, baseVersion?, force? }` | 200 `{ document }` si le lien est `write` ; 403 sinon ; 409 conflit |

## Activité

`GET /api/activity` (connecté) → 200 `{ activity: [{ id, action, target, at }] }` (50 dernières entrées de l'utilisateur).

## IA distante

`POST /api/ai/chat` (connecté, 20 requêtes/min max) — corps `{ question, context? }`.
- 200 `{ reply }` si `AI_API_KEY` est configurée côté serveur ;
- 503 `{ error: "ai_not_configured", message }` sinon ;
- 502 `ai_upstream_error` / 504 `ai_timeout` si le fournisseur échoue ;
- 401 si non connecté, 429 si limite atteinte.

Le serveur envoie au fournisseur (compatible OpenAI, `AI_API_URL`, `AI_MODEL`) une consigne système imposant le français, la brièveté et l'interdiction d'inventer des chiffres, puis le contexte calculé localement.

## Fichiers statiques

`GET /*` hors `/api/*` sert `frontend/` (MIME adaptés, `Cache-Control` court, protection contre la traversée de répertoire, repli `index.html`).

## Limites et sécurité
- Limiteur : 30 requêtes/min/IP sur `/api/auth/*`, 20/min sur `/api/ai/chat`.
- CORS autorisé : même hôte, `localhost`, `127.0.0.1`, `[::1]`, `tauri://localhost`, `http(s)://tauri.localhost`, plus `CORS_ORIGINS`.
- Les jetons de session expirent après 30 jours ; la déconnexion les supprime.
