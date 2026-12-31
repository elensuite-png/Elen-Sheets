'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../backend/server.js');

let app, base, dataDir;

async function req(method, route, body, token) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { /* pas du JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}
const sampleDoc = (name) => ({
  name: name || 'Classeur test',
  data: { name: name || 'Classeur test', active: 's1', sheets: [{ id: 's1', name: 'Feuille 1', rows: 100, cols: 26, cells: { A1: { v: 'Budget' }, B1: { v: '=1+1' } }, colW: {}, rowH: {}, merges: [], charts: [], rules: [] }] }
});

test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elen-api-'));
  process.env.DATA_DIR = dataDir;
  delete process.env.AI_API_KEY;
  app = await createApp({ dataDir });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + app.server.address().port;
});
test.after(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('santé de l’API et frontend statique', async () => {
  const h = await req('GET', '/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.json.status, 'ok');
  assert.equal(h.json.name, 'Elen Sheets API');
  assert.equal(h.json.ai, false);
  const index = await req('GET', '/');
  assert.equal(index.status, 200);
  assert.match(index.text, /Elen Sheets/);
  assert.match(index.headers.get('content-type'), /text\/html/);
  const traversal = await req('GET', '/..%2f..%2fbackend/server.js');
  assert.ok(!traversal.text.includes('createApp'), 'pas de traversée de répertoire');
  const unknown = await req('GET', '/api/inconnu');
  assert.equal(unknown.status, 404);
});

test('inscription, validation et doublons', async () => {
  const bad = await req('POST', '/api/auth/register', { email: 'pas-un-email', password: 'motdepasse1' });
  assert.equal(bad.status, 400);
  const weak = await req('POST', '/api/auth/register', { email: 'a@b.com', password: '123' });
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error, 'weak_password');
  const ok = await req('POST', '/api/auth/register', { email: 'Awa@Elen.test', password: 'motdepasse1', name: 'Awa' });
  assert.equal(ok.status, 201);
  assert.ok(ok.json.token && ok.json.user.id);
  assert.equal(ok.json.user.email, 'awa@elen.test');
  assert.ok(!('passwordHash' in ok.json.user));
  const dup = await req('POST', '/api/auth/register', { email: 'awa@elen.test', password: 'motdepasse2' });
  assert.equal(dup.status, 409);
});

test('connexion, session et déconnexion', async () => {
  const wrong = await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'mauvais' });
  assert.equal(wrong.status, 401);
  const ok = await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' });
  assert.equal(ok.status, 200);
  const token = ok.json.token;
  const me = await req('GET', '/api/auth/me', undefined, token);
  assert.equal(me.status, 200);
  assert.equal(me.json.user.name, 'Awa');
  const noAuth = await req('GET', '/api/auth/me');
  assert.equal(noAuth.status, 401);
  const out = await req('POST', '/api/auth/logout', {}, token);
  assert.equal(out.status, 200);
  const after = await req('GET', '/api/auth/me', undefined, token);
  assert.equal(after.status, 401);
});

test('documents : création, lecture, mise à jour, versions, favoris', async () => {
  const token = (await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' })).json.token;
  const created = await req('POST', '/api/documents', sampleDoc('Budget 2026'), token);
  assert.equal(created.status, 201);
  const id = created.json.document.id;
  assert.equal(created.json.document.version, 1);
  assert.equal(created.json.document.role, 'owner');

  const got = await req('GET', '/api/documents/' + id, undefined, token);
  assert.equal(got.status, 200);
  assert.equal(got.json.document.data.sheets[0].cells.A1.v, 'Budget');

  const list = await req('GET', '/api/documents', undefined, token);
  assert.equal(list.json.documents.length, 1);

  const upd = await req('PUT', '/api/documents/' + id, { name: 'Budget 2026 v2', data: sampleDoc('v2').data, baseVersion: 1 }, token);
  assert.equal(upd.status, 200);
  assert.equal(upd.json.document.version, 2);

  // Conflit de version
  const conflict = await req('PUT', '/api/documents/' + id, { name: 'Écrasement', data: sampleDoc('x').data, baseVersion: 1 }, token);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.error, 'conflict');
  assert.equal(conflict.json.document.version, 2);

  // Résolution forcée
  const forced = await req('PUT', '/api/documents/' + id, { name: 'Budget 2026 v3', data: sampleDoc('v3').data, baseVersion: 1, force: true }, token);
  assert.equal(forced.status, 200);
  assert.equal(forced.json.document.version, 3);

  const versions = await req('GET', '/api/documents/' + id + '/versions', undefined, token);
  assert.equal(versions.status, 200);
  assert.ok(versions.json.versions.length >= 2);
  const v1 = await req('GET', '/api/documents/' + id + '/versions/1', undefined, token);
  assert.equal(v1.json.version.data.sheets[0].cells.A1.v, 'Budget');

  const fav = await req('POST', '/api/documents/' + id + '/favorite', { favorite: true }, token);
  assert.equal(fav.json.favorite, true);
  const list2 = await req('GET', '/api/documents', undefined, token);
  assert.equal(list2.json.documents[0].favorite, true);

  const act = await req('GET', '/api/activity', undefined, token);
  assert.ok(act.json.activity.length >= 2);
});

test('partage : permissions lecture/écriture, utilisateur non autorisé', async () => {
  const owner = (await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' })).json.token;
  const created = await req('POST', '/api/documents', sampleDoc('Partagé'), owner);
  const id = created.json.document.id;

  const other = await req('POST', '/api/auth/register', { email: 'jean@elen.test', password: 'motdepasse2', name: 'Jean' });
  const jean = other.json.token;
  const intruder = await req('POST', '/api/auth/register', { email: 'paul@elen.test', password: 'motdepasse3', name: 'Paul' });

  const denied = await req('GET', '/api/documents/' + id, undefined, jean);
  assert.equal(denied.status, 403);

  const share = await req('POST', '/api/documents/' + id + '/share', { email: 'jean@elen.test', role: 'read' }, owner);
  assert.equal(share.status, 200);
  assert.equal(share.json.sharedWith.length, 1);
  assert.equal(share.json.sharedWith[0].role, 'read');

  const read = await req('GET', '/api/documents/' + id, undefined, jean);
  assert.equal(read.status, 200);
  assert.equal(read.json.document.role, 'read');
  const writeDenied = await req('PUT', '/api/documents/' + id, { name: 'x', data: sampleDoc().data, baseVersion: 1 }, jean);
  assert.equal(writeDenied.status, 403);
  const delDenied = await req('DELETE', '/api/documents/' + id, undefined, jean);
  assert.equal(delDenied.status, 403);

  await req('POST', '/api/documents/' + id + '/share', { email: 'jean@elen.test', role: 'write' }, owner);
  const writeOk = await req('PUT', '/api/documents/' + id, { name: 'Modifié par Jean', data: sampleDoc('Jean').data, baseVersion: 1 }, jean);
  assert.equal(writeOk.status, 200);
  assert.equal(writeOk.json.document.version, 2);

  const intruderRead = await req('GET', '/api/documents/' + id, undefined, intruder.json.token);
  assert.equal(intruderRead.status, 403);
  const shareSelf = await req('POST', '/api/documents/' + id + '/share', { email: 'awa@elen.test', role: 'read' }, owner);
  assert.equal(shareSelf.status, 400);
  const shareUnknown = await req('POST', '/api/documents/' + id + '/share', { email: 'inconnu@elen.test', role: 'read' }, owner);
  assert.equal(shareUnknown.status, 404);
});

test('lien de partage sécurisé (lecture et écriture)', async () => {
  const owner = (await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' })).json.token;
  const id = (await req('POST', '/api/documents', sampleDoc('Lien'), owner)).json.document.id;
  const link = await req('POST', '/api/documents/' + id + '/share-link', { role: 'read' }, owner);
  assert.equal(link.status, 201);
  const token = link.json.token;
  const get = await req('GET', '/api/share/' + token);
  assert.equal(get.status, 200);
  assert.equal(get.json.document.role, 'read');
  const putDenied = await req('PUT', '/api/share/' + token, { data: sampleDoc('x').data, baseVersion: 1 });
  assert.equal(putDenied.status, 403);
  const wlink = await req('POST', '/api/documents/' + id + '/share-link', { role: 'write' }, owner);
  const putOk = await req('PUT', '/api/share/' + wlink.json.token, { name: 'Via lien', data: sampleDoc('Via lien').data, baseVersion: 1 });
  assert.equal(putOk.status, 200);
  assert.equal(putOk.json.document.version, 2);
  const badLink = await req('GET', '/api/share/invalide');
  assert.equal(badLink.status, 404);
});

test('commentaires', async () => {
  const owner = (await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' })).json.token;
  const id = (await req('POST', '/api/documents', sampleDoc('Commentaires'), owner)).json.document.id;
  const c1 = await req('POST', '/api/documents/' + id + '/comments', { text: 'Vérifier le total', cell: 'B10' }, owner);
  assert.equal(c1.status, 201);
  assert.equal(c1.json.comment.authorName, 'Awa');
  const empty = await req('POST', '/api/documents/' + id + '/comments', { text: '   ' }, owner);
  assert.equal(empty.status, 400);
  const list = await req('GET', '/api/documents/' + id + '/comments', undefined, owner);
  assert.equal(list.json.comments.length, 1);
  assert.equal(list.json.comments[0].cell, 'B10');
});

test('suppression d’un document et accès des autres utilisateurs', async () => {
  const owner = (await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' })).json.token;
  const jean = (await req('POST', '/api/auth/login', { email: 'jean@elen.test', password: 'motdepasse2' })).json.token;
  const id = (await req('POST', '/api/documents', sampleDoc('À supprimer'), owner)).json.document.id;
  const del = await req('DELETE', '/api/documents/' + id, undefined, owner);
  assert.equal(del.status, 200);
  const gone = await req('GET', '/api/documents/' + id, undefined, owner);
  assert.equal(gone.status, 404);
  // Jean ne voit pas les documents d'Awa non partagés
  const list = await req('GET', '/api/documents', undefined, jean);
  assert.ok(list.json.documents.every((d) => d.name !== 'À supprimer'));
});

test('IA distante non configurée : erreur claire, pas de fausse réussite', async () => {
  const token = (await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' })).json.token;
  const st = await req('GET', '/api/ai/status');
  assert.equal(st.json.configured, false);
  const chat = await req('POST', '/api/ai/chat', { question: 'Bonjour ?' }, token);
  assert.equal(chat.status, 503);
  assert.equal(chat.json.error, 'ai_not_configured');
  const anon = await req('POST', '/api/ai/chat', { question: 'Bonjour ?' });
  assert.equal(anon.status, 401);
});

test('données invalides rejetées', async () => {
  const token = (await req('POST', '/api/auth/login', { email: 'awa@elen.test', password: 'motdepasse1' })).json.token;
  const noSheets = await req('POST', '/api/documents', { name: 'Vide', data: { sheets: [] } }, token);
  assert.equal(noSheets.status, 400);
  const bad = await fetch(base + '/api/documents', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: '{pas du json' });
  assert.equal(bad.status, 400);
  const h = await req('GET', '/api/health');
  assert.equal(h.json.status, 'ok', 'le serveur reste opérationnel après une requête invalide');
});
