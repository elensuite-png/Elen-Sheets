/* Elen Sheets — client API (serveur Elen), mode hors ligne et file de synchronisation */
(function (global) {
  'use strict';

  const LS_SETTINGS = 'elen-sheets:settings';
  const LS_TOKEN = 'elen-sheets:token';
  const LS_QUEUE = 'elen-sheets:syncq';
  const DEFAULT_TIMEOUT = 7000;

  function loadJSON(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* stockage indisponible */ }
  }
  function settings() {
    const s = loadJSON(LS_SETTINGS, {});
    return {
      serverUrl: s.serverUrl || defaultServerUrl(),
      timeoutMs: s.timeoutMs || DEFAULT_TIMEOUT,
      theme: s.theme || 'light',
      autoSync: s.autoSync !== false,
      remoteAi: s.remoteAi !== false,
      profile: s.profile || { name: '', email: '' }
    };
  }
  function saveSettings(patch) {
    const next = Object.assign(settings(), patch);
    saveJSON(LS_SETTINGS, next);
    return next;
  }
  function defaultServerUrl() {
    const desktop = !!(global.__TAURI__ || global.__TAURI_INTERNALS__);
    // En bureau, le serveur distant est configurable dans les paramètres.
    return desktop ? 'http://localhost:8787' : '';
  }
  function normalizeBase(url) {
    const u = String(url || '').trim().replace(/\/+$/, '');
    return u;
  }

  function createClient() {
    let online = false;
    let lastError = '';
    let checking = false;
    let listeners = [];
    let reconnectTimer = null;
    let backoff = 2000;

    function getToken() { try { return localStorage.getItem(LS_TOKEN) || ''; } catch (e) { return ''; } }
    function setToken(t) { try { if (t) localStorage.setItem(LS_TOKEN, t); else localStorage.removeItem(LS_TOKEN); } catch (e) { /* ignore */ } }
    function emit() { listeners.forEach((fn) => { try { fn({ online, lastError }); } catch (e) { /* ignore */ } }); }
    function onChange(fn) { listeners.push(fn); fn({ online, lastError }); }

    async function request(method, path, body, opts) {
      opts = opts || {};
      const st = settings();
      const base = opts.base !== undefined ? normalizeBase(opts.base) : normalizeBase(st.serverUrl);
      const url = base + path;
      const ctrl = new AbortController();
      const timeout = opts.timeoutMs || st.timeoutMs || DEFAULT_TIMEOUT;
      const timer = setTimeout(() => ctrl.abort(), timeout);
      const headers = { 'Accept': 'application/json' };
      if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
      const token = getToken();
      if (token) headers['Authorization'] = 'Bearer ' + token;
      try {
        const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
        clearTimeout(timer);
        let data = null;
        const text = await res.text();
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = { error: 'invalid_response', message: 'Réponse du serveur illisible' }; }
        if (!res.ok) {
          const err = new Error((data && (data.message || data.error)) || ('Erreur HTTP ' + res.status));
          err.status = res.status;
          err.code = data && data.error;
          err.data = data;
          throw err;
        }
        if (!opts.quiet) { online = true; lastError = ''; emit(); }
        return data;
      } catch (e) {
        clearTimeout(timer);
        if (e.name === 'AbortError') {
          const err = new Error('Délai d’attente dépassé (' + Math.round(timeout / 1000) + ' s)');
          err.code = 'timeout';
          if (!opts.quiet) markOffline(err.message);
          throw err;
        }
        if (e.status) throw e; // erreur HTTP : le serveur a répondu
        const err = new Error('Serveur indisponible');
        err.code = e.code || 'offline';
        if (!opts.quiet) markOffline(err.message);
        throw err;
      }
    }
    function markOffline(msg) {
      online = false; lastError = msg || 'Serveur indisponible'; emit();
      scheduleReconnect();
    }
    function scheduleReconnect() {
      if (reconnectTimer) return;
      reconnectTimer = setTimeout(async () => {
        reconnectTimer = null;
        const ok = await checkHealth(true);
        if (!ok) { backoff = Math.min(backoff * 1.5, 30000); scheduleReconnect(); }
        else { backoff = 2000; }
      }, backoff);
    }

    async function checkHealth(quiet) {
      if (checking) return online;
      checking = true;
      try {
        const st = settings();
        await request('GET', '/api/health', undefined, { quiet: true, timeoutMs: Math.min(st.timeoutMs || DEFAULT_TIMEOUT, 4000) });
        checking = false;
        if (!online) { online = true; lastError = ''; emit(); }
        fireReconnected();
        return true;
      } catch (e) {
        checking = false;
        if (online || !lastError) { online = false; lastError = e.message; emit(); }
        if (!quiet) scheduleReconnect();
        return false;
      }
    }
    let reconnectHandlers = [];
    function onReconnect(fn) { reconnectHandlers.push(fn); }
    function fireReconnected() {
      if (reconnectHandlersFired) return;
      reconnectHandlersFired = true;
      reconnectHandlers.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
    }
    let reconnectHandlersFired = false;

    // ---------- Authentification ----------
    async function register(email, password, name) {
      const data = await request('POST', '/api/auth/register', { email, password, name });
      setToken(data.token);
      saveSettings({ profile: { name: data.user.name || name, email: data.user.email || email } });
      return data.user;
    }
    async function login(email, password) {
      const data = await request('POST', '/api/auth/login', { email, password });
      setToken(data.token);
      saveSettings({ profile: { name: data.user.name || '', email: data.user.email || email } });
      return data.user;
    }
    async function logout() {
      try { await request('POST', '/api/auth/logout', {}); } catch (e) { /* le jeton local est effacé quand même */ }
      setToken('');
    }
    async function me() {
      if (!getToken()) return null;
      const data = await request('GET', '/api/auth/me', undefined, { quiet: true });
      return data.user;
    }
    function isLoggedIn() { return !!getToken(); }

    // ---------- Documents ----------
    async function listDocuments() {
      const data = await request('GET', '/api/documents', undefined, { quiet: true });
      return data.documents || [];
    }
    async function getDocument(id) {
      const data = await request('GET', '/api/documents/' + encodeURIComponent(id));
      return data.document;
    }
    async function createDocument(payload) {
      const data = await request('POST', '/api/documents', payload);
      return data.document;
    }
    async function updateDocument(id, payload) {
      const data = await request('PUT', '/api/documents/' + encodeURIComponent(id), payload);
      return data.document;
    }
    async function deleteDocument(id) {
      await request('DELETE', '/api/documents/' + encodeURIComponent(id));
    }
    async function shareDocument(id, email, role) {
      const data = await request('POST', '/api/documents/' + encodeURIComponent(id) + '/share', { email, role });
      return data;
    }
    async function createShareLink(id, role) {
      const data = await request('POST', '/api/documents/' + encodeURIComponent(id) + '/share-link', { role });
      return data;
    }
    async function addComment(id, text, cell) {
      const data = await request('POST', '/api/documents/' + encodeURIComponent(id) + '/comments', { text, cell });
      return data.comment;
    }
    async function listComments(id) {
      const data = await request('GET', '/api/documents/' + encodeURIComponent(id) + '/comments');
      return data.comments || [];
    }
    async function listVersions(id) {
      const data = await request('GET', '/api/documents/' + encodeURIComponent(id) + '/versions');
      return data.versions || [];
    }
    async function getActivity() {
      try { const data = await request('GET', '/api/activity', undefined, { quiet: true }); return data.activity || []; } catch (e) { return []; }
    }

    // ---------- File de synchronisation hors ligne ----------
    function queue() { return loadJSON(LS_QUEUE, []); }
    function saveQueue(q) { saveJSON(LS_QUEUE, q); }
    function enqueue(op) {
      const q = queue();
      // Ne garder que la dernière mise à jour par document
      const filtered = q.filter((o) => !(o.type === op.type && o.docId === op.docId && op.type === 'update'));
      filtered.push(Object.assign({ queuedAt: Date.now() }, op));
      saveQueue(filtered);
    }
    function queueSize() { return queue().length; }

    // Envoie la file d'attente au serveur. Renvoie { sent, conflicts, failed }.
    async function flushQueue() {
      if (!isLoggedIn()) return { sent: 0, conflicts: [], failed: 0 };
      const q = queue();
      if (!q.length) return { sent: 0, conflicts: [], failed: 0 };
      const remaining = [];
      const conflicts = [];
      let sent = 0;
      for (const op of q) {
        try {
          if (op.type === 'create') {
            const d = await createDocument(op.payload);
            if (op.localId) emitLocal('created', { localId: op.localId, remote: d });
          } else if (op.type === 'update') {
            const d = await updateDocument(op.docId, op.payload);
            emitLocal('updated', { docId: op.docId, remote: d });
          } else if (op.type === 'delete') {
            await deleteDocument(op.docId);
          }
          sent++;
        } catch (e) {
          if (e.status === 409) {
            conflicts.push({ op, server: e.data && e.data.document });
            // Résolution : la version locale la plus récente gagne, avec confirmation du serveur
            if (op.type === 'update') {
              try {
                const latest = await getDocument(op.docId);
                const d = await updateDocument(op.docId, Object.assign({}, op.payload, { baseVersion: latest.version, force: true }));
                emitLocal('updated', { docId: op.docId, remote: d });
                sent++;
                continue;
              } catch (e2) { conflicts.push({ op, error: e2.message }); }
            }
          } else if (e.status === 404) {
            // Document supprimé côté serveur : on abandonne la mise à jour
            continue;
          } else {
            remaining.push(op);
            continue;
          }
        }
      }
      saveQueue(remaining);
      return { sent, conflicts, failed: remaining.length };
    }
    const localEvents = [];
    function emitLocal(type, data) { localEvents.push({ type, data }); }
    function onLocal(fn) { localEvents.push = function (ev) { Array.prototype.push.call(localEvents, ev); try { fn(ev); } catch (e) { /* ignore */ } return localEvents.length; }; }

    // Synchronisation d'un classeur local vers le serveur
    async function syncDocument(localDoc, force) {
      if (!isLoggedIn()) throw new Error('Connectez-vous pour synchroniser');
      const meta = localDoc.meta || {};
      const payload = { name: localDoc.name, data: sanitizeDoc(localDoc) };
      try {
        if (meta.remoteId) {
          const d = await updateDocument(meta.remoteId, Object.assign({}, payload, { baseVersion: meta.version || 1, force: !!force }));
          return { status: 'updated', remote: d };
        }
        const d = await createDocument(payload);
        return { status: 'created', remote: d };
      } catch (e) {
        if (e.status === 409 && e.data && e.data.document) return { status: 'conflict', server: e.data.document };
        throw e;
      }
    }
    function sanitizeDoc(doc) {
      // N'envoie que le contenu du classeur (pas les métadonnées locales)
      return { name: doc.name, active: doc.active, sheets: doc.sheets };
    }

    // ---------- IA distante (question libre) ----------
    async function remoteAiStatus() {
      try {
        const st = settings();
        const data = await request('GET', '/api/ai/status', undefined, { quiet: true, timeoutMs: 3500 });
        return !!data.configured;
      } catch (e) { return false; }
    }
    async function askRemoteAi(question, contextText) {
      const data = await request('POST', '/api/ai/chat', { question, context: contextText }, { timeoutMs: 30000 });
      return data.reply || '';
    }

    return {
      onChange, onReconnect, onLocal, checkHealth, request,
      register, login, logout, me, isLoggedIn,
      listDocuments, getDocument, createDocument, updateDocument, deleteDocument,
      shareDocument, createShareLink, addComment, listComments, listVersions, getActivity,
      enqueue, queueSize, flushQueue, syncDocument,
      remoteAiStatus, askRemoteAi,
      isOnline: () => online, lastError: () => lastError
    };
  }

  global.ElenApi = { createClient, settings, saveSettings, defaultServerUrl, loadJSON, saveJSON };
})(typeof window !== 'undefined' ? window : globalThis);
