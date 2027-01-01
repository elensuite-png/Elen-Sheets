#!/usr/bin/env node
/* Elen Sheets — API backend (Node.js sans dépendance externe)
 * Authentification, documents, partage, versions, commentaires, activité, IA distante optionnelle.
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const APP_VERSION = '1.0.0';
const MAX_BODY = 25 * 1024 * 1024; // 25 Mo
const SESSION_DAYS = 30;

function uid(prefix) { return (prefix || 'id') + '_' + crypto.randomBytes(9).toString('base64url'); }
function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function nowISO() { return new Date().toISOString(); }

function sanitizeText(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 200); }
function validEmail(s) { return typeof s === 'string' && s.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); }

async function createStore(dataDir) {
  const defaults = () => ({ users: [], sessions: {}, documents: [], shares: [], favorites: {}, comments: [], versions: [], activity: [], shareLinks: {} });
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(databaseUrl);
    await sql.query(`CREATE TABLE IF NOT EXISTS elen_sheets_state (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      state JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    const rows = await sql.query('SELECT state FROM elen_sheets_state WHERE id = 1');
    let db = Object.assign(defaults(), rows[0]?.state || {});
    if (!rows.length) {
      await sql.query('INSERT INTO elen_sheets_state (id, state) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING', [JSON.stringify(db)]);
    }
    let pending = Promise.resolve();
    let lastError = null;
    function persistNow() {
      const snapshot = JSON.stringify(db);
      pending = pending.then(() => sql.query(
        'INSERT INTO elen_sheets_state (id, state, updated_at) VALUES (1, $1::jsonb, NOW()) ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()',
        [snapshot]
      )).then(() => { lastError = null; }).catch((error) => {
        lastError = error;
        console.error('[elen] sauvegarde Neon impossible :', error.message);
      });
      return pending;
    }
    // Chaque mutation est envoyée immédiatement à Neon ; les écritures sont
    // sérialisées pour conserver l'ordre au sein de l'instance du serveur.
    function save() { void persistNow(); }
    async function flush() {
      await persistNow();
      if (lastError) throw lastError;
    }
    return { db, save, flush, dataDir, storage: 'neon-postgresql' };
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const dbFile = path.join(dataDir, 'db.json');
  let db = defaults();
  try {
    if (fs.existsSync(dbFile)) {
      const raw = fs.readFileSync(dbFile, 'utf8');
      if (raw.trim()) db = Object.assign(db, JSON.parse(raw));
    }
  } catch (e) {
    console.error('[elen] base locale illisible, sauvegarde de côté :', e.message);
    try { fs.copyFileSync(dbFile, dbFile + '.broken-' + Date.now()); } catch (e2) { /* ignore */ }
  }
  let timer = null;
  function persistNow() {
    const tmp = dbFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, dbFile);
  }
  function save() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; try { persistNow(); } catch (e) { console.error('[elen] écriture impossible :', e.message); } }, 60);
  }
  async function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    try { persistNow(); } catch (e) { console.error('[elen] écriture finale impossible :', e.message); }
  }
  return { db, save, flush, dataDir, storage: 'json-file' };
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}
function verifyPassword(password, user) {
  const test = Buffer.from(hashPassword(password, user.salt), 'hex');
  const ref = Buffer.from(user.passwordHash, 'hex');
  return test.length === ref.length && crypto.timingSafeEqual(test, ref);
}

async function createApp(options) {
  options = options || {};
  const rootDir = path.resolve(__dirname, '..');
  const dataDir = path.resolve(options.dataDir || process.env.DATA_DIR || path.join(__dirname, 'data'));
  const frontendDir = path.resolve(options.frontendDir || process.env.FRONTEND_DIR || path.join(rootDir, 'frontend'));
  const store = await createStore(dataDir);
  const auditFile = path.join(dataDir, 'audit.log');
  const corsExtra = String(process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

  function audit(event, req, details) {
    try {
      const line = JSON.stringify({ at: nowISO(), event, ip: req.socket.remoteAddress, details: details || {} });
      fs.appendFileSync(auditFile, line + '\n');
    } catch (e) { /* journal non critique */ }
  }

  // ---------- Aides HTTP ----------
  function setCors(req, res) {
    const origin = req.headers.origin;
    if (!origin) return;
    let allowed = false;
    if (corsExtra.includes('*') || corsExtra.includes(origin)) allowed = true;
    else if (/^(tauri:\/\/localhost|https?:\/\/tauri\.localhost|http:\/\/localhost(:\d+)?|https?:\/\/127\.0\.0\.1(:\d+)?|https?:\/\/\[::1\](:\d+)?)$/.test(origin)) allowed = true;
    else {
      try { if (new URL(origin).host === req.headers.host) allowed = true; } catch (e) { /* ignore */ }
    }
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
  }
  function send(res, status, obj, extraHeaders) {
    const body = JSON.stringify(obj);
    res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extraHeaders || {}));
    res.end(body);
  }
  function fail(res, status, error, message) { send(res, status, { error, message }); }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) { reject(Object.assign(new Error('Corps de requête trop volumineux'), { status: 413, code: 'payload_too_large' })); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        if (!chunks.length) return resolve({});
        try {
          const text = Buffer.concat(chunks).toString('utf8');
          const parsed = JSON.parse(text);
          if (parsed === null || typeof parsed !== 'object') return reject(Object.assign(new Error('Objet JSON attendu'), { status: 400, code: 'invalid_json' }));
          resolve(parsed);
        } catch (e) { reject(Object.assign(new Error('JSON invalide'), { status: 400, code: 'invalid_json' })); }
      });
      req.on('error', reject);
    });
  }

  // Limiteur de débit simple (par IP et par route)
  const buckets = new Map();
  function rateLimit(req, key, max, windowMs) {
    const ip = req.socket.remoteAddress || 'unknown';
    const k = key + ':' + ip;
    const now = Date.now();
    let b = buckets.get(k);
    if (!b || b.reset < now) { b = { count: 0, reset: now + windowMs }; buckets.set(k, b); }
    b.count++;
    if (buckets.size > 5000) { for (const [kk, v] of buckets) if (v.reset < now) buckets.delete(kk); }
    return b.count <= max;
  }

  // ---------- Authentification ----------
  function currentUser(req) {
    const h = req.headers.authorization || '';
    const m = /^Bearer\s+([A-Za-z0-9_-]+)$/.exec(h);
    if (!m) return null;
    const session = store.db.sessions[sha256(m[1])];
    if (!session) return null;
    if (session.expiresAt < Date.now()) { delete store.db.sessions[sha256(m[1])]; store.save(); return null; }
    return store.db.users.find((u) => u.id === session.userId) || null;
  }
  function publicUser(u) { return { id: u.id, name: u.name, email: u.email, createdAt: u.createdAt }; }
  function logActivity(userId, action, target) {
    store.db.activity.unshift({ id: uid('act'), userId, action, target: target || '', at: nowISO() });
    if (store.db.activity.length > 2000) store.db.activity.length = 2000;
  }
  function createSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    store.db.sessions[sha256(token)] = { userId, createdAt: Date.now(), expiresAt: Date.now() + SESSION_DAYS * 86400000 };
    return token;
  }

  // ---------- Documents et permissions ----------
  function docById(id) { return store.db.documents.find((d) => d.id === id) || null; }
  function shareFor(docId, userId) { return store.db.shares.find((s) => s.docId === docId && s.userId === userId) || null; }
  function roleFor(doc, user) {
    if (!doc || !user) return null;
    if (doc.ownerId === user.id) return 'owner';
    const sh = shareFor(doc.id, user.id);
    return sh ? sh.role : null;
  }
  function isFavorite(userId, docId) { return !!(store.db.favorites[userId] && store.db.favorites[userId][docId]); }
  function publicDoc(doc, user, role) {
    const owner = store.db.users.find((u) => u.id === doc.ownerId);
    return {
      id: doc.id, name: doc.name, data: doc.data, version: doc.version,
      favorite: user ? isFavorite(user.id, doc.id) : false,
      role: role || roleFor(doc, user), ownerId: doc.ownerId, ownerName: owner ? owner.name : 'Inconnu',
      createdAt: doc.createdAt, updatedAt: doc.updatedAt,
      sharedWith: store.db.shares.filter((s) => s.docId === doc.id).map((s) => {
        const u = store.db.users.find((x) => x.id === s.userId);
        return { userId: s.userId, name: u ? u.name : '', email: u ? u.email : '', role: s.role };
      })
    };
  }
  function validateDocPayload(body) {
    if (!body || typeof body !== 'object') return 'Données manquantes';
    const name = sanitizeText(body.name, 120) || 'Classeur sans titre';
    const data = body.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.sheets) || !data.sheets.length) return 'Le classeur doit contenir au moins une feuille';
    if (JSON.stringify(data).length > MAX_BODY) return 'Classeur trop volumineux';
    return null;
  }

  // ---------- Routeur ----------
  async function handleApi(req, res, url) {
    const p = url.pathname;
    const method = req.method;

    if (method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    // Santé
    if (p === '/api/health' && method === 'GET') {
      return send(res, 200, { status: 'ok', name: 'Elen Sheets API', version: APP_VERSION, time: nowISO(), uptime: Math.round(process.uptime()), ai: !!process.env.AI_API_KEY, storage: store.storage });
    }
    if (p === '/api/ai/status' && method === 'GET') {
      return send(res, 200, { configured: !!process.env.AI_API_KEY, model: process.env.AI_MODEL || 'gpt-4o-mini' });
    }

    // Authentification
    if (p === '/api/auth/register' && method === 'POST') {
      if (!rateLimit(req, 'auth', 30, 60000)) return fail(res, 429, 'rate_limited', 'Trop de tentatives. Réessayez dans une minute.');
      const body = await readBody(req);
      const email = sanitizeText(body.email, 160).toLowerCase();
      const password = String(body.password || '');
      const name = sanitizeText(body.name, 80) || email.split('@')[0];
      if (!validEmail(email)) return fail(res, 400, 'invalid_email', 'Adresse e-mail invalide.');
      if (password.length < 8) return fail(res, 400, 'weak_password', 'Le mot de passe doit contenir au moins 8 caractères.');
      if (store.db.users.some((u) => u.email === email)) return fail(res, 409, 'email_taken', 'Un compte existe déjà avec cette adresse.');
      const salt = crypto.randomBytes(16).toString('hex');
      const user = { id: uid('usr'), email, name, salt, passwordHash: hashPassword(password, salt), createdAt: nowISO() };
      store.db.users.push(user);
      const token = createSession(user.id);
      logActivity(user.id, 'Inscription');
      store.save();
      audit('auth.register', req, { userId: user.id });
      return send(res, 201, { user: publicUser(user), token });
    }
    if (p === '/api/auth/login' && method === 'POST') {
      if (!rateLimit(req, 'auth', 30, 60000)) return fail(res, 429, 'rate_limited', 'Trop de tentatives. Réessayez dans une minute.');
      const body = await readBody(req);
      const email = sanitizeText(body.email, 160).toLowerCase();
      const user = store.db.users.find((u) => u.email === email);
      if (!user || !verifyPassword(String(body.password || ''), user)) {
        audit('auth.login.failed', req, { email });
        return fail(res, 401, 'invalid_credentials', 'Adresse e-mail ou mot de passe incorrect.');
      }
      const token = createSession(user.id);
      logActivity(user.id, 'Connexion');
      store.save();
      audit('auth.login', req, { userId: user.id });
      return send(res, 200, { user: publicUser(user), token });
    }
    if (p === '/api/auth/logout' && method === 'POST') {
      const h = req.headers.authorization || '';
      const m = /^Bearer\s+([A-Za-z0-9_-]+)$/.exec(h);
      if (m) { delete store.db.sessions[sha256(m[1])]; store.save(); }
      return send(res, 200, { ok: true });
    }
    if (p === '/api/auth/me' && method === 'GET') {
      const user = currentUser(req);
      if (!user) return fail(res, 401, 'unauthorized', 'Session expirée ou absente.');
      return send(res, 200, { user: publicUser(user) });
    }

    // IA distante
    if (p === '/api/ai/chat' && method === 'POST') {
      const user = currentUser(req);
      if (!user) return fail(res, 401, 'unauthorized', 'Connectez-vous pour utiliser l’IA distante.');
      if (!rateLimit(req, 'ai', 20, 60000)) return fail(res, 429, 'rate_limited', 'Limite de requêtes IA atteinte. Réessayez dans une minute.');
      if (!process.env.AI_API_KEY) return fail(res, 503, 'ai_not_configured', 'IA distante non configurée sur le serveur. Elen AI local reste disponible.');
      const body = await readBody(req);
      const question = sanitizeText(body.question, 2000);
      const context = sanitizeText(body.context, 6000);
      if (!question) return fail(res, 400, 'invalid_request', 'Question vide.');
      const provider = String(process.env.AI_PROVIDER || 'openai').toLowerCase();
      const model = process.env.AI_MODEL || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini');
      const systemPrompt = 'Tu es Elen AI, assistant de tableur. Réponds en français, brièvement. Utilise uniquement les chiffres fournis dans le contexte. N’invente jamais de résultat de calcul. Si une donnée manque, dis-le.';
      const userPrompt = 'Contexte du classeur (calculé par le moteur local) :\\n' + (context || '(aucun)') + '\\n\\nQuestion : ' + question;
      try {
        let r, data, reply = '';
        if (provider === 'gemini') {
          const base = (process.env.AI_API_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\\/+$/, '');
          const endpoint = base + '/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(process.env.AI_API_KEY);
          r = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 700 }
            }),
            signal: AbortSignal.timeout(25000)
          });
          data = await r.json().catch(() => null);
          reply = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
            ? data.candidates[0].content.parts.map((part) => part.text || '').join('').slice(0, 4000) : '';
        } else {
          const base = (process.env.AI_API_URL || 'https://api.openai.com/v1').replace(/\\/+$/, '');
          r = await fetch(base + '/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + process.env.AI_API_KEY },
            body: JSON.stringify({ model, temperature: 0.2, max_tokens: 700, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }] }),
            signal: AbortSignal.timeout(25000)
          });
          data = await r.json().catch(() => null);
          reply = data && data.choices && data.choices[0] && data.choices[0].message
            ? String(data.choices[0].message.content || '').slice(0, 4000) : '';
        }
        if (!r.ok) return fail(res, 502, 'ai_upstream_error', 'Le fournisseur IA a renvoyé une erreur (' + r.status + ').');
        if (!reply) return fail(res, 502, 'ai_upstream_error', 'Réponse IA vide.');
        return send(res, 200, { reply });
      } catch (e) {
        return fail(res, 504, 'ai_timeout', 'Le fournisseur IA ne répond pas.');
      }
    }

    // ---------- Documents (authentification requise) ----------
    if (p === '/api/documents' && method === 'GET') {
      const user = currentUser(req);
      if (!user) return fail(res, 401, 'unauthorized', 'Connectez-vous pour voir vos documents.');
      const docs = store.db.documents.filter((d) => roleFor(d, user)).map((d) => {
        const role = roleFor(d, user);
        const s = publicDoc(d, user, role);
        return s;
      }).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
      return send(res, 200, { documents: docs });
    }
    if (p === '/api/documents' && method === 'POST') {
      const user = currentUser(req);
      if (!user) return fail(res, 401, 'unauthorized', 'Connectez-vous pour enregistrer dans le cloud.');
      const body = await readBody(req);
      const errMsg = validateDocPayload(body);
      if (errMsg) return fail(res, 400, 'invalid_document', errMsg);
      const doc = { id: uid('doc'), ownerId: user.id, name: sanitizeText(body.name, 120) || 'Classeur sans titre', data: body.data, version: 1, createdAt: nowISO(), updatedAt: nowISO() };
      store.db.documents.push(doc);
      logActivity(user.id, 'Création', doc.name);
      store.save();
      audit('doc.create', req, { docId: doc.id, userId: user.id });
      return send(res, 201, { document: publicDoc(doc, user, 'owner') });
    }

    const m = /^\/api\/documents\/([A-Za-z0-9_-]+)(?:\/(share|share-link|comments|versions|favorite))?(?:\/([^/]+))?$/.exec(p);
    if (m) {
      const user = currentUser(req);
      const id = m[1];
      const sub = m[2] || '';
      const extra = m[3] || '';
      const doc = docById(id);
      if (!user) return fail(res, 401, 'unauthorized', 'Session expirée ou absente.');
      if (!doc) return fail(res, 404, 'not_found', 'Document introuvable.');
      const role = roleFor(doc, user);
      if (!role) return fail(res, 403, 'forbidden', 'Vous n’avez pas accès à ce document.');
      const canWrite = role === 'owner' || role === 'write';

      if (!sub && method === 'GET') return send(res, 200, { document: publicDoc(doc, user, role) });
      if (!sub && method === 'PUT') {
        if (!canWrite) return fail(res, 403, 'forbidden', 'Accès en lecture seule.');
        const body = await readBody(req);
        if (body.force !== true && body.baseVersion !== undefined && Number(body.baseVersion) !== doc.version) {
          return send(res, 409, { error: 'conflict', message: 'Le document a été modifié sur le serveur.', document: publicDoc(doc, user, role) });
        }
        if (body.name !== undefined) {
          const errMsg = validateDocPayload({ name: body.name, data: body.data || doc.data });
          if (errMsg) return fail(res, 400, 'invalid_document', errMsg);
          doc.name = sanitizeText(body.name, 120) || doc.name;
        }
        if (body.data !== undefined) {
          const errMsg = validateDocPayload(body);
          if (errMsg) return fail(res, 400, 'invalid_document', errMsg);
          store.db.versions.push({ docId: doc.id, version: doc.version, name: doc.name, data: doc.data, savedAt: doc.updatedAt, savedBy: user.id });
          const own = store.db.versions.filter((v) => v.docId === doc.id);
          if (own.length > 20) store.db.versions = store.db.versions.filter((v) => v.docId !== doc.id || own.indexOf(v) >= own.length - 20);
          doc.data = body.data;
        }
        doc.version++;
        doc.updatedAt = nowISO();
        logActivity(user.id, 'Modification', doc.name);
        store.save();
        audit('doc.update', req, { docId: doc.id, userId: user.id, version: doc.version });
        return send(res, 200, { document: publicDoc(doc, user, role) });
      }
      if (!sub && method === 'DELETE') {
        if (role !== 'owner') return fail(res, 403, 'forbidden', 'Seul le propriétaire peut supprimer ce document.');
        store.db.documents = store.db.documents.filter((d) => d.id !== doc.id);
        store.db.shares = store.db.shares.filter((s) => s.docId !== doc.id);
        store.db.comments = store.db.comments.filter((c) => c.docId !== doc.id);
        store.db.versions = store.db.versions.filter((v) => v.docId !== doc.id);
        logActivity(user.id, 'Suppression', doc.name);
        store.save();
        audit('doc.delete', req, { docId: doc.id, userId: user.id });
        return send(res, 200, { ok: true });
      }
      if (sub === 'favorite' && method === 'POST') {
        const body = await readBody(req);
        if (!store.db.favorites[user.id]) store.db.favorites[user.id] = {};
        if (body.favorite) store.db.favorites[user.id][doc.id] = true; else delete store.db.favorites[user.id][doc.id];
        store.save();
        return send(res, 200, { favorite: !!body.favorite });
      }
      if (sub === 'share' && method === 'POST') {
        if (role !== 'owner') return fail(res, 403, 'forbidden', 'Seul le propriétaire peut partager ce document.');
        const body = await readBody(req);
        const email = sanitizeText(body.email, 160).toLowerCase();
        const shareRole = body.role === 'write' ? 'write' : 'read';
        if (!validEmail(email)) return fail(res, 400, 'invalid_email', 'Adresse e-mail invalide.');
        const target = store.db.users.find((u) => u.email === email);
        if (!target) return fail(res, 404, 'user_not_found', 'Aucun utilisateur Elen avec cette adresse. Demandez-lui de créer son compte.');
        if (target.id === user.id) return fail(res, 400, 'invalid_share', 'Vous êtes déjà propriétaire de ce document.');
        let sh = shareFor(doc.id, target.id);
        if (sh) sh.role = shareRole; else { sh = { docId: doc.id, userId: target.id, role: shareRole, createdAt: nowISO() }; store.db.shares.push(sh); }
        logActivity(user.id, 'Partage', doc.name + ' → ' + email + ' (' + shareRole + ')');
        store.save();
        audit('doc.share', req, { docId: doc.id, target: target.id, role: shareRole });
        return send(res, 200, { sharedWith: publicDoc(doc, user, role).sharedWith });
      }
      if (sub === 'share-link' && method === 'POST') {
        if (role !== 'owner') return fail(res, 403, 'forbidden', 'Seul le propriétaire peut créer un lien de partage.');
        const body = await readBody(req);
        const linkRole = body.role === 'write' ? 'write' : 'read';
        const token = crypto.randomBytes(24).toString('base64url');
        store.db.shareLinks[token] = { docId: doc.id, role: linkRole, createdBy: user.id, createdAt: nowISO() };
        store.save();
        return send(res, 201, { token, role: linkRole, path: '/api/share/' + token });
      }
      if (sub === 'comments' && method === 'GET') {
        const list = store.db.comments.filter((c) => c.docId === doc.id).map((c) => {
          const u = store.db.users.find((x) => x.id === c.userId);
          return { id: c.id, authorName: u ? u.name : 'Utilisateur', text: c.text, cell: c.cell || '', createdAt: c.createdAt };
        });
        return send(res, 200, { comments: list });
      }
      if (sub === 'comments' && method === 'POST') {
        const body = await readBody(req);
        const text = sanitizeText(body.text, 2000);
        if (!text) return fail(res, 400, 'invalid_comment', 'Commentaire vide.');
        const c = { id: uid('cmt'), docId: doc.id, userId: user.id, text, cell: sanitizeText(body.cell, 10).toUpperCase(), createdAt: nowISO() };
        store.db.comments.push(c);
        logActivity(user.id, 'Commentaire', doc.name);
        store.save();
        return send(res, 201, { comment: { id: c.id, authorName: user.name, text: c.text, cell: c.cell, createdAt: c.createdAt } });
      }
      if (sub === 'versions' && method === 'GET') {
        if (extra) {
          const v = store.db.versions.find((x) => x.docId === doc.id && String(x.version) === String(extra));
          if (!v) return fail(res, 404, 'not_found', 'Version introuvable.');
          return send(res, 200, { version: v });
        }
        const list = store.db.versions.filter((v) => v.docId === doc.id).map((v) => ({ version: v.version, name: v.name, savedAt: v.savedAt })).sort((a, b) => b.version - a.version);
        return send(res, 200, { versions: list });
      }
    }

    // Lien de partage public (jeton = capacité)
    const sm = /^\/api\/share\/([A-Za-z0-9_-]+)$/.exec(p);
    if (sm) {
      const link = store.db.shareLinks[sm[1]];
      if (!link) return fail(res, 404, 'not_found', 'Lien de partage invalide ou expiré.');
      const doc = docById(link.docId);
      if (!doc) return fail(res, 404, 'not_found', 'Document introuvable.');
      if (method === 'GET') {
        const owner = store.db.users.find((u) => u.id === doc.ownerId);
        return send(res, 200, { document: { id: doc.id, name: doc.name, data: doc.data, version: doc.version, role: link.role, ownerName: owner ? owner.name : 'Inconnu', updatedAt: doc.updatedAt } });
      }
      if (method === 'PUT') {
        if (link.role !== 'write') return fail(res, 403, 'forbidden', 'Ce lien permet seulement la lecture.');
        const body = await readBody(req);
        if (body.force !== true && body.baseVersion !== undefined && Number(body.baseVersion) !== doc.version) {
          return send(res, 409, { error: 'conflict', message: 'Le document a été modifié sur le serveur.' });
        }
        if (body.data !== undefined) {
          const errMsg = validateDocPayload({ name: body.name || doc.name, data: body.data });
          if (errMsg) return fail(res, 400, 'invalid_document', errMsg);
          store.db.versions.push({ docId: doc.id, version: doc.version, name: doc.name, data: doc.data, savedAt: doc.updatedAt, savedBy: 'link' });
          doc.data = body.data;
        }
        if (body.name !== undefined) doc.name = sanitizeText(body.name, 120) || doc.name;
        doc.version++;
        doc.updatedAt = nowISO();
        store.save();
        return send(res, 200, { document: { id: doc.id, name: doc.name, data: doc.data, version: doc.version, role: link.role, updatedAt: doc.updatedAt } });
      }
    }

    if (p === '/api/activity' && method === 'GET') {
      const user = currentUser(req);
      if (!user) return fail(res, 401, 'unauthorized', 'Session expirée ou absente.');
      return send(res, 200, { activity: store.db.activity.filter((a) => a.userId === user.id).slice(0, 50) });
    }

    return fail(res, 404, 'not_found', 'Route API inconnue.');
  }

  // ---------- Fichiers statiques du frontend ----------
  const MIME = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
  };
  function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }
    if (rel === '/' || rel === '') rel = '/index.html';
    const filePath = path.resolve(frontendDir, '.' + rel);
    if (!filePath.startsWith(frontendDir + path.sep) && filePath !== frontendDir) { res.writeHead(403); return res.end(); }
    fs.stat(filePath, (err, st) => {
      if (err || !st.isFile()) {
        // Repli SPA
        const index = path.join(frontendDir, 'index.html');
        fs.readFile(index, (e2, data) => {
          if (e2) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Frontend introuvable'); }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(req.method === 'HEAD' ? undefined : data);
        });
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(filePath).pipe(res);
    });
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://' + (req.headers.host || 'localhost')); } catch (e) { res.writeHead(400); return res.end(); }
    setCors(req, res);
    // En-têtes de sécurité de base
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (url.pathname.startsWith('/api/')) {
      try {
        if (methodOf(req) === 'OPTIONS') return await handleApi(req, res, url);
        await handleApi(req, res, url);
      } catch (e) {
        const status = e.status || 500;
        if (status >= 500) console.error('[elen] erreur serveur :', e);
        if (!res.headersSent) fail(res, status, e.code || 'server_error', status >= 500 ? 'Erreur interne du serveur.' : e.message);
        else res.end();
      }
      return;
    }
    serveStatic(req, res, url);
  });
  function methodOf(req) { return req.method; }

  return { server, store, dataDir, frontendDir, close: () => new Promise((resolve) => server.close(() => { store.flush(); resolve(); })) };
}

if (require.main === module) {
  (async () => {
    const app = await createApp({});
    const port = Number(process.env.PORT || 8787);
    const host = process.env.HOST || '127.0.0.1';
    app.server.listen(port, host, () => {
      console.log('[elen] Elen Sheets API v' + APP_VERSION + ' — http://' + host + ':' + port);
      console.log('[elen] Frontend : ' + app.frontendDir);
      console.log('[elen] Données  : ' + app.dataDir + ' (' + app.store.storage + ')');
      console.log('[elen] IA distante : ' + (process.env.AI_API_KEY ? 'configurée' : 'non configurée (Elen AI local uniquement)'));
    });
    const stop = () => { app.close().then(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  })().catch((error) => { console.error('[elen] démarrage impossible :', error); process.exit(1); });
}

module.exports = { createApp, APP_VERSION };
