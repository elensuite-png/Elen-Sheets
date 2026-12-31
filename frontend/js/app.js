/* Elen Sheets — application principale (accueil, éditeur, IA, graphiques, cloud) */
(function () {
  'use strict';
  const E = window.ElenEngine;
  const X = window.ElenXlsx;
  const T = window.ElenTemplates;
  const C = window.ElenCharts;
  const AI = window.ElenAI;
  const P = window.ElenPdf;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const APP_VERSION = '1.0.0';
  const DEF_COLS = 26, DEF_ROWS = 100, COL_W = 104, ROWHEAD_W = 46, ROW_H = 26, MAX_UNDO = 80;
  const LS_INDEX = 'elen-sheets:index:v2';
  const LS_DOC_PREFIX = 'elen-sheets:doc:v2:';
  const LS_ACTIVITY = 'elen-sheets:activity:v2';
  const LS_SETTINGS = 'elen-sheets:settings';

  const uid = () => Math.random().toString(36).slice(2, 10);
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function loadJSON(key, fb) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fb; } catch (e) { return fb; } }
  function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } }

  // ============================================================
  //  Bibliothèque locale de documents
  // ============================================================
  function newSheet(name) {
    return { id: uid(), name: name || 'Feuille', rows: DEF_ROWS, cols: DEF_COLS, cells: {}, colW: {}, rowH: {}, merges: [], charts: [], rules: [], filter: null };
  }
  function normalizeSheet(s) {
    const base = newSheet(s && s.name);
    return {
      id: (s && s.id) || base.id,
      name: String((s && s.name) || 'Feuille').slice(0, 40) || 'Feuille',
      rows: Math.max(20, Math.min(2000, (s && s.rows) || DEF_ROWS)),
      cols: Math.max(5, Math.min(120, (s && s.cols) || DEF_COLS)),
      cells: s && s.cells && typeof s.cells === 'object' ? s.cells : {},
      colW: s && s.colW && typeof s.colW === 'object' ? s.colW : {},
      rowH: s && s.rowH && typeof s.rowH === 'object' ? s.rowH : {},
      merges: Array.isArray(s && s.merges) ? s.merges : [],
      charts: Array.isArray(s && s.charts) ? s.charts : [],
      rules: Array.isArray(s && s.rules) ? s.rules : [],
      filter: s && s.filter && typeof s.filter === 'object' ? s.filter : null,
      gridlines: !(s && s.gridlines === false)
    };
  }
  function normalizeDoc(d, meta) {
    const sheets = (Array.isArray(d && d.sheets) && d.sheets.length ? d.sheets : [newSheet('Feuille 1')]).map(normalizeSheet);
    const active = sheets.some((s) => s.id === (d && d.active)) ? d.active : sheets[0].id;
    const now = new Date().toISOString();
    const m = Object.assign({ id: uid(), createdAt: now, updatedAt: now, favorite: false, remoteId: null, version: 0 }, (d && d.meta) || {}, meta || {});
    return { name: String((d && d.name) || 'Classeur sans titre').slice(0, 80), active, sheets, meta: m };
  }
  function libraryIndex() { const idx = loadJSON(LS_INDEX, []); return Array.isArray(idx) ? idx : []; }
  function saveIndex(idx) { saveJSON(LS_INDEX, idx); }
  function saveDocLocal(doc) {
    doc.meta = doc.meta || {}; doc.meta.updatedAt = new Date().toISOString();
    const payload = { name: doc.name, active: doc.active, sheets: doc.sheets, meta: doc.meta };
    try { localStorage.setItem(LS_DOC_PREFIX + doc.meta.id, JSON.stringify(payload)); } catch (e) { /* stockage plein */ }
    const idx = libraryIndex().filter((e) => e.id !== doc.meta.id);
    idx.unshift({
      id: doc.meta.id, name: doc.name, updatedAt: doc.meta.updatedAt, createdAt: doc.meta.createdAt || doc.meta.updatedAt,
      favorite: !!doc.meta.favorite, remoteId: doc.meta.remoteId || null, version: doc.meta.version || 0,
      sheets: doc.sheets.length, cells: doc.sheets.reduce((n, s) => n + Object.keys(s.cells || {}).length, 0),
      hasCharts: doc.sheets.some((s) => (s.charts || []).length > 0), firstSheetName: doc.sheets[0].name, color: '#b24e29'
    });
    saveIndex(idx);
    return idx[0];
  }
  function loadDocLocal(id) {
    const d = loadJSON(LS_DOC_PREFIX + id, null);
    if (!d) return null;
    return normalizeDoc(d, { id, createdAt: d.meta && d.meta.createdAt, updatedAt: d.meta && d.meta.updatedAt, favorite: d.meta && d.meta.favorite, remoteId: d.meta && d.meta.remoteId, version: d.meta && d.meta.version });
  }
  function deleteDocLocal(id) {
    try { localStorage.removeItem(LS_DOC_PREFIX + id); } catch (e) { /* ignore */ }
    saveIndex(libraryIndex().filter((e) => e.id !== id));
  }
  function getActivityLocal() { const a = loadJSON(LS_ACTIVITY, []); return Array.isArray(a) ? a : []; }
  function addActivity(action, target) {
    const list = getActivityLocal();
    list.unshift({ action, target: target || '', at: new Date().toISOString() });
    saveJSON(LS_ACTIVITY, list.slice(0, 60));
  }
  function relTime(iso) {
    if (!iso) return '';
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (!isFinite(diff)) return '';
    if (diff < 60) return 'à l’instant';
    if (diff < 3600) return 'il y a ' + Math.floor(diff / 60) + ' min';
    if (diff < 86400) return 'il y a ' + Math.floor(diff / 3600) + ' h';
    if (diff < 86400 * 7) return 'il y a ' + Math.floor(diff / 86400) + ' j';
    try { return new Date(iso).toLocaleDateString('fr-FR'); } catch (e) { return ''; }
  }
  function safeFileName(name) {
    return String(name || 'Classeur').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) || 'Classeur';
  }

  // ============================================================
  //  État global
  // ============================================================
  let doc = null;
  let sel = { r: 1, c: 1, ar: 1, ac: 1 };
  let cellEls = new Map();
  let shownRefs = new Set();
  let evaluator = null;
  let editing = null;
  let selectedTds = [];
  let undoStack = [];
  let redoStack = [];
  let dragging = false;
  let resize = null;
  let saveTimer = null;
  let toastTimer = null;
  let fbBefore = null;
  let fbRaw = '';
  let activeChartId = null;
  let zoom = 100;
  let currentFilePath = null;
  let saveState = 'local'; // local | saving | cloud | offline

  const state = {
    view: 'home', nav: 'home', search: '', tplCategory: 'Tous', aiOpen: false,
    cloud: { online: false, rc: false, user: null, cloudDocs: [], status: 'local' },
    busy: false
  };
  const api = window.ElenApi.createClient();
  function settings() { return window.ElenApi.settings(); }

  // ============================================================
  //  Thème
  // ============================================================
  function currentTheme() { return settings().theme === 'dark' ? 'dark' : 'light'; }
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#141817' : '#faf6f0');
    if (state.view === 'editor' && doc) renderCharts();
  }
  function toggleTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    window.ElenApi.saveSettings({ theme: next });
    applyTheme(next);
    toast(next === 'dark' ? 'Thème sombre activé' : 'Thème clair activé');
  }

  // ============================================================
  //  Toast et modale
  // ============================================================
  function toast(msg, ms) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2600);
  }
  let modalOnClose = null;
  function openModal(opts) {
    $('#modalTitle').textContent = opts.title || '';
    $('#modalBody').innerHTML = opts.body || '';
    const foot = $('#modalFoot');
    foot.innerHTML = '';
    (opts.actions || []).forEach((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (a.primary ? 'btn-primary' : 'btn-ghost');
      if (a.danger) b.style.color = '#b3261e';
      b.textContent = a.label;
      b.addEventListener('click', () => a.onClick && a.onClick({ close: closeModal }));
      foot.appendChild(b);
    });
    modalOnClose = opts.onClose || null;
    $('#modalBackdrop').hidden = false;
    const first = $('#modalBody input, #modalBody select, #modalBody textarea');
    if (first) setTimeout(() => first.focus(), 30);
  }
  function closeModal() {
    $('#modalBackdrop').hidden = true;
    $('#modalBody').innerHTML = '';
    if (modalOnClose) { const fn = modalOnClose; modalOnClose = null; fn(); }
  }
  $('#modalClose').addEventListener('click', closeModal);
  $('#modalBackdrop').addEventListener('mousedown', (e) => { if (e.target === $('#modalBackdrop')) closeModal(); });

  // ============================================================
  //  Vue Accueil — rendu du tableau de bord
  // ============================================================
  const homeView = $('#homeView');
  const editorView = $('#editorView');

  function showHome(nav) {
    if (editing) commitEdit(false);
    if (doc) saveNow();
    state.view = 'home';
    if (nav) state.nav = nav;
    if (state.nav === 'ai') { state.nav = 'home'; state.aiOpen = true; openDoc(lastOpenedDoc() || newBlankDoc(), { openAi: true }); return; }
    if (state.nav === 'settings') { state.nav = 'home'; renderHome(); openSettingsModal(); return; }
    homeView.hidden = false;
    editorView.hidden = true;
    $$('.nav-item').forEach((b) => b.classList.toggle('is-active', b.dataset.nav === state.nav));
    renderHome();
    updateCloudUi();
  }
  function lastOpenedDoc() {
    const idx = libraryIndex();
    return idx.length ? loadDocLocal(idx[0].id) : null;
  }
  function newBlankDoc() {
    const d = normalizeDoc({ name: 'Classeur sans titre', sheets: [newSheet('Feuille 1')] });
    return d;
  }
  function relativeLabel(iso) {
    const t = relTime(iso);
    return t ? 'Modifié ' + t : '';
  }

  function thumbHTML(type, color) {
    const c = color || '#b24e29';
    switch (type) {
      case 'bars': return '<div class="thumb-bars">' + [42, 68, 35, 82, 55, 74].map((h, i) => '<span style="height:' + h + '%;background:' + (i % 2 ? c : 'var(--terra)') + '"></span>').join('') + '</div>';
      case 'line': return '<div class="thumb-bars" style="align-items:center;gap:3px">' + [30, 48, 40, 62, 58, 80, 92].map((h) => '<span style="height:3px;flex:1;border-radius:2px;transform:translateY(' + (40 - h / 2) + 'px);background:' + c + '"></span>').join('') + '</div>';
      case 'donut': return '<div style="display:flex;height:100%;align-items:center;gap:12px"><div style="width:70px;height:70px;border-radius:50%;background:conic-gradient(' + c + ' 0 42%, var(--peach) 42% 70%, var(--teal) 70% 88%, var(--sand) 88% 100%);position:relative"><div style="position:absolute;inset:20px;border-radius:50%;background:var(--surface)"></div></div><div class="thumb-lines" style="flex:1"><i style="width:80%;background:' + c + '"></i><i style="width:60%"></i><i style="width:70%"></i></div></div>';
      case 'funnel': return '<div style="display:flex;flex-direction:column;gap:5px;justify-content:center;height:100%">' + [100, 78, 56, 34].map((w, i) => '<i style="display:block;height:12px;border-radius:4px;width:' + w + '%;background:' + c + ';opacity:' + (1 - i * 0.18) + '"></i>').join('') + '</div>';
      case 'dashboard': return '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px;height:100%;align-content:center"><i style="grid-column:1/-1;height:16px;border-radius:4px;background:var(--peach-tint)"></i>' + Array.from({ length: 6 }, (_, i) => '<i style="display:block;height:18px;border-radius:4px;background:' + (i % 3 === 0 ? c : 'var(--sand)') + ';opacity:' + (i % 3 === 0 ? 0.85 : 1) + '"></i>').join('') + '</div>';
      case 'doc': return '<div class="thumb-text"><i style="width:45%;background:' + c + '"></i><i style="width:90%"></i><i style="width:70%"></i><i style="width:82%"></i><i style="width:55%"></i></div>';
      case 'timeline': return '<div style="display:flex;flex-direction:column;gap:7px;justify-content:center;height:100%">' + [85, 60, 72, 48, 35].map((w, i) => '<div style="display:flex;align-items:center;gap:6px"><i style="width:8px;height:8px;border-radius:50%;background:' + c + ';display:block"></i><i style="display:block;height:7px;border-radius:4px;width:' + w + '%;background:var(--line-strong)"></i></div>').join('') + '</div>';
      case 'table': default: return '<div class="thumb-table">' + Array.from({ length: 12 }, () => '<i></i>').join('') + '</div>';
    }
  }
  function docThumbType(d) {
    const s = d.sheets && d.sheets[0];
    if (!s) return 'table';
    if ((s.charts || []).length) return s.charts.some((c) => c.type === 'pie') ? 'donut' : 'bars';
    return d.sheets.reduce((n, sh) => n + Object.keys(sh.cells || {}).length, 0) > 0 ? 'table' : 'text';
  }
  function docCardHTML(entry, opts) {
    opts = opts || {};
    const thumb = entry.thumb || (entry.hasCharts ? 'bars' : (entry.cells > 8 ? 'table' : 'text'));
    const cloud = !!entry.remoteId;
    return '<article class="doc-card" data-doc-card="' + esc(entry.id) + '">' +
      '<button type="button" class="star' + (entry.favorite ? ' on' : '') + '" data-star="' + esc(entry.id) + '" title="Favori" aria-label="Basculer favori">' + (entry.favorite ? '★' : '☆') + '</button>' +
      '<div class="thumb" data-open-doc="' + esc(entry.id) + '"' + (entry.cloudDoc ? ' data-cloud-open="' + esc(entry.id) + '"' : '') + ' title="Ouvrir">' + thumbHTML(thumb, entry.color) + '</div>' +
      '<div class="info"><b data-open-doc="' + esc(entry.id) + '"' + (entry.cloudDoc ? ' data-cloud-open="' + esc(entry.id) + '"' : '') + ' style="cursor:pointer">' + esc(entry.name || 'Classeur sans titre') + '</b>' +
      '<small>' + esc(entry.cloudDoc ? ('Cloud · modifié ' + relTime(entry.updatedAt)) : (relativeLabel(entry.updatedAt) || 'Jamais modifié')) + '</small>' +
      '<div class="doc-meta"><span class="chip">' + (entry.sheets || 1) + ' feuille' + ((entry.sheets || 1) > 1 ? 's' : '') + '</span>' +
      (cloud || entry.cloudDoc ? '<span class="chip teal">' + esc(entry.cloudRole && entry.cloudRole !== 'owner' ? (entry.cloudRole === 'write' ? 'Partagé · écriture' : 'Partagé · lecture') : 'Synchronisé') + '</span>' : '<span class="chip">Local</span>') +
      (entry.favorite ? '<span class="chip terra">Favori</span>' : '') + '</div>' +
      '<div class="doc-actions"><button type="button" class="btn btn-primary" data-open-doc="' + esc(entry.id) + '"' + (entry.cloudDoc ? ' data-cloud-open="' + esc(entry.id) + '"' : '') + '>Ouvrir</button>' +
      (entry.cloudDoc ? '' : '<button type="button" class="btn btn-ghost card-del" data-del-doc="' + esc(entry.id) + '" title="Supprimer">Supprimer</button>') +
      '</div></div></article>';
  }

  function renderHome() {
    const content = $('#homeContent');
    const idx = libraryIndex();
    const q = state.search.trim().toLowerCase();
    const localEntries = idx.map((e) => Object.assign({}, e, { thumb: e.hasCharts ? 'bars' : (e.cells > 8 ? 'table' : 'text'), cloudDoc: false }));
    const remoteEntries = (state.cloud.cloudDocs || []).map((d) => ({
      id: d.id, name: d.name, updatedAt: d.updatedAt, favorite: !!d.favorite, sheets: d.sheets || 1,
      thumb: 'table', cloudDoc: true, cloudRole: d.role, remoteId: d.id, ownerName: d.ownerName
    }));
    const matchQ = (e) => !q || String(e.name || '').toLowerCase().includes(q) || String(e.category || '').toLowerCase().includes(q) || String(e.description || '').toLowerCase().includes(q);
    const filteredLocal = localEntries.filter(matchQ);
    const filteredRemote = remoteEntries.filter(matchQ);
    const favorites = [...filteredLocal, ...filteredRemote].filter((e) => e.favorite);
    const shared = filteredRemote.filter((e) => e.cloudRole && e.cloudRole !== 'owner');
    const nav = state.nav;
    let html = '';

    // Barre cloud
    html += cloudBarHTML();

    if (nav === 'home') {
      const userName = (settings().profile && settings().profile.name) || 'vous';
      html += '<section class="hero">' +
        '<div class="hero-card dark"><div class="hero-slogan">Think smarter. Work better.</div>' +
        '<h1>Bonjour ' + esc(userName) + ', que voulez-vous construire ?</h1>' +
        '<p>Elen Sheets réunit un tableur professionnel, des graphiques, des tableaux de bord et Elen AI. Tout fonctionne hors ligne sur cet appareil.</p>' +
        '<div class="hero-actions"><button type="button" class="btn btn-primary" data-new-doc="blank">Nouveau classeur</button>' +
        '<button type="button" class="btn" data-nav="templates" style="background:rgba(255,255,255,.12);color:#fff">Voir les modèles</button>' +
        '<button type="button" class="btn" data-new-ai style="background:rgba(255,255,255,.12);color:#fff">✦ Générer avec l’IA</button></div></div>' +
        '<div class="hero-card"><div class="stats-row">' +
        '<div class="stat-card"><b>' + idx.length + '</b><span>documents locaux</span></div>' +
        '<div class="stat-card"><b>' + favorites.length + '</b><span>favoris</span></div>' +
        '<div class="stat-card"><b>' + (T.TEMPLATES.length) + '</b><span>modèles prêts</span></div>' +
        '<div class="stat-card"><b>' + (state.cloud.online ? (state.cloud.cloudDocs.length || 0) : '—') + '</b><span>documents cloud</span></div>' +
        '</div></div></section>';

      if (libraryIndex().length === 0 && !filteredRemote.length && !q) {
        html += '<div class="empty-state"><b>Votre espace est prêt</b>Créez un classeur vide, partez d’un modèle professionnel ou décrivez votre besoin à Elen AI.</div>';
      }
      html += sectionDocs('Documents récents', filteredLocal.length + filteredRemote.length, [...filteredLocal, ...filteredRemote].slice(0, 8), 'recent', 'Aucun document pour le moment.');
      html += sectionDocs('Favoris', favorites.length, favorites.slice(0, 4), 'favorites', 'Marquez un document avec ★ pour le retrouver ici.');
      if (state.cloud.online) html += sectionDocs('Documents partagés', shared.length, shared.slice(0, 4), 'shared', 'Les classeurs partagés avec vous apparaissent ici.');
      html += '<div class="section-head"><h2>Modèles</h2><span class="count">' + T.TEMPLATES.length + '</span><span class="spacer"></span><button type="button" class="link-btn" data-nav="templates">Toute la galerie →</button></div>';
      html += templateGrid(T.TEMPLATES.slice(0, 4)).join('');
      html += activityHTML(6);
    } else if (nav === 'recent') {
      html += '<div class="section-head"><h2>Documents récents</h2><span class="count">' + (filteredLocal.length + filteredRemote.length) + '</span></div>';
      html += (filteredLocal.length + filteredRemote.length) ? '<div class="card-grid">' + [...filteredLocal, ...filteredRemote].map((e) => docCardHTML(e)).join('') + '</div>'
        : '<div class="empty-state"><b>Aucun document récent</b>Créez un classeur pour commencer.</div>';
    } else if (nav === 'favorites') {
      html += '<div class="section-head"><h2>Favoris</h2><span class="count">' + favorites.length + '</span></div>';
      html += favorites.length ? '<div class="card-grid">' + favorites.map((e) => docCardHTML(e)).join('') + '</div>'
        : '<div class="empty-state"><b>Aucun favori</b>Cliquez sur l’étoile d’un document pour l’ajouter à vos favoris.</div>';
    } else if (nav === 'shared') {
      html += '<div class="section-head"><h2>Partagés avec moi</h2><span class="count">' + shared.length + '</span></div>';
      html += shared.length ? '<div class="card-grid">' + shared.map((e) => docCardHTML(e)).join('') + '</div>'
        : '<div class="empty-state"><b>Aucun document partagé</b>' + (state.cloud.online ? 'Les documents que d’autres utilisateurs partagent avec votre compte apparaissent ici.' : 'Connectez-vous et activez un serveur Elen pour recevoir des documents partagés.') + '</div>';
    } else if (nav === 'templates') {
      const cats = T.CATEGORIES;
      const tpls = T.TEMPLATES.filter((t) => (state.tplCategory === 'Tous' || t.category === state.tplCategory) && matchQ(t));
      html += '<div class="section-head"><h2>Galerie de modèles</h2><span class="count">' + tpls.length + '</span></div>';
      html += '<div class="ai-gen-box"><input id="aiTemplateInput" type="text" placeholder="Décrivez le tableau souhaité : « Crée un tableau de gestion des dépenses mensuelles avec catégories, graphiques, totaux et indicateurs de budget »" aria-label="Décrire un modèle">' +
        '<button type="button" class="btn btn-ai" data-gen-ai>✦ Générer le modèle</button></div>';
      html += '<div class="tpl-cats">' + cats.map((c) => '<button type="button" class="cat-chip' + (state.tplCategory === c ? ' is-active' : '') + '" data-tpl-cat="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>';
      html += tpls.length ? '<div class="card-grid">' + templateGrid(tpls).join('') + '</div>' : '<div class="empty-state"><b>Aucun modèle trouvé</b>Essayez une autre catégorie ou une autre recherche.</div>';
    } else if (nav === 'activity') {
      html += '<div class="section-head"><h2>Activité récente</h2></div>';
      html += activityHTML(30);
    }
    content.innerHTML = html;
    profileUi();
  }
  function sectionDocs(title, count, entries, nav, emptyText) {
    let h = '<div class="section-head"><h2>' + esc(title) + '</h2><span class="count">' + count + '</span><span class="spacer"></span><button type="button" class="link-btn" data-nav="' + nav + '">Tout voir →</button></div>';
    if (entries.length) h += '<div class="card-grid">' + entries.map((e) => docCardHTML(e)).join('') + '</div>';
    else h += '<div class="empty-state">' + esc(emptyText || 'Aucun élément.') + '</div>';
    return h;
  }
  function templateGrid(list) {
    const cards = list.map((t) => '<article class="tpl-card">' +
      '<div class="thumb" data-use-tpl="' + esc(t.id) + '" title="Utiliser ce modèle">' + thumbHTML(t.thumb && t.thumb.type, t.thumb && t.thumb.color) + '</div>' +
      '<div class="info"><b>' + esc(t.name) + '</b><small>' + esc(t.category) + '</small><p>' + esc(t.description) + '</p>' +
      '<div class="doc-meta"><span class="chip terra">' + esc(t.category) + '</span></div>' +
      '<div class="doc-actions"><button type="button" class="btn btn-primary" data-use-tpl="' + esc(t.id) + '">Utiliser ce modèle</button></div></div></article>');
    return cards;
  }
  function activityHTML(limit) {
    const local = getActivityLocal();
    const remote = (state.cloud.remoteActivity || []).map((a) => ({ action: a.action, target: a.target, at: a.at }));
    const all = [...local, ...remote].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
    let h = '<div class="section-head"><h2>Activité récente</h2><span class="count">' + all.length + '</span></div>';
    if (!all.length) return h + '<div class="empty-state">Aucune activité enregistrée pour le moment.</div>';
    return h + '<div class="activity-list">' + all.map((a) => '<div class="activity-item"><span class="dot"></span><span><b>' + esc(a.action) + '</b> ' + esc(a.target || '') + '</span><time>' + esc(relTime(a.at)) + '</time></div>').join('') + '</div>';
  }
  function cloudBarHTML() {
    if (!state.cloud.online) {
      return '<div class="cloud-bar"><b>Mode local</b><span>Vos documents restent sur cet appareil. Le serveur Elen est indisponible : toutes les fonctions locales continuent de marcher.</span><span class="spacer"></span><button type="button" class="btn btn-ghost" data-cloud-edit>Configurer le serveur</button></div>';
    }
    if (!state.cloud.user) {
      return '<div class="cloud-bar"><b>Serveur connecté</b><span>Connectez-vous pour synchroniser vos classeurs, partager des documents et activer l’IA distante.</span><span class="spacer"></span><button type="button" class="btn btn-primary" data-cloud-edit>Se connecter</button></div>';
    }
    return '<div class="cloud-bar"><b>Connecté : ' + esc(state.cloud.user.name) + '</b><span>' + esc(state.cloud.user.email) + ' · ' + (state.cloud.cloudDocs.length) + ' document(s) cloud</span><span class="spacer"></span><button type="button" class="btn btn-ghost" data-cloud-sync>Tout synchroniser</button><button type="button" class="btn btn-ghost" data-cloud-edit>Compte et partage</button></div>';
  }
  function profileUi() {
    const p = settings().profile || {};
    const name = state.cloud.user ? state.cloud.user.name : (p.name || 'Invité');
    const email = state.cloud.user ? state.cloud.user.email : (p.email || 'Stockage local');
    const av = $('#profileAvatar'); if (av) av.textContent = (name || 'E').slice(0, 1).toUpperCase();
    const pn = $('#profileName'); if (pn) pn.textContent = name || 'Invité';
    const pe = $('#profileEmail'); if (pe) pe.textContent = email;
    const acc = $('#btnAccount'); if (acc) acc.textContent = state.cloud.user ? 'Mon compte' : 'Se connecter';
  }
  function updateCloudUi() {
    const online = state.cloud.online;
    const chip = $('#btnServerHome');
    if (chip) {
      chip.classList.toggle('online', online);
      chip.classList.toggle('offline', !online);
      chip.title = online ? 'Serveur Elen connecté' : 'Serveur Elen indisponible : mode local';
    }
    const label = $('#connLabelHome');
    if (label) label.textContent = online ? (state.cloud.user ? 'Connecté · ' + state.cloud.user.name : 'Serveur en ligne') : 'Mode local';
    const badge = $('#savedBadge');
    if (badge) {
      badge.classList.remove('saving');
      if (saveTimer || state.busy) { badge.classList.add('saving'); badge.textContent = 'Enregistrement…'; }
      else if (saveState === 'cloud') badge.textContent = 'Synchronisé';
      else badge.textContent = 'Hors ligne';
    }
    profileUi();
  }

  // ============================================================
  //  Cloud : santé, connexion, synchronisation
  // ============================================================
  async function refreshCloud() {
    const ok = await api.checkHealth(true);
    state.cloud.online = ok;
    if (ok) {
      if (api.isLoggedIn()) {
        try { state.cloud.user = await api.me(); } catch (e) { state.cloud.user = null; }
        if (state.cloud.user) {
          try { state.cloud.cloudDocs = await api.listDocuments(); } catch (e) { state.cloud.cloudDocs = []; }
          try { state.cloud.remoteActivity = await api.getActivity(); } catch (e) { state.cloud.remoteActivity = []; }
        }
      }
    } else {
      state.cloud.cloudDocs = [];
    }
    updateCloudUi();
    if (state.view === 'home') renderHome();
  }
  api.onChange((s) => {
    state.cloud.online = !!s.online;
    updateCloudUi();
    if (state.view === 'home') renderHome();
  });
  api.onReconnect(async () => {
    // Reconnexion : la file d'attente de synchronisation est vidée automatiquement.
    if (api.isLoggedIn()) {
      try {
        const r = await api.flushQueue();
        if (r.sent) toast(r.sent + ' modification(s) synchronisée(s)');
        await refreshCloud();
      } catch (e) { /* reste hors ligne */ }
    }
  });

  // ============================================================
  //  Modale : compte, serveur, synchronisation, partage
  // ============================================================
  function openCloudModal(tab) {
    const st = settings();
    let body = '';
    if (!state.cloud.user) {
      body += '<div class="field"><label for="cloudServer">Adresse du serveur Elen</label><input id="cloudServer" type="url" placeholder="http://localhost:8787 ou https://mon-serveur.exemple" value="' + esc(st.serverUrl || '') + '"><span class="hint">Laissez vide pour utiliser le même serveur que cette page. En application de bureau, indiquez l’URL complète (HTTPS recommandé).</span></div>';
      body += '<div class="cloud-bar" style="margin-bottom:12px"><span id="cloudStatus">' + (state.cloud.online ? 'Serveur joignable.' : 'Serveur non joignable pour le moment (mode local actif).') + '</span><span class="spacer"></span><button type="button" class="btn btn-ghost" id="cloudTest">Vérifier le serveur</button></div>';
      body += '<div class="row-2"><div class="field"><label for="authName">Nom</label><input id="authName" type="text" placeholder="Votre nom" autocomplete="name"></div>' +
        '<div class="field"><label for="authEmail">E-mail</label><input id="authEmail" type="email" placeholder="vous@exemple.com" autocomplete="email"></div></div>' +
        '<div class="field"><label for="authPass">Mot de passe</label><input id="authPass" type="password" placeholder="8 caractères minimum" autocomplete="current-password"></div>' +
        '<div id="authError" class="modal-error"></div>';
      openModal({
        title: 'Compte Elen et synchronisation', body,
        actions: [
          { label: 'Fermer', onClick: ({ close }) => close() },
          { label: 'Créer un compte', onClick: () => authAction('register') },
          { label: 'Se connecter', primary: true, onClick: () => authAction('login') }
        ]
      });
      const serverInput = $('#cloudServer');
      if (serverInput) serverInput.addEventListener('change', async () => {
        window.ElenApi.saveSettings({ serverUrl: serverInput.value.trim() });
        try { await refreshCloud(); } catch (e) { /* ignore */ }
        const s = $('#cloudStatus'); if (s) s.textContent = state.cloud.online ? 'Serveur joignable.' : 'Serveur non joignable (mode local actif).';
      });
      const testBtn = $('#cloudTest');
      if (testBtn) testBtn.addEventListener('click', async () => {
        const s = $('#cloudStatus'); s.textContent = 'Vérification…';
        if (serverInput) window.ElenApi.saveSettings({ serverUrl: serverInput.value.trim() });
        const ok = await api.checkHealth(true);
        state.cloud.online = ok;
        s.textContent = ok ? 'Serveur joignable.' : 'Serveur non joignable (mode local actif).';
      });
    } else {
      const u = state.cloud.user;
      body += '<div class="field"><label>Compte</label><div><b>' + esc(u.name) + '</b> · ' + esc(u.email) + '</div></div>';
      body += '<div class="field"><label for="cloudServer">Adresse du serveur Elen</label><input id="cloudServer" type="url" value="' + esc(st.serverUrl || '') + '"></div>';
      body += '<div class="cloud-bar" style="margin-bottom:12px"><span>' + (state.cloud.cloudDocs.length) + ' document(s) sur le serveur.</span><span class="spacer"></span><button type="button" class="btn btn-ghost" id="cloudRefresh">Actualiser</button></div>';
      body += '<div class="field"><label>Synchroniser le classeur ouvert</label><div><button type="button" class="btn btn-ghost" id="cloudPush">Envoyer vers le cloud</button> <button type="button" class="btn btn-ghost" id="cloudPull">Récupérer la version cloud</button></div><span class="hint">En cas de conflit, vous choisissez la version à garder. Les modifications hors ligne sont envoyées automatiquement à la reconnexion.</span></div>';
      body += '<div class="field"><label for="shareEmail">Partager le classeur (s’il est synchronisé)</label><div class="row-2"><input id="shareEmail" type="email" placeholder="e-mail du destinataire"><select id="shareRole"><option value="read">Lecture</option><option value="write">Écriture</option></select></div><span class="hint" id="shareHint">Le destinataire doit avoir un compte sur ce serveur.</span></div>';
      body += '<div class="field"><label>Lien de partage sécurisé</label><div class="row-2"><select id="linkRole"><option value="read">Lecture</option><option value="write">Écriture</option></select><button type="button" class="btn btn-ghost" id="linkCreate">Créer un lien</button></div><span class="hint" id="linkResult"></span></div>';
      body += '<div class="modal-error" id="cloudMsg"></div>';
      openModal({
        title: 'Compte Elen et synchronisation', body,
        actions: [
          { label: 'Se déconnecter', danger: true, onClick: async ({ close }) => { await api.logout(); state.cloud.user = null; state.cloud.cloudDocs = []; close(); refreshCloud(); toast('Déconnecté'); } },
          { label: 'Fermer', primary: true, onClick: ({ close }) => close() }
        ]
      });
      const msg = (t, ok) => { const el = $('#cloudMsg'); if (el) { el.textContent = t; el.style.color = ok ? '' : '#b3261e'; } };
      const serverInput = $('#cloudServer');
      if (serverInput) serverInput.addEventListener('change', () => window.ElenApi.saveSettings({ serverUrl: serverInput.value.trim() }));
      $('#cloudRefresh').addEventListener('click', async () => { await refreshCloud(); openCloudModal(); });
      $('#cloudPush').addEventListener('click', async () => { try { const r = await syncCurrentDoc(true); if (r === 'conflict') { msg('Conflit : version cloud plus récente.', false); return; } msg('Classeur synchronisé.', true); try { state.cloud.cloudDocs = await api.listDocuments(); const bar = document.querySelector('.cloud-bar span'); if (bar) bar.textContent = state.cloud.cloudDocs.length + ' document(s) sur le serveur.'; } catch (err) { /* le compteur se mettra à jour à la prochaine actualisation */ } } catch (e) { msg(e.message || 'Échec de synchronisation'); } });
      $('#cloudPull').addEventListener('click', async () => {
        if (!doc.meta.remoteId) return msg('Ce classeur n’est pas encore synchronisé.');
        try {
          const d = await api.getDocument(doc.meta.remoteId);
          doc = normalizeDoc(d.data, { id: doc.meta.id, remoteId: d.id, version: d.version, favorite: doc.meta.favorite, createdAt: doc.meta.createdAt });
          docNameEl.value = doc.name; undoStack = []; redoStack = [];
          saveDocLocal(doc); rebuildAll(); saveNow(); msg('Version cloud chargée (v' + d.version + ').', true);
        } catch (e) { msg(e.message); }
      });
      $('#linkCreate').addEventListener('click', async () => {
        if (!doc.meta.remoteId) return msg('Synchronisez d’abord le classeur.');
        try {
          const r = await api.createShareLink(doc.meta.remoteId, $('#linkRole').value);
          const base = (settings().serverUrl || location.origin).replace(/\/+$/, '');
          const url = base + r.path;
          $('#linkResult').innerHTML = 'Lien créé : <code>' + esc(url) + '</code>';
        } catch (e) { msg(e.message); }
      });
    }
  }
  async function authAction(kind) {
    const errEl = $('#authError');
    const email = $('#authEmail').value.trim();
    const pass = $('#authPass').value;
    const name = $('#authName').value.trim();
    const server = ($('#cloudServer') && $('#cloudServer').value.trim()) || '';
    window.ElenApi.saveSettings({ serverUrl: server });
    if (errEl) errEl.textContent = '';
    try {
      if (!email || !pass) throw new Error('Renseignez l’e-mail et le mot de passe.');
      if (kind === 'register') await api.register(email, pass, name);
      else await api.login(email, pass);
      closeModal();
      toast(kind === 'register' ? 'Compte créé et connecté' : 'Connexion réussie');
      await refreshCloud();
      if (state.view === 'home') openCloudModal();
    } catch (e) {
      if (errEl) errEl.textContent = e.message || 'Échec de la connexion au serveur.';
    }
  }
  async function syncCurrentDoc(force) {
    if (!api.isLoggedIn()) throw new Error('Connectez-vous pour synchroniser.');
    if (!state.cloud.online) {
      api.enqueue({ type: doc.meta.remoteId ? 'update' : 'create', docId: doc.meta.remoteId, payload: { name: doc.name, data: { name: doc.name, active: doc.active, sheets: doc.sheets }, baseVersion: doc.meta.version || 1 } });
      return 'queued';
    }
    try {
      const r = await api.syncDocument(doc, force);
      if (r.status === 'conflict') {
        const keepLocal = window.confirm('Ce classeur a été modifié sur le serveur (version ' + r.server.version + ').\n\nOK = garder ma version locale et l’envoyer.\nAnnuler = abandonner pour l’instant.');
        if (keepLocal) return await syncCurrentDoc(true);
        return 'conflict';
      }
      doc.meta.remoteId = r.remote.id;
      doc.meta.version = r.remote.version;
      if (!doc.meta.favorite) doc.meta.favorite = false;
      saveDocLocal(doc);
      saveState = 'cloud';
      updateCloudUi();
      refreshCloud();
      return r.status;
    } catch (e) {
      if (!e.status) {
        api.enqueue({ type: doc.meta.remoteId ? 'update' : 'create', docId: doc.meta.remoteId, payload: { name: doc.name, data: { name: doc.name, active: doc.active, sheets: doc.sheets }, baseVersion: doc.meta.version || 1 } });
        return 'queued';
      }
      throw e;
    }
  }
  let cloudTimer = null;
  function syncSoon() {
    if (!doc || !doc.meta || !doc.meta.remoteId || !api.isLoggedIn() || !settings().autoSync) return;
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => { syncCurrentDoc(false).catch(() => { /* hors ligne, la file prendra le relais */ }); }, 2500);
  }

  // ============================================================
  //  Éditeur — éléments DOM
  // ============================================================
  const docNameEl = $('#docName');
  const formulaInput = $('#formulaInput');
  const nameBox = $('#nameBox');
  const grid = $('#grid');
  const gridScroll = $('#gridScroll');
  const editorLayer = $('#editorLayer');
  const chartLayer = $('#chartLayer');
  const savedBadge = $('#savedBadge');
  const sheetArea = $('#sheetArea');
  const formulaSuggest = $('#formulaSuggest');

  const activeSheet = () => doc.sheets.find((s) => s.id === doc.active) || doc.sheets[0];
  const rangeRC = () => ({ r1: Math.min(sel.r, sel.ar), r2: Math.max(sel.r, sel.ar), c1: Math.min(sel.c, sel.ac), c2: Math.max(sel.c, sel.ac) });
  const snapshot = () => JSON.stringify({ name: doc.name, active: doc.active, sheets: doc.sheets.map((s) => ({ id: s.id, name: s.name, rows: s.rows, cols: s.cols, cells: s.cells, colW: s.colW, rowH: s.rowH, merges: s.merges, charts: s.charts, rules: s.rules, filter: s.filter, gridlines: s.gridlines })) });

  // ============================================================
  //  Sauvegarde locale et cloud
  // ============================================================
  function saveSoon() {
    const badge = $('#savedBadge');
    if (badge) { badge.classList.add('saving'); badge.textContent = 'Enregistrement…'; }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 450);
  }
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    if (doc && doc.meta) {
      saveDocLocal(doc);
      saveState = doc.meta.remoteId ? 'cloud' : 'local';
      syncSoon();
    }
    const badge = $('#savedBadge');
    if (badge) { badge.classList.remove('saving'); badge.textContent = saveState === 'cloud' && state.cloud.online ? 'Synchronisé' : 'Hors ligne'; }
  }

  // ============================================================
  //  Grille
  // ============================================================
  function buildGrid() {
    const sheet = activeSheet();
    evaluator = E.createEvaluator(sheet);
    cellEls = new Map();
    shownRefs = new Set();
    selectedTds = [];
    let html = '<colgroup><col style="width:' + ROWHEAD_W + 'px">';
    for (let c = 1; c <= sheet.cols; c++) html += '<col style="width:' + (sheet.colW[c] || COL_W) + 'px">';
    html += '</colgroup><thead><tr><th class="corner"></th>';
    for (let c = 1; c <= sheet.cols; c++) {
      html += '<th class="colhead" data-c="' + c + '">' + E.indexToCol(c) + '<span class="col-resize" data-c="' + c + '"></span></th>';
    }
    html += '</tr></thead><tbody>';
    for (let r = 1; r <= sheet.rows; r++) {
      html += '<tr data-r="' + r + '" style="height:' + (sheet.rowH[r] || ROW_H) + 'px"><th class="rowhead" data-r="' + r + '">' + r + '</th>';
      for (let c = 1; c <= sheet.cols; c++) {
        html += '<td class="cell" data-r="' + r + '" data-c="' + c + '" data-ref="' + E.rcToRef(c, r) + '"></td>';
      }
      html += '</tr>';
    }
    html += '</tbody>';
    grid.innerHTML = html;
    grid.classList.toggle('no-gridlines', sheet.gridlines === false);
    applyZoomClass();
    updateTableWidth();
    grid.querySelectorAll('td.cell').forEach((td) => cellEls.set(td.dataset.ref, td));
    applyMerges();
    applyFilterRows();
    renderCells();
    renderSelection(false);
  }
  function applyZoomClass() {
    grid.classList.remove('zoom-80', 'zoom-90', 'zoom-110', 'zoom-125');
    if (zoom !== 100) grid.classList.add('zoom-' + zoom);
    const zl = $('#zoomLabel'); if (zl) zl.textContent = zoom + ' %';
    const zl2 = $('#zoomLabel2'); if (zl2) zl2.textContent = zoom + ' %';
  }
  function updateTableWidth() {
    const sheet = activeSheet();
    let w = ROWHEAD_W;
    for (let c = 1; c <= sheet.cols; c++) w += sheet.colW[c] || COL_W;
    grid.style.width = w + 'px';
  }
  function rebuildGrid() {
    if (editing) commitEdit(false);
    buildGrid();
  }
  function rebuildAll() {
    buildGrid();
    renderTabs();
    refresh();
  }
  function resetCellTd(td) {
    if (td.textContent !== '') td.textContent = '';
    if (td.getAttribute('style')) td.removeAttribute('style');
    if (td.className !== 'cell') td.className = 'cell';
    td.removeAttribute('rowspan'); td.removeAttribute('colspan');
    td.removeAttribute('data-v');
  }
  function cellStyleFor(sheet, ref, cell, val) {
    // Style de base + mise en forme conditionnelle
    const s = Object.assign({}, (cell && cell.s) || {});
    const rules = sheet.rules || [];
    for (const rule of rules) {
      if (!ruleMatches(rule, ref, val)) continue;
      if (rule.bg) s.bg = rule.bg;
      if (rule.color) s.color = rule.color;
      s.b = true;
    }
    return s;
  }
  let ruleScratch = null;
  function ruleMatches(rule, ref, val) {
    const rc = E.refToRC(ref);
    if (!rc) return false;
    const m = /^([A-Z]{1,3}\d+)(?::([A-Z]{1,3}\d+))?$/i.exec(String(rule.range || '').trim());
    if (!m) return false;
    const a = E.refToRC(m[1]); const b = m[2] ? E.refToRC(m[2]) : a;
    if (!a || !b) return false;
    rc.__dummy = 0;
    ruleScratch = rc;
    const r1 = Math.min(a.r, b.r), r2 = Math.max(a.r, b.r), c1 = Math.min(a.c, b.c), c2 = Math.max(a.c, b.c);
    if (rc.r < r1 || rc.r > r2 || rc.c < c1 || rc.c > c2) return false;
    if (E.isErr(val)) return false;
    const n = typeof val === 'number' ? val : (typeof val === 'string' ? E.parseNum(val) : null);
    switch (rule.op) {
      case 'gt': return n !== null && n > Number(rule.a);
      case 'lt': return n !== null && n < Number(rule.a);
      case 'gte': return n !== null && n >= Number(rule.a);
      case 'lte': return n !== null && n <= Number(rule.a);
      case 'between': return n !== null && n >= Number(rule.a) && n <= Number(rule.b);
      case 'eq': return String(val == null ? '' : val).toLowerCase() === String(rule.a == null ? '' : rule.a).toLowerCase() || (n !== null && n === Number(rule.a));
      case 'contains': return String(val == null ? '' : val).toLowerCase().includes(String(rule.a || '').toLowerCase());
      case 'empty': return val === null || val === undefined || val === '';
      default: return false;
    }
  }
  function applyCellStyle(td, style, val) {
    const s = style || {};
    td.style.fontWeight = s.b ? '700' : '';
    td.style.fontStyle = s.i ? 'italic' : '';
    td.style.textDecoration = s.u ? 'underline' : '';
    td.style.color = s.color || '';
    td.style.fontFamily = s.ff || '';
    td.style.fontSize = s.fs ? s.fs + 'px' : '';
    td.style.border = s.bd ? '1px solid ' + (currentTheme() === 'dark' ? '#8f8a80' : '#8c7f72') : '';
    td.style.setProperty('--cell-bg', s.bg || '');
    let align = s.align;
    if (!align) {
      if (E.isErr(val)) align = 'center';
      else if (typeof val === 'number') align = 'right';
      else if (typeof val === 'boolean') align = 'center';
      else align = 'left';
    }
    td.style.textAlign = align;
    td.classList.toggle('err', E.isErr(val));
  }
  function renderCells() {
    const sheet = activeSheet();
    const ev = evaluator;
    for (const ref of shownRefs) {
      const cell = sheet.cells[ref];
      if (!cell || (cell.v === '' && !cell.s)) {
        const td = cellEls.get(ref);
        if (td) resetCellTd(td);
      }
    }
    shownRefs.clear();
    const refs = new Set(Object.keys(sheet.cells || {}));
    // Cellules sans valeur mais couvertes par une règle de mise en forme conditionnelle
    for (const rule of sheet.rules || []) {
      const m = /^([A-Z]{1,3}\d+)(?::([A-Z]{1,3}\d+))?$/i.exec(String(rule.range || '').trim());
      if (!m) continue;
      const a = E.refToRC(m[1]), b = m[2] ? E.refToRC(m[2]) : a;
      if (!a || !b) continue;
      if ((Math.abs(b.r - a.r) + 1) * (Math.abs(b.c - a.c) + 1) > 2000) continue;
      for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) {
        const ref = E.rcToRef(c, r);
        if (!refs.has(ref)) refs.add(ref);
      }
    }
    for (const ref of refs) {
      const td = cellEls.get(ref);
      if (!td) continue;
      const cell = sheet.cells[ref] || { v: '' };
      const raw = cell.v == null ? '' : String(cell.v);
      const val = raw === '' ? null : ev.get(ref);
      const style = cellStyleFor(sheet, ref, cell, val);
      if (raw === '' && !Object.keys(style).length) { resetCellTd(td); continue; }
      td.textContent = raw === '' ? '' : E.formatValue(val, style);
      applyCellStyle(td, style, val);
      shownRefs.add(ref);
    }
  }
  function renderSelection(scroll) {
    for (const td of selectedTds) td.classList.remove('sel', 'active');
    selectedTds = [];
    const { r1, c1, r2, c2 } = rangeRC();
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const td = cellEls.get(E.rcToRef(c, r));
        if (!td) continue;
        td.classList.add('sel');
        if (r === sel.r && c === sel.c) td.classList.add('active');
        selectedTds.push(td);
      }
    }
    grid.querySelectorAll('.hl').forEach((el) => el.classList.remove('hl'));
    for (let c = c1; c <= c2; c++) { const th = grid.querySelector('th.colhead[data-c="' + c + '"]'); if (th) th.classList.add('hl'); }
    for (let r = r1; r <= r2; r++) { const th = grid.querySelector('th.rowhead[data-r="' + r + '"]'); if (th) th.classList.add('hl'); }
    if (scroll) {
      const act = cellEls.get(E.rcToRef(sel.c, sel.r));
      if (act) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    updateNameBox(false);
    updateStatus();
  }
  function setSel(r, c, extend) {
    const sheet = activeSheet();
    r = Math.max(1, Math.min(sheet.rows, r));
    c = Math.max(1, Math.min(sheet.cols, c));
    if (!extend) { sel.ar = r; sel.ac = c; }
    sel.r = r; sel.c = c;
    renderSelection(true);
    updateFormulaBar(false);
  }

  // ---------- Fusion de cellules ----------
  function applyMerges() {
    const sheet = activeSheet();
    // Réinitialiser les attributs de fusion sur les cellules visibles
    grid.querySelectorAll('td.cell[colspan], td.cell[rowspan]').forEach((td) => {
      td.removeAttribute('colspan'); td.removeAttribute('rowspan'); td.classList.remove('merged-hidden');
    });
    for (const m of sheet.merges || []) {
      const top = cellEls.get(E.rcToRef(m.c1, m.r1));
      if (!top) continue;
      top.colSpan = m.c2 - m.c1 + 1;
      top.rowSpan = m.r2 - m.r1 + 1;
      for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) {
        if (r === m.r1 && c === m.c1) continue;
        const td = cellEls.get(E.rcToRef(c, r));
        if (td) { td.classList.add('merged-hidden'); td.textContent = ''; }
      }
    }
  }
  function toggleMerge() {
    const { r1, c1, r2, c2 } = rangeRC();
    if (r1 === r2 && c1 === c2) {
      // Défusionner la cellule fusionnée qui contient la sélection
      const sheet = activeSheet();
      const found = (sheet.merges || []).findIndex((m) => sel.r >= m.r1 && sel.r <= m.r2 && sel.c >= m.c1 && sel.c <= m.c2);
      if (found < 0) return toast('Sélectionnez au moins deux cellules à fusionner.');
      mutate(() => { sheet.merges.splice(found, 1); });
      return;
    }
    const sheet = activeSheet();
    mutate(() => {
      sheet.merges = (sheet.merges || []).filter((m) => !(m.r1 <= r2 && m.r2 >= r1 && m.c1 <= c2 && m.c2 >= c1));
      sheet.merges.push({ r1, c1, r2, c2 });
      // Conserver la valeur de la cellule en haut à gauche
      let first = null;
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
        const ref = E.rcToRef(c, r);
        const cell = sheet.cells[ref];
        if (cell && cell.v !== '' && first === null) first = { ref, cell };
        if (!(r === r1 && c === c1)) delete sheet.cells[ref];
      }
      if (first && first.ref !== E.rcToRef(c1, r1)) sheet.cells[E.rcToRef(c1, r1)] = first.cell;
    });
    toast('Cellules fusionnées');
  }

  // ---------- Filtre ----------
  function applyFilterRows() {
    const sheet = activeSheet();
    const trs = grid.querySelectorAll('tbody tr');
    if (!sheet.filter || !sheet.filter.c || sheet.filter.text === undefined || sheet.filter.text === '') {
      trs.forEach((tr) => tr.classList.remove('is-filtered'));
      return;
    }
    const f = sheet.filter;
    const q = String(f.text).toLowerCase();
    for (const tr of trs) {
      const r = parseInt(tr.dataset.r, 10);
      const v = evaluator ? evaluator.get(E.rcToRef(f.c, r)) : null;
      const txt = v === null || v === undefined ? '' : String(E.formatValue(v, {})).toLowerCase();
      tr.classList.toggle('is-filtered', !txt.includes(q) && r !== 1);
    }
  }
  function openFilterModal() {
    const sheet = activeSheet();
    const cur = sheet.filter || { c: sel.c, text: '' };
    openModal({
      title: 'Filtrer les lignes',
      body: '<div class="field"><label for="filterCol">Colonne à filtrer</label><input id="filterCol" type="text" value="' + E.indexToCol(cur.c || sel.c) + '" maxlength="3" style="text-transform:uppercase"></div>' +
        '<div class="field"><label for="filterText">Afficher les lignes qui contiennent</label><input id="filterText" type="text" value="' + esc(cur.text || '') + '" placeholder="Texte à rechercher"><span class="hint">L’en-tête (ligne 1) reste toujours visible. Effacez le texte pour désactiver le filtre.</span></div>',
      actions: [
        { label: 'Annuler', onClick: ({ close }) => close() },
        { label: 'Appliquer', primary: true, onClick: ({ close }) => {
          const col = E.colToIndex($('#filterCol').value.trim().toUpperCase());
          const text = $('#filterText').value;
          if (!col) return;
          mutate(() => { sheet.filter = text ? { c: col, text } : null; });
          close(); toast(text ? 'Filtre appliqué' : 'Filtre retiré');
        } }
      ]
    });
  }

  // ============================================================
  //  Graphiques
  // ============================================================
  function renderCharts() {
    if (!chartLayer || !doc) return;
    const sheet = activeSheet();
    const charts = sheet.charts || [];
    chartLayer.innerHTML = '';
    if (activeChartId && !charts.some((c) => c.id === activeChartId)) activeChartId = null;
    const dark = currentTheme() === 'dark';
    charts.forEach((chart) => {
      const card = document.createElement('div');
      card.className = 'chart-card' + (chart.id === activeChartId ? ' is-active' : '');
      card.dataset.chartId = chart.id;
      card.style.left = (chart.x || 20) + 'px';
      card.style.top = (chart.y || 20) + 'px';
      card.style.width = Math.max(150, chart.w || 420) + 'px';
      card.style.height = Math.max(96, chart.h || 260) + 'px';
      const head = document.createElement('div');
      head.className = 'chart-head';
      const title = document.createElement('span');
      title.textContent = chart.title || 'Graphique';
      const typeSel = document.createElement('select');
      typeSel.title = 'Type de graphique';
      ['bar', 'line', 'pie', 'area', 'kpi'].forEach((t) => {
        const o = document.createElement('option'); o.value = t;
        o.textContent = { bar: 'Barres', line: 'Lignes', pie: 'Circulaire', area: 'Aires', kpi: 'KPI' }[t];
        if (chart.type === t) o.selected = true;
        typeSel.appendChild(o);
      });
      typeSel.addEventListener('mousedown', (e) => e.stopPropagation());
      typeSel.addEventListener('change', (e) => {
        chart.type = e.target.value;
        // Un KPI sans plage dédiée utilise une plage de cellules
        if (chart.type === 'kpi' && !chart.range) {
          if (chart.value !== undefined) { /* valeur figée pour les KPI générés */ }
        }
        renderCharts(); saveSoon();
      });
      const del = document.createElement('button');
      del.type = 'button'; del.title = 'Supprimer'; del.textContent = '×';
      del.addEventListener('click', (e) => { e.stopPropagation(); deleteChart(chart.id); });
      head.appendChild(title); head.appendChild(typeSel); head.appendChild(del);
      const body = document.createElement('div');
      body.className = 'chart-body';
      card.appendChild(head); card.appendChild(body);
      chartLayer.appendChild(card);
      renderChartBody(chart, body, dark);
      card.addEventListener('mousedown', () => { if (activeChartId !== chart.id) { activeChartId = chart.id; $$('.chart-card').forEach((c) => c.classList.toggle('is-active', c === card)); const cc = $('#chartColor'); if (cc) cc.value = chart.color || '#b24e29'; } });
      // Déplacement
      head.addEventListener('pointerdown', (e) => {
        if (e.target.tagName === 'SELECT' || e.target.tagName === 'BUTTON') return;
        e.preventDefault();
        activeChartId = chart.id;
        const startX = e.clientX, startY = e.clientY, ox = chart.x || 0, oy = chart.y || 0;
        const move = (ev) => {
          chart.x = Math.max(0, ox + ev.clientX - startX);
          chart.y = Math.max(0, oy + ev.clientY - startY);
          card.style.left = chart.x + 'px'; card.style.top = chart.y + 'px';
        };
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); saveSoon(); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      });
      // Redimensionnement (poignée CSS)
      if (typeof ResizeObserver !== 'undefined') {
        let raf = null;
        const ro = new ResizeObserver(() => {
          if (raf) return;
          raf = requestAnimationFrame(() => {
            raf = null;
            const w = card.offsetWidth, h = card.offsetHeight;
            if (Math.abs(w - (chart.w || 0)) > 2 || Math.abs(h - (chart.h || 0)) > 2) {
              chart.w = w; chart.h = h;
              renderChartBody(chart, body, dark);
              saveSoon();
            }
          });
        });
        ro.observe(card);
      }
    });
  }
  function renderChartBody(chart, body, dark) {
    if (chart.type === 'kpi') {
      let display;
      if (chart.range) {
        const v = evaluator ? evaluator.get(String(chart.range).toUpperCase()) : null;
        if (typeof v === 'number') display = E.formatValue(v, { fmt: Math.abs(v) >= 1000 ? 'currency' : 'number', dec: 2 });
        else if (v !== null && v !== undefined) display = String(E.formatValue(v, {}));
        else display = '—';
      } else if (typeof chart.value === 'number') {
        display = E.formatValue(chart.value, { fmt: Math.abs(chart.value) >= 1000 ? 'currency' : 'number', dec: 2 });
      } else display = '—';
      body.innerHTML = '<div class="kpi-body"><small>' + esc(chart.title || 'Indicateur') + '</small><b style="color:' + (chart.color || '#b24e29') + '">' + esc(display) + '</b></div>';
      return;
    }
    const sheet = activeSheet();
    let data;
    if (chart.range2) {
      const merged = window.ElenCharts.parseData(sheet, evaluator, chart.range, chart.range2);
      data = merged;
    } else {
      data = C.parseData(sheet, evaluator, chart.range);
    }
    body.innerHTML = C.renderSVG(chart, data, { dark });
  }
  function deleteChart(id) {
    const sheet = activeSheet();
    const idx = (sheet.charts || []).findIndex((c) => c.id === id);
    if (idx < 0) return;
    mutate(() => { sheet.charts.splice(idx, 1); });
    toast('Graphique supprimé');
  }
  function insertChart(type) {
    const sheet = activeSheet();
    const rc = rangeRC();
    const multi = rc.r1 !== rc.r2 || rc.c1 !== rc.c2;
    const range = multi ? E.rcToRef(rc.c1, rc.r1) + ':' + E.rcToRef(rc.c2, rc.r2) : null;
    if (!range) return toast('Sélectionnez d’abord une plage de données (au moins deux cellules).');
    const data = C.parseData(sheet, evaluator, range);
    if (data.error || !data.series.length) return toast('Aucune donnée numérique dans cette plage.');
    let title = (data.series.length === 1 ? data.series[0].name : 'Graphique') + ' — ' + range;
    const chart = {
      id: uid(), type, title, range, x: 24 + (sheet.charts.length % 5) * 24, y: 24 + (sheet.charts.length % 5) * 24,
      w: type === 'kpi' ? 190 : 430, h: type === 'kpi' ? 96 : 270, color: $('#chartColor') ? $('#chartColor').value : '#b24e29'
    };
    if (type === 'kpi') {
      // KPI : somme de la première colonne numérique de la sélection
      const vals = data.series[0].values.filter((v) => typeof v === 'number');
      chart.title = (data.series[0].name || 'Indicateur');
      if (vals.length === 1) { chart.range = null; chart.value = vals[0]; }
      else { chart.value = vals.reduce((a, b) => a + b, 0); chart.title += ' (total)'; }
    }
    mutate(() => { sheet.charts.push(chart); activeChartId = chart.id; });
    toast('Graphique inséré');
  }
  async function exportChartPng() {
    const sheet = activeSheet();
    const chart = (sheet.charts || []).find((c) => c.id === activeChartId) || (sheet.charts || [])[(sheet.charts || []).length - 1];
    if (!chart) return toast('Aucun graphique à exporter.');
    if (chart.type === 'kpi') {
      const body = chartLayer.querySelector('.chart-card[data-chart-id="' + chart.id + '"] .chart-body');
      return body ? toast('Export PNG indisponible pour un KPI (utilisez un graphique).') : toast('Graphique introuvable.');
    }
    try {
      const data = chart.range2 ? C.parseData(sheet, evaluator, chart.range, chart.range2) : C.parseData(sheet, evaluator, chart.range);
      const svg = C.renderSVG(chart, data, { dark: currentTheme() === 'dark' });
      const url = await C.toPNG(svg, chart.w || 420, chart.h || 260, 2);
      const a = document.createElement('a');
      a.href = url; a.download = safeFileName(chart.title || 'graphique') + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('Graphique exporté en PNG');
      addActivity('Graphique exporté', chart.title || '');
    } catch (e) { toast('Échec de l’export PNG : ' + e.message); }
  }

  // ============================================================
  //  Barre de formule / statut
  // ============================================================
  function updateFormulaBar(force) {
    if (editing) return;
    if (!force && document.activeElement === formulaInput) return;
    const cell = activeSheet().cells[E.rcToRef(sel.c, sel.r)];
    formulaInput.value = cell ? String(cell.v == null ? '' : cell.v) : '';
  }
  function updateNameBox(force) {
    if (!force && document.activeElement === nameBox) return;
    nameBox.value = E.rcToRef(sel.c, sel.r);
  }
  function updateStatus() {
    const el = $('#status');
    const { r1, c1, r2, c2 } = rangeRC();
    const count = (r2 - r1 + 1) * (c2 - c1 + 1);
    if (count <= 1) { el.innerHTML = ''; return; }
    let sum = 0, nNum = 0, nFilled = 0;
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const v = evaluator.get(E.rcToRef(c, r));
        if (typeof v === 'number') { sum += v; nNum++; }
        if (v !== null && v !== undefined && v !== '') nFilled++;
      }
    }
    el.innerHTML = '<span>Somme : <b>' + esc(E.formatValue(sum)) + '</b></span>' +
      '<span>Moyenne : <b>' + (nNum ? esc(E.formatValue(sum / nNum)) : '—') + '</b></span>' +
      '<span>Nb : <b>' + nFilled + '</b></span>';
  }

  // ============================================================
  //  Mise à jour
  // ============================================================
  function refresh() {
    evaluator = E.createEvaluator(activeSheet());
    if (grid.querySelector('tbody tr')) {
      // filtre + fusion d'abord, puis rendu des cellules
      applyMerges();
      applyFilterRows();
    }
    renderCells();
    // Les hauteurs de ligne / largeurs de colonnes peuvent changer
    renderSelection(false);
    updateFormulaBar(true);
    updateToolbar();
    renderCharts();
    saveSoon();
  }
  function activeCellStyle() {
    const cell = activeSheet().cells[E.rcToRef(sel.c, sel.r)];
    return (cell && cell.s) || {};
  }
  function updateToolbar() {
    const s = activeCellStyle();
    const set = (cmd, on) => { const btn = document.querySelector('.tool[data-cmd="' + cmd + '"]'); if (btn) btn.classList.toggle('is-active', !!on); };
    set('bold', s.b); set('italic', s.i); set('underline', s.u); set('border', s.bd);
    set('align-left', s.align === 'left'); set('align-center', s.align === 'center'); set('align-right', s.align === 'right');
    const fmtSel = $('#fmtSelect');
    if (fmtSel) fmtSel.value = s.fmt === 'custom' ? 'custom' : (s.fmt || 'general');
    const ff = $('#fontFamily'); if (ff) ff.value = s.ff || '';
    const fs = $('#fontSize'); if (fs) fs.value = s.fs ? String(s.fs) : '';
    const ctb = $('#colorTextBar'); if (ctb) ctb.style.background = s.color || (currentTheme() === 'dark' ? '#ece8e1' : '#1b2624');
    const cfb = $('#colorFillBar'); if (cfb) cfb.style.background = s.bg || 'transparent';
    const bu = $('#btnUndo'); if (bu) bu.disabled = undoStack.length === 0;
    const br = $('#btnRedo'); if (br) br.disabled = redoStack.length === 0;
  }

  // ============================================================
  //  Mutations et historique
  // ============================================================
  let historyLog = [];
  function mutate(fn, label) {
    if (editing) commitEdit(false);
    const before = snapshot();
    fn();
    if (snapshot() !== before) {
      undoStack.push(before);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      redoStack.length = 0;
      historyLog.unshift({ at: new Date().toISOString(), label: label || 'Modification' });
      if (historyLog.length > 60) historyLog.length = 60;
    }
    refresh();
  }
  function undo() {
    if (editing) cancelEdit();
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    restoreSnapshot(undoStack.pop());
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    restoreSnapshot(redoStack.pop());
  }
  function restoreSnapshot(json) {
    const d = JSON.parse(json);
    doc = { name: d.name, active: d.active, sheets: d.sheets.map(normalizeSheet), meta: doc.meta };
    docNameEl.value = doc.name;
    const sheet = activeSheet();
    sel = { r: Math.min(sel.r, sheet.rows), c: Math.min(sel.c, sheet.cols), ar: Math.min(sel.ar, sheet.rows), ac: Math.min(sel.ac, sheet.cols) };
    buildGrid();
    renderTabs();
    refresh();
  }

  // ============================================================
  //  Écriture des cellules et édition en place
  // ============================================================
  function writeRaw(sheet, ref, raw) {
    raw = String(raw == null ? '' : raw);
    if (raw === '') { delete sheet.cells[ref]; return; }
    let cell = sheet.cells[ref];
    if (!cell) { cell = { v: '' }; sheet.cells[ref] = cell; }
    cell.v = raw;
    if (raw[0] !== '=' && /^-?(\d+([.,]\d+)?|\.\d+)\s*%$/.test(raw.trim())) {
      cell.s = Object.assign({}, cell.s, { fmt: cell.s && cell.s.fmt ? cell.s.fmt : 'percent' });
    }
  }
  function positionEditor() {
    if (!editing) return;
    const td = cellEls.get(editing.ref);
    if (!td) return;
    const r = td.getBoundingClientRect();
    const st = editing.input.style;
    st.left = (r.left - 1) + 'px';
    st.top = (r.top - 1) + 'px';
    st.width = Math.max(r.width + 2, 84) + 'px';
    st.height = (r.height + 1) + 'px';
    st.fontWeight = editing.bold ? '700' : '';
    st.fontStyle = editing.italic ? 'italic' : '';
    st.lineHeight = Math.max(16, r.height - 3) + 'px';
  }
  function startEdit(initial) {
    if (editing) return;
    const sheet = activeSheet();
    const ref = E.rcToRef(sel.c, sel.r);
    const td = cellEls.get(ref);
    if (!td) return;
    const cell = sheet.cells[ref];
    const s = (cell && cell.s) || {};
    const raw = initial !== undefined ? initial : (cell ? String(cell.v == null ? '' : cell.v) : '');
    const input = document.createElement('input');
    input.type = 'text'; input.className = 'cell-editor'; input.value = raw;
    input.spellcheck = false; input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Modifier ' + ref);
    editing = { ref, input, before: snapshot(), initial: raw, bold: !!s.b, italic: !!s.i };
    editorLayer.appendChild(input);
    positionEditor();
    td.classList.add('editing');
    formulaInput.value = raw;
    input.addEventListener('input', () => { formulaInput.value = input.value; });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commitEdit(true, e.shiftKey ? -1 : 1, 0); }
      else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); commitEdit(true, 0, e.shiftKey ? -1 : 1); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); }
      else e.stopPropagation();
    });
    input.addEventListener('blur', () => { if (editing && editing.input === input) commitEdit(false); });
    input.focus();
    if (initial === undefined) input.select();
    else { const n = input.value.length; input.setSelectionRange(n, n); }
  }
  function finishEditing() {
    const ed = editing;
    editing = null;
    if (ed) {
      ed.input.remove();
      const td = cellEls.get(ed.ref);
      if (td) td.classList.remove('editing');
    }
    return ed;
  }
  function commitEdit(move, dy, dx) {
    const ed = finishEditing();
    if (!ed) return;
    const raw = ed.input.value;
    const sheet = activeSheet();
    if (raw !== ed.initial) {
      undoStack.push(ed.before);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      redoStack.length = 0;
      historyLog.unshift({ at: new Date().toISOString(), label: 'Saisie en ' + ed.ref });
      writeRaw(sheet, ed.ref, raw);
    }
    refresh();
    if (move) {
      if (dy) setSel(sel.r + dy, sel.c);
      else if (dx) setSel(sel.r, sel.c + dx);
    }
  }
  function cancelEdit() { finishEditing(); updateFormulaBar(true); }

  // ---------- Barre de formule + suggestions ----------
  let suggItems = [];
  function hideSuggest() { formulaSuggest.hidden = true; formulaSuggest.innerHTML = ''; suggItems = []; }
  function showSuggest() {
    const val = formulaInput.value;
    if (!val.startsWith('=')) return hideSuggest();
    const m = /([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)$/.exec(val.slice(1));
    const prefix = m ? m[1].toUpperCase() : '';
    const before = m ? val.slice(1, val.length - m[1].length) : val.slice(1);
    // Ne pas suggérer dans une chaîne entre guillemets
    if ((before.match(/"/g) || []).length % 2 === 1) return hideSuggest();
    const seen = new Set(); const items = [];
    for (const key of Object.keys(E.FUNC_INFO)) {
      const info = E.FUNC_INFO[key];
      if (seen.has(info.canonical)) continue;
      if (prefix && !key.startsWith(prefix) && !info.canonical.startsWith(prefix)) continue;
      seen.add(info.canonical);
      const help = E.FUNC_HELP[info.canonical];
      items.push({ name: key, canonical: info.canonical, desc: help ? help.desc : '' });
    }
    items.sort((a, b) => (a.name.length - b.name.length) || a.name.localeCompare(b.name));
    suggItems = items.slice(0, 8);
    if (!suggItems.length) return hideSuggest();
    formulaSuggest.innerHTML = suggItems.map((it, i) => '<button type="button" class="fs-item' + (i === 0 ? ' is-active' : '') + '" data-sugg="' + esc(it.name) + '"><b>' + esc(it.name) + '</b><span>' + esc(it.desc) + '</span></button>').join('');
    formulaSuggest.hidden = false;
  }
  function insertSuggestion(name) {
    const val = formulaInput.value;
    const m = /([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)$/.exec(val);
    const next = m ? val.slice(0, val.length - m[1].length) + name + '(' : val + name + '(';
    formulaInput.value = next;
    hideSuggest();
    formulaInput.focus();
  }
  formulaSuggest.addEventListener('mousedown', (e) => {
    const b = e.target.closest('[data-sugg]');
    if (b) { e.preventDefault(); insertSuggestion(b.dataset.sugg); }
  });
  formulaInput.addEventListener('focus', () => { fbBefore = snapshot(); fbRaw = formulaInput.value; });
  formulaInput.addEventListener('input', () => showSuggest());
  formulaInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !formulaSuggest.hidden) { hideSuggest(); return; }
    if (e.key === 'Tab' && !formulaSuggest.hidden && suggItems.length) { e.preventDefault(); insertSuggestion(suggItems[0].name); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      hideSuggest();
      const down = !e.shiftKey;
      commitFormulaBar();
      if (down) setSel(sel.r + 1, sel.c);
    } else if (e.key === 'Escape') {
      e.preventDefault(); fbBefore = null; hideSuggest(); updateFormulaBar(true); formulaInput.blur();
    }
  });
  formulaInput.addEventListener('blur', () => { hideSuggest(); commitFormulaBar(); });
  function commitFormulaBar() {
    if (fbBefore === null) return;
    const before = fbBefore;
    fbBefore = null;
    const val = formulaInput.value;
    if (val !== fbRaw) {
      undoStack.push(before);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      redoStack.length = 0;
      writeRaw(activeSheet(), E.rcToRef(sel.c, sel.r), val);
      refresh();
    }
  }
  nameBox.addEventListener('focus', () => nameBox.select());
  nameBox.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = nameBox.value.trim().toUpperCase();
      const m = /^([A-Z]{1,3}\d+)(?::([A-Z]{1,3}\d+))?$/.exec(v);
      const a = m ? E.refToRC(m[1]) : null;
      const b = m ? (m[2] ? E.refToRC(m[2]) : a) : null;
      const sheet = activeSheet();
      if (a && b) {
        const c1 = Math.min(a.c, b.c), c2 = Math.max(a.c, b.c);
        const r1 = Math.min(a.r, b.r), r2 = Math.max(a.r, b.r);
        if (c2 <= sheet.cols && r2 <= sheet.rows) {
          sel = { r: r1, c: c1, ar: r2, ac: c2 };
          renderSelection(true); updateFormulaBar(true); nameBox.blur();
          return;
        }
      }
      updateNameBox(true); nameBox.blur();
    } else if (e.key === 'Escape') { updateNameBox(true); nameBox.blur(); }
  });
  nameBox.addEventListener('blur', () => updateNameBox(false));

  // ============================================================
  //  Mise en forme
  // ============================================================
  function eachCellInRange(fn) {
    const sheet = activeSheet();
    const { r1, c1, r2, c2 } = rangeRC();
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) fn(E.rcToRef(c, r), sheet);
  }
  function getOrCreateCell(sheet, ref) {
    let cell = sheet.cells[ref];
    if (!cell) { cell = { v: '' }; sheet.cells[ref] = cell; }
    return cell;
  }
  function setStyleProp(prop, value) {
    const next = typeof value === 'function' ? value(activeCellStyle()) : value;
    mutate(() => {
      eachCellInRange((ref, sheet) => {
        const cell = getOrCreateCell(sheet, ref);
        const s = Object.assign({}, cell.s || {});
        if (next === undefined || next === null || next === '') delete s[prop]; else s[prop] = next;
        if (Object.keys(s).length) cell.s = s; else delete cell.s;
        if (cell.v === '' && !cell.s) delete sheet.cells[ref];
      });
    }, 'Mise en forme');
  }
  function toggleStyle(prop) { setStyleProp(prop, (s) => (s[prop] ? undefined : true)); }
  function setFormat(fmt, pattern) {
    mutate(() => {
      eachCellInRange((ref, sheet) => {
        const cell = getOrCreateCell(sheet, ref);
        const s = Object.assign({}, cell.s || {});
        if (fmt === 'general') { delete s.fmt; delete s.dec; delete s.pattern; }
        else if (fmt === 'custom') { s.fmt = 'custom'; s.pattern = pattern || '#,##0.00 " FCFA"'; }
        else {
          s.fmt = fmt;
          if (fmt === 'date') delete s.dec;
          else if (s.dec === undefined) s.dec = 2;
        }
        if (Object.keys(s).length) cell.s = s; else delete cell.s;
        if (cell.v === '' && !cell.s) delete sheet.cells[ref];
      });
    }, 'Format des nombres');
  }
  function changeDecimals(delta) {
    mutate(() => {
      eachCellInRange((ref, sheet) => {
        const cell = getOrCreateCell(sheet, ref);
        const s = Object.assign({}, cell.s || {});
        if (!s.fmt || s.fmt === 'general') s.fmt = 'number';
        const cur = Number.isInteger(s.dec) ? s.dec : 2;
        s.dec = Math.max(0, Math.min(6, cur + delta));
        cell.s = s;
      });
    }, 'Décimales');
  }
  function clearFormat() {
    mutate(() => {
      eachCellInRange((ref, sheet) => {
        const cell = sheet.cells[ref];
        if (!cell) return;
        delete cell.s;
        if (cell.v === '' || cell.v == null) delete sheet.cells[ref];
      });
    }, 'Effacer la mise en forme');
  }
  function clearSelection() {
    if (editing) commitEdit(false);
    const { r1, c1, r2, c2 } = rangeRC();
    const sheet = activeSheet();
    let changed = false;
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (sheet.cells[E.rcToRef(c, r)]) changed = true;
    if (!changed) return;
    mutate(() => { for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) delete sheet.cells[E.rcToRef(c, r)]; }, 'Effacer');
  }
  function openCustomFormatModal() {
    const s = activeCellStyle();
    openModal({
      title: 'Format personnalisé',
      body: '<div class="field"><label for="customPattern">Motif du format</label><input id="customPattern" type="text" value="' + esc(s.fmt === 'custom' && s.pattern ? s.pattern : '#,##0.00 " FCFA"') + '"><span class="hint">Exemples : <code>#,##0 " FCFA"</code>, <code>0.0 %</code>, <code>"N°" 0000</code>, <code>#,##0.00 " kg"</code>.</span></div>',
      actions: [
        { label: 'Annuler', onClick: ({ close }) => close() },
        { label: 'Appliquer', primary: true, onClick: ({ close }) => { const p = $('#customPattern').value.trim(); if (!p) return; setFormat('custom', p); close(); } }
      ]
    });
  }
  function openConditionalModal() {
    const { r1, c1, r2, c2 } = rangeRC();
    const range = E.rcToRef(c1, r1) === E.rcToRef(c2, r2) ? null : E.rcToRef(c1, r1) + ':' + E.rcToRef(c2, r2);
    if (!range) return toast('Sélectionnez d’abord la plage à mettre en forme (au moins deux cellules).');
    openModal({
      title: 'Mise en forme conditionnelle',
      body: '<div class="field"><label>Plage</label><input type="text" value="' + range + '" readonly></div>' +
        '<div class="row-2"><div class="field"><label for="cfOp">Condition</label><select id="cfOp"><option value="gt">Supérieur à</option><option value="gte">Supérieur ou égal à</option><option value="lt">Inférieur à</option><option value="lte">Inférieur ou égal à</option><option value="eq">Égal à</option><option value="between">Entre</option><option value="contains">Contient</option></select></div>' +
        '<div class="field"><label for="cfA">Valeur</label><input id="cfA" type="text" placeholder="0"></div></div>' +
        '<div class="row-2"><div class="field"><label for="cfB">Valeur de fin (pour « Entre »)</label><input id="cfB" type="text"></div>' +
        '<div class="field"><label for="cfBg">Couleur de fond</label><input id="cfBg" type="color" value="#fbe9dc" style="padding:2px"></div></div>',
      actions: [
        { label: 'Annuler', onClick: ({ close }) => close() },
        { label: 'Ajouter la règle', primary: true, onClick: ({ close }) => {
          const op = $('#cfOp').value, a = $('#cfA').value.trim(), b = $('#cfB').value.trim(), bg = $('#cfBg').value;
          if (!a) return toast('Saisissez une valeur.');
          const dark = currentTheme() === 'dark';
          const rule = { id: uid(), range, op, a: E.parseNum(a.replace(',', '.')) !== null ? E.parseNum(a.replace(',', '.')) : a, b: E.parseNum(b.replace(',', '.')) !== null ? E.parseNum(b.replace(',', '.')) : b, bg, color: dark ? '#f4efe7' : '#1b2624' };
          mutate(() => { const sh = activeSheet(); if (!sh.rules) sh.rules = []; sh.rules.push(rule); }, 'Mise en forme conditionnelle');
          close(); toast('Règle ajoutée');
        } }
      ]
    });
  }

  // ============================================================
  //  Copier / coller
  // ============================================================
  async function copySelection() {
    const { r1, c1, r2, c2 } = rangeRC();
    const lines = [];
    for (let r = r1; r <= r2; r++) {
      const row = [];
      for (let c = c1; c <= c2; c++) {
        const ref = E.rcToRef(c, r);
        const cell = activeSheet().cells[ref];
        row.push(cell ? E.formatValue(evaluator.get(ref), cell.s || {}) : '');
      }
      lines.push(row.join('\t'));
    }
    try { await navigator.clipboard.writeText(lines.join('\n')); toast('Copié'); }
    catch (e) { toast('Copie impossible ici (utilisez Ctrl+C)'); }
  }
  document.addEventListener('paste', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (state.view !== 'editor') return;
    const text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (!text) return;
    e.preventDefault();
    if (editing) commitEdit(false);
    const rows = text.replace(/\r/g, '').split('\n');
    if (rows.length && rows[rows.length - 1] === '') rows.pop();
    mutate(() => {
      const sheet = activeSheet();
      rows.forEach((line, i) => {
        line.split('\t').forEach((val, j) => {
          const r = sel.r + i, c = sel.c + j;
          if (r > sheet.rows || c > sheet.cols) return;
          writeRaw(sheet, E.rcToRef(c, r), val);
        });
      });
    }, 'Collage');
    toast(rows.length > 1 || text.includes('\t') ? 'Données collées' : 'Valeur collée');
  });

  // ============================================================
  //  Souris : sélection, en-têtes, largeur
  // ============================================================
  grid.addEventListener('mousedown', (e) => {
    if (state.view !== 'editor') return;
    const rz = e.target.closest('.col-resize');
    if (rz) {
      e.preventDefault(); e.stopPropagation();
      if (editing) commitEdit(false);
      const c = parseInt(rz.dataset.c, 10);
      const sheet = activeSheet();
      resize = { c, startX: e.clientX, startW: sheet.colW[c] || COL_W, before: snapshot() };
      document.body.style.cursor = 'col-resize';
      return;
    }
    const colHead = e.target.closest('th.colhead');
    if (colHead) {
      if (editing) commitEdit(false);
      const sheet = activeSheet();
      const c = parseInt(colHead.dataset.c, 10);
      sel = { r: sheet.rows, c, ar: 1, ac: c };
      renderSelection(true); updateFormulaBar(true);
      return;
    }
    const rowHead = e.target.closest('th.rowhead');
    if (rowHead) {
      if (editing) commitEdit(false);
      const sheet = activeSheet();
      const r = parseInt(rowHead.dataset.r, 10);
      sel = { r, c: sheet.cols, ar: r, ac: 1 };
      renderSelection(true); updateFormulaBar(true);
      return;
    }
    const td = e.target.closest('td.cell');
    if (td && e.button === 0) {
      e.preventDefault();
      if (editing) commitEdit(false);
      const r = parseInt(td.dataset.r, 10);
      const c = parseInt(td.dataset.c, 10);
      if (e.shiftKey) setSel(r, c, true);
      else { setSel(r, c); dragging = true; }
    }
  });
  grid.addEventListener('dblclick', (e) => {
    const td = e.target.closest('td.cell');
    if (!td || td.classList.contains('merged-hidden')) return;
    const r = parseInt(td.dataset.r, 10), c = parseInt(td.dataset.c, 10);
    if (!(sel.r === r && sel.c === c)) setSel(r, c);
    startEdit();
  });
  document.addEventListener('mousemove', (e) => {
    if (resize) {
      const sheet = activeSheet();
      const w = Math.max(40, Math.min(620, resize.startW + (e.clientX - resize.startX) / (zoom / 100)));
      sheet.colW[resize.c] = w;
      const cols = grid.querySelectorAll('col');
      if (cols[resize.c]) cols[resize.c].style.width = w + 'px';
      updateTableWidth();
      if (editing) positionEditor();
      return;
    }
    if (!dragging || state.view !== 'editor') return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const td = el && el.closest ? el.closest('td.cell') : null;
    if (td && td.dataset.ref) {
      const r = parseInt(td.dataset.r, 10), c = parseInt(td.dataset.c, 10);
      if (r !== sel.r || c !== sel.c) setSel(r, c, true);
    }
  });
  document.addEventListener('mouseup', () => {
    dragging = false;
    if (resize) {
      const before = resize.before;
      resize = null;
      document.body.style.cursor = '';
      if (snapshot() !== before) {
        undoStack.push(before);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack.length = 0;
        updateToolbar(); saveSoon();
      }
    }
  });
  gridScroll.addEventListener('scroll', () => { if (editing) positionEditor(); }, { passive: true });

  // ============================================================
  //  Clavier
  // ============================================================
  document.addEventListener('keydown', (e) => {
    if (state.view !== 'editor' || !$('#modalBackdrop').hidden) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (e.defaultPrevented) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (k === 'y') { e.preventDefault(); redo(); return; }
      if (k === 'b') { e.preventDefault(); toggleStyle('b'); return; }
      if (k === 'i') { e.preventDefault(); toggleStyle('i'); return; }
      if (k === 'u') { e.preventDefault(); toggleStyle('u'); return; }
      if (k === 's') { e.preventDefault(); saveFromKeyboard(); return; }
      if (k === 'c') { e.preventDefault(); copySelection(); return; }
      if (k === 'x') { e.preventDefault(); copySelection(); clearSelection(); return; }
      if (k === 'f') { e.preventDefault(); openFind(); return; }
      return;
    }
    if (e.altKey) return;
    switch (e.key) {
      case 'ArrowUp': e.preventDefault(); setSel(sel.r - 1, sel.c, e.shiftKey); return;
      case 'ArrowDown': e.preventDefault(); setSel(sel.r + 1, sel.c, e.shiftKey); return;
      case 'ArrowLeft': e.preventDefault(); setSel(sel.r, sel.c - 1, e.shiftKey); return;
      case 'ArrowRight': e.preventDefault(); setSel(sel.r, sel.c + 1, e.shiftKey); return;
      case 'Enter': e.preventDefault(); setSel(sel.r + (e.shiftKey ? -1 : 1), sel.c); return;
      case 'Tab': e.preventDefault(); setSel(sel.r, sel.c + (e.shiftKey ? -1 : 1)); return;
      case 'F2': e.preventDefault(); startEdit(); return;
      case 'Delete': case 'Backspace': e.preventDefault(); clearSelection(); return;
      case 'Home': e.preventDefault(); setSel(sel.r, 1); return;
      case 'End': e.preventDefault(); setSel(sel.r, activeSheet().cols); return;
      case 'Escape': if (!$('#findBar').hidden) closeFind(); else setSel(sel.r, sel.c); return;
      case ' ': e.preventDefault(); startEdit(' '); return;
    }
    if (e.key.length === 1) { e.preventDefault(); startEdit(e.key); }
  });
  async function saveFromKeyboard() {
    if (window.ElenDesktop.isDesktop()) { await saveToDesktop(); return; }
    saveNow();
    if (api.isLoggedIn() && state.cloud.online && doc.meta.remoteId) {
      try { const r = await syncCurrentDoc(false); toast(r === 'queued' ? 'Enregistré localement (synchronisation en file)' : 'Enregistré et synchronisé'); } catch (e) { toast('Enregistré localement'); }
    } else toast('Enregistré sur cet appareil');
    addActivity('Classeur enregistré', doc.name);
  }
  async function saveToDesktop() {
    if (editing) commitEdit(false);
    const bytes = new TextEncoder().encode(JSON.stringify(exportElen()));
    try {
      const path = await window.ElenDesktop.saveFile(bytes, safeFileName(doc.name) + '.elen', 'elen');
      if (path) {
        currentFilePath = path;
        saveNow();
        toast('Enregistré : ' + String(path).split(/[\\/]/).pop());
        addActivity('Classeur enregistré', doc.name);
      }
    } catch (e) { toast('Échec de l’enregistrement : ' + (e.message || e)); }
  }

  // ============================================================
  //  Commandes du ruban
  // ============================================================
  function shiftRows(sheet, atRow, delta) {
    const next = {};
    for (const ref in sheet.cells) {
      const rc = E.refToRC(ref);
      if (!rc) continue;
      if (delta > 0) { if (rc.r >= atRow) rc.r += 1; }
      else if (rc.r === atRow) continue;
      else if (rc.r > atRow) rc.r -= 1;
      if (rc.r >= 1 && rc.r <= sheet.rows) next[E.rcToRef(rc.c, rc.r)] = sheet.cells[ref];
    }
    sheet.cells = next;
  }
  function shiftCols(sheet, atCol, delta) {
    const next = {};
    for (const ref in sheet.cells) {
      const rc = E.refToRC(ref);
      if (!rc) continue;
      if (delta > 0) { if (rc.c >= atCol) rc.c += 1; }
      else if (rc.c === atCol) continue;
      else if (rc.c > atCol) rc.c -= 1;
      if (rc.c >= 1 && rc.c <= sheet.cols) next[E.rcToRef(rc.c, rc.r)] = sheet.cells[ref];
    }
    sheet.cells = next;
    const nw = {};
    for (const k in sheet.colW) {
      const c = parseInt(k, 10);
      if (delta > 0) { if (c >= atCol) nw[c + 1] = sheet.colW[k]; else nw[c] = sheet.colW[k]; }
      else if (c === atCol) continue;
      else if (c > atCol) nw[c - 1] = sheet.colW[k]; else nw[c] = sheet.colW[k];
    }
    sheet.colW = nw;
  }
  function sortSelection(dir) {
    const { r1, c1, r2, c2 } = rangeRC();
    if (r1 === r2) return toast('Sélectionnez au moins deux lignes à trier (les en-têtes ne sont pas déplacés si la première ligne contient du texte).');
    const sheet = activeSheet();
    const ev = evaluator;
    const firstRowValues = [];
    for (let c = c1; c <= c2; c++) firstRowValues.push(ev.get(E.rcToRef(c, r1)));
    const hasHeader = firstRowValues.some((v) => typeof v === 'string' && v !== '') && firstRowValues.some((v) => typeof v !== 'string');
    const start = hasHeader ? r1 + 1 : r1;
    const rows = [];
    for (let r = start; r <= r2; r++) {
      const cells = [];
      for (let c = c1; c <= c2; c++) cells.push(sheet.cells[E.rcToRef(c, r)] ? JSON.parse(JSON.stringify(sheet.cells[E.rcToRef(c, r)])) : null);
      rows.push({ key: ev.get(E.rcToRef(c1, r)), cells });
    }
    rows.sort((a, b) => {
      const av = a.key, bv = b.key;
      let c;
      if (typeof av === 'number' && typeof bv === 'number') c = av - bv;
      else if (av === null || av === undefined || av === '') c = -1;
      else if (bv === null || bv === undefined || bv === '') c = 1;
      else c = String(av).localeCompare(String(bv), 'fr', { numeric: true, sensitivity: 'base' });
      return dir === 'asc' ? c : -c;
    });
    mutate(() => {
      rows.forEach((row, i) => {
        const r = start + i;
        for (let c = c1; c <= c2; c++) {
          const ref = E.rcToRef(c, r);
          const cell = row.cells[c - c1];
          if (cell) sheet.cells[ref] = cell; else delete sheet.cells[ref];
        }
      });
    }, 'Tri');
    toast('Plage triée ' + (dir === 'asc' ? 'A → Z' : 'Z → A'));
  }
  function removeDuplicates() {
    if (editing) commitEdit(false);
    const sheet = activeSheet();
    const { r1, c1, r2, c2 } = rangeRC();
    let rc = { r1, c1, r2, c2 };
    if (r1 === r2 && c1 === c2) { rc = AI.selectionRC({ sheet, sel }); }
    const seen = new Set();
    const kept = [];
    for (let r = rc.r1; r <= rc.r2; r++) {
      const key = [];
      for (let c = rc.c1; c <= rc.c2; c++) {
        const cell = sheet.cells[E.rcToRef(c, r)];
        key.push(cell ? String(cell.v == null ? '' : cell.v) : '');
      }
      const k = key.join('\u0001');
      if (!key.some((v) => v !== '') || seen.has(k)) continue;
      seen.add(k);
      kept.push({ r, cells: key.map((_, i) => { const cell = sheet.cells[E.rcToRef(rc.c1 + i, r)]; return cell ? JSON.parse(JSON.stringify(cell)) : null; }) });
    }
    const removed = (rc.r2 - rc.r1 + 1) - kept.length;
    if (!removed) return toast('Aucun doublon détecté dans ' + E.rcToRef(rc.c1, rc.r1) + ':' + E.rcToRef(rc.c2, rc.r2) + '.');
    if (!window.confirm('Supprimer ' + removed + ' ligne(s) vide(s) ou en double dans ' + E.rcToRef(rc.c1, rc.r1) + ':' + E.rcToRef(rc.c2, rc.r2) + ' ?\nVous pourrez annuler avec Ctrl+Z.')) return;
    mutate(() => {
      const next = {};
      // Conserver les cellules hors de la plage
      for (const ref in sheet.cells) {
        const p = E.refToRC(ref); if (!p) continue;
        if (p.r >= rc.r1 && p.r <= rc.r2 && p.c >= rc.c1 && p.c <= rc.c2) continue;
        next[ref] = sheet.cells[ref];
      }
      kept.forEach((row, i) => {
        row.cells.forEach((cell, j) => { if (cell) next[E.rcToRef(rc.c1 + j, rc.r1 + i)] = cell; });
      });
      sheet.cells = next;
    }, 'Suppression des doublons');
    toast(removed + ' ligne(s) supprimée(s)');
  }
  function autosum() {
    const sheet = activeSheet();
    const ref = E.rcToRef(sel.c, sel.r);
    // Cherche la plage numérique contiguë au-dessus
    let r = sel.r - 1;
    if (r < 1 || evaluator.get(E.rcToRef(sel.c, r)) === null) {
      // essaie à gauche
      let c = sel.c - 1;
      if (c >= 1 && evaluator.get(E.rcToRef(c, sel.r)) !== null) {
        let c0 = c; while (c0 > 1 && evaluator.get(E.rcToRef(c0 - 1, sel.r)) !== null) c0--;
        writeRaw(sheet, ref, '=SOMME(' + E.rcToRef(c0, sel.r) + ':' + E.rcToRef(c, sel.r) + ')');
        mutate(() => {}, 'Somme automatique'); refresh(); return;
      }
      return toast('Placez la cellule sous ou à droite de nombres à additionner.');
    }
    let r0 = r; while (r0 > 1 && evaluator.get(E.rcToRef(sel.c, r0 - 1)) !== null) r0--;
    mutate(() => { writeRaw(sheet, ref, '=SOMME(' + E.rcToRef(sel.c, r0) + ':' + E.rcToRef(sel.c, r) + ')'); }, 'Somme automatique');
  }
  function insertFunction(fn) {
    const ref = E.rcToRef(sel.c, sel.r);
    const cell = activeSheet().cells[ref];
    const cur = cell ? String(cell.v == null ? '' : cell.v) : '';
    startEdit(cur + '=' + fn);
  }
  function explainSelectedFormula() {
    const ref = E.rcToRef(sel.c, sel.r);
    const cell = activeSheet().cells[ref];
    const raw = cell ? String(cell.v == null ? '' : cell.v) : '';
    const val = evaluator.get(ref);
    const text = raw.startsWith('=') ? E.explainFormula(raw) + ' Résultat actuel : ' + E.formatValue(val, (cell && cell.s) || {}) + '.' : (raw ? 'La cellule ' + ref + ' contient la valeur « ' + raw + ' » (pas une formule).' : 'La cellule ' + ref + ' est vide.');
    openModal({ title: 'Explication — ' + ref, body: '<div class="field"><label>Formule</label><div><code>' + esc(raw || '—') + '</code></div></div><div class="field"><label>Résultat</label><div><b>' + esc(E.formatValue(val, (cell && cell.s) || {})) + '</b></div></div><p>' + esc(text) + '</p>', actions: [{ label: 'Fermer', primary: true, onClick: ({ close }) => close() }] });
  }
  function autoWidth() {
    const sheet = activeSheet();
    mutate(() => {
      for (let c = 1; c <= sheet.cols; c++) {
        let max = 0;
        for (let r = 1; r <= sheet.rows; r++) {
          const ref = E.rcToRef(c, r);
          const cell = sheet.cells[ref];
          if (!cell || cell.v === '' || cell.v == null) continue;
          const txt = String(E.formatValue(evaluator.get(ref), cell.s || {}));
          max = Math.max(max, txt.length);
        }
        if (max > 0) sheet.colW[c] = Math.max(64, Math.min(420, max * 7.6 + 18));
      }
    }, 'Ajustement des colonnes');
    rebuildGrid(); refresh();
  }
  function cleanSpaces() {
    const sheet = activeSheet();
    const rc = AI.selectionRC({ sheet, sel });
    let count = 0;
    mutate(() => {
      for (let r = rc.r1; r <= rc.r2; r++) for (let c = rc.c1; c <= rc.c2; c++) {
        const ref = E.rcToRef(c, r);
        const cell = sheet.cells[ref];
        if (!cell) continue;
        const raw = cell.v == null ? '' : String(cell.v);
        if (raw && raw[0] !== '=') {
          const clean = raw.trim().replace(/\s+/g, ' ');
          if (clean !== raw) { cell.v = clean; count++; }
        }
      }
    }, 'Nettoyage des espaces');
    toast(count + ' cellule(s) nettoyée(s)');
  }
  function roundAmounts() {
    const { r1, c1, r2, c2 } = rangeRC();
    mutate(() => {
      const sh = activeSheet();
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
        const ref = E.rcToRef(c, r);
        const cell = sh.cells[ref];
        if (!cell) continue;
        const v = evaluator.get(ref);
        if (typeof v !== 'number') continue;
        cell.s = Object.assign({}, cell.s || {}, { fmt: 'number', dec: 0 });
      }
    }, 'Arrondi');
    toast('Montants affichés à l’unité');
  }
  function autoReport() {
    if (editing) commitEdit(false);
    const source = activeSheet();
    const rc = AI.usedBounds(source) || { r1: 1, r2: 1, c1: 1, c2: 1 };
    const table = AI.analyzeTable(source, evaluator, rc);
    const sheet = normalizeSheet({ name: 'Rapport ' + source.name });
    const put = (ref, v, s) => { sheet.cells[ref] = { v: String(v) }; if (s) sheet.cells[ref].s = Object.assign({}, s); };
    put('A1', 'Rapport automatique — ' + doc.name, { b: true, fs: 16, bg: '#fbe9dc', color: '#8a3a1c' });
    put('A2', 'Source : ' + source.name, { i: true, color: '#55625e' });
    put('A3', 'Généré le ' + new Date().toLocaleString('fr-FR'), { i: true, color: '#55625e' });
    put('A5', 'Indicateur', { b: true, bg: '#f2ece3' });
    put('B5', 'Colonne', { b: true, bg: '#f2ece3' });
    put('C5', 'Valeur', { b: true, bg: '#f2ece3' });
    put('D5', 'Formule', { b: true, bg: '#f2ece3' });
    let r = 6;
    table.cols.slice(0, 6).forEach((col) => {
      const L = E.indexToCol(col.c);
      const rows = [
        ['Somme', '=SOMME(' + L + table.dataStart + ':' + L + rc.r2 + ')', { fmt: 'currency' }],
        ['Moyenne', '=MOYENNE(' + L + table.dataStart + ':' + L + rc.r2 + ')', { fmt: 'currency' }],
        ['Minimum', '=MIN(' + L + table.dataStart + ':' + L + rc.r2 + ')', { fmt: 'currency' }],
        ['Maximum', '=MAX(' + L + table.dataStart + ':' + L + rc.r2 + ')', { fmt: 'currency' }],
        ['Nombre de valeurs', '=NB(' + L + table.dataStart + ':' + L + rc.r2 + ')', { fmt: 'number', dec: 0 }]
      ];
      rows.forEach((row) => {
        put('A' + r, row[0]); put('B' + r, col.header);
        put('C' + r, row[1], Object.assign({ b: true }, row[2] || {}));
        put('D' + r, "='" + source.name + "'!" + row[1].slice(1), { i: true, color: '#55625e' });
        r++;
      });
      r++;
    });
    put('A' + (r + 1), 'Note : les cellules de la colonne C contiennent des formules réelles. Si une formule entre crochets ne peut pas être calculée (référence à une autre feuille), Elen Sheets affiche #NOM?.', { i: true, color: '#55625e' });
    sheet.colW = { 1: 190, 2: 190, 3: 150, 4: 320 };
    mutate(() => {
      doc.sheets.push(sheet);
      doc.active = sheet.id;
      sel = { r: 1, c: 1, ar: 1, ac: 1 };
    }, 'Rapport automatique');
    rebuildAll();
    toast('Feuille « Rapport » créée');
  }

  const COMMANDS = {
    'undo': undo, 'redo': redo,
    'bold': () => toggleStyle('b'), 'italic': () => toggleStyle('i'), 'underline': () => toggleStyle('u'), 'border': () => toggleStyle('bd'),
    'align-left': () => setStyleProp('align', (s) => (s.align === 'left' ? undefined : 'left')),
    'align-center': () => setStyleProp('align', (s) => (s.align === 'center' ? undefined : 'center')),
    'align-right': () => setStyleProp('align', (s) => (s.align === 'right' ? undefined : 'right')),
    'dec-inc': () => changeDecimals(1), 'dec-dec': () => changeDecimals(-1), 'clear-format': clearFormat,
    'add-rows': () => { mutate(() => { activeSheet().rows = Math.min(2000, activeSheet().rows + 20); }, 'Ajout de lignes'); rebuildGrid(); refresh(); },
    'add-cols': () => { mutate(() => { activeSheet().cols = Math.min(120, activeSheet().cols + 5); }, 'Ajout de colonnes'); rebuildGrid(); refresh(); },
    'insert-row-above': () => { mutate(() => { const sh = activeSheet(); sh.rows = Math.min(2000, sh.rows + 1); shiftRows(sh, sel.r, 1); }, 'Insertion de ligne'); rebuildGrid(); refresh(); },
    'insert-row-below': () => { mutate(() => { const sh = activeSheet(); sh.rows = Math.min(2000, sh.rows + 1); shiftRows(sh, sel.r + 1, 1); }, 'Insertion de ligne'); rebuildGrid(); refresh(); },
    'delete-row': () => { mutate(() => { const sh = activeSheet(); shiftRows(sh, sel.r, -1); }, 'Suppression de ligne'); rebuildGrid(); refresh(); },
    'insert-col-left': () => { mutate(() => { const sh = activeSheet(); sh.cols = Math.min(120, sh.cols + 1); shiftCols(sh, sel.c, 1); }, 'Insertion de colonne'); rebuildGrid(); refresh(); },
    'insert-col-right': () => { mutate(() => { const sh = activeSheet(); sh.cols = Math.min(120, sh.cols + 1); shiftCols(sh, sel.c + 1, 1); }, 'Insertion de colonne'); rebuildGrid(); refresh(); },
    'delete-col': () => { mutate(() => { const sh = activeSheet(); shiftCols(sh, sel.c, -1); }, 'Suppression de colonne'); rebuildGrid(); refresh(); },
    'merge-toggle': toggleMerge,
    'chart-bar': () => insertChart('bar'), 'chart-line': () => insertChart('line'), 'chart-pie': () => insertChart('pie'), 'chart-area': () => insertChart('area'), 'chart-kpi': () => insertChart('kpi'),
    'chart-png': exportChartPng,
    'chart-delete': () => { if (!activeChartId) return toast('Cliquez d’abord sur un graphique.'); deleteChart(activeChartId); },
    'autosum': autosum,
    'fn-moyenne': () => insertFunction('MOYENNE('), 'fn-max': () => insertFunction('MAX('), 'fn-min': () => insertFunction('MIN('),
    'fn-count': () => insertFunction('NB('), 'fn-if': () => insertFunction('SI('), 'fn-sumif': () => insertFunction('SOMME.SI('),
    'fn-countif': () => insertFunction('NB.SI('), 'fn-xlookup': () => insertFunction('RECHERCHEX('), 'fn-forecast': () => insertFunction('PREVISION('),
    'explain-formula': explainSelectedFormula,
    'sort-asc': () => sortSelection('asc'), 'sort-desc': () => sortSelection('desc'),
    'find': openFind, 'filter': openFilterModal,
    'clear-filter': () => { mutate(() => { activeSheet().filter = null; }, 'Effacer le filtre'); toast('Filtre retiré'); },
    'remove-duplicates': removeDuplicates,
    'history': showHistory,
    'theme': toggleTheme,
    'gridlines': () => { mutate(() => { const sh = activeSheet(); sh.gridlines = sh.gridlines === false; }, 'Quadrillage'); grid.classList.toggle('no-gridlines', activeSheet().gridlines === false); },
    'auto-width': autoWidth,
    'zoom-in': () => { zoom = Math.min(125, zoom + (zoom === 90 ? 10 : 10)); applyZoomClass(); if (editing) positionEditor(); },
    'zoom-out': () => { zoom = Math.max(80, zoom - 10); applyZoomClass(); if (editing) positionEditor(); },
    'print': () => window.print(),
    'condformat': openConditionalModal,
    'clear-rules': () => { mutate(() => { activeSheet().rules = []; }, 'Effacer les règles'); toast('Règles de mise en forme effacées'); },
    'clean-spaces': cleanSpaces, 'round-amounts': roundAmounts, 'auto-report': autoReport,
    'toggle-ai': toggleAi,
    'fullscreen': () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('Plein écran indisponible')); },
    'ai-template': () => openAiTemplateModal(),
    'ai-formula': () => openAiFor('Crée une formule pour calculer les bénéfices'),
    'ai-chart': () => openAiFor('Génère un graphique'),
    'ai-clean': () => openAiFor('Nettoie mes données'),
    'ai-automation': () => openAiFor('Crée une automatisation qui colore les valeurs négatives')
  };
  function showHistory() {
    const rows = historyLog.slice(0, 30);
    const body = rows.length
      ? '<div class="activity-list">' + rows.map((h) => '<div class="activity-item"><span class="dot"></span><span>' + esc(h.label) + '</span><time>' + esc(relTime(h.at)) + '</time></div>').join('') + '</div><p class="hint">Les 80 dernières actions sont annulables avec Ctrl+Z. L’historique est conservé pendant la session.</p>'
      : '<p>Aucune modification depuis l’ouverture de ce classeur.</p>';
    openModal({ title: 'Historique des modifications', body, actions: [{ label: 'Fermer', primary: true, onClick: ({ close }) => close() }] });
  }

  // ============================================================
  //  Recherche dans la feuille
  // ============================================================
  let findMatches = [];
  let findIndex = 0;
  function openFind() {
    const bar = $('#findBar');
    if (!bar) return;
    bar.hidden = false;
    const input = $('#findInput');
    input.focus(); input.select();
    doFind(input.value);
  }
  function closeFind() {
    const bar = $('#findBar');
    if (bar) bar.hidden = true;
    grid.querySelectorAll('.found').forEach((td) => td.classList.remove('found'));
    findMatches = [];
  }
  function doFind(q) {
    grid.querySelectorAll('.found').forEach((td) => td.classList.remove('found'));
    findMatches = [];
    q = String(q || '').trim().toLowerCase();
    if (q) {
      const sheet = activeSheet();
      for (const ref in sheet.cells) {
        const cell = sheet.cells[ref];
        if (!cell) continue;
        const raw = cell.v == null ? '' : String(cell.v);
        const shown = E.formatValue(evaluator.get(ref), cell.s || {});
        if (raw.toLowerCase().includes(q) || String(shown).toLowerCase().includes(q)) findMatches.push(ref);
      }
      findMatches.sort((a, b) => { const ra = E.refToRC(a), rb = E.refToRC(b); return ra.r - rb.r || ra.c - rb.c; });
      findMatches.forEach((ref) => { const td = cellEls.get(ref); if (td) td.classList.add('found'); });
    }
    findIndex = 0;
    $('#findCount').textContent = findMatches.length ? '1/' + findMatches.length : '0';
    if (findMatches.length) gotoFind(0);
  }
  function gotoFind(i) {
    if (!findMatches.length) return;
    findIndex = (i + findMatches.length) % findMatches.length;
    const rc = E.refToRC(findMatches[findIndex]);
    if (rc) setSel(rc.r, rc.c);
    $('#findCount').textContent = (findIndex + 1) + '/' + findMatches.length;
  }
  $('#findInput').addEventListener('input', (e) => doFind(e.target.value));
  $('#findInput').addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); gotoFind(findIndex + (e.shiftKey ? -1 : 1)); }
    else if (e.key === 'Escape') closeFind();
  });
  $('#findPrev').addEventListener('click', () => gotoFind(findIndex - 1));
  $('#findNext').addEventListener('click', () => gotoFind(findIndex + 1));
  $('#findClose').addEventListener('click', closeFind);

  // ============================================================
  //  Elen AI — panneau
  // ============================================================
  const aiPanel = $('#aiPanel');
  function toggleAi(force) {
    state.aiOpen = force !== undefined ? force : !state.aiOpen;
    aiPanel.hidden = !state.aiOpen;
    if (state.aiOpen) {
      if (!$$('.ai-msg', $('#aiMessages')).length) {
        addAiMessage('bot', '<b>Bonjour, je suis Elen AI.</b><br>Je travaille directement sur votre classeur, même sans Internet. Demandez-moi une analyse, un graphique, un tableau de bord, une prévision ou un modèle.<br><span class="ai-note">Les modifications proposées ne s’appliquent qu’après votre confirmation. Ctrl+Z permet d’annuler.</span>');
      }
      setTimeout(() => { const i = $('#aiInput'); if (i && state.view === 'editor') i.focus(); }, 40);
    }
  }
  function addAiMessage(role, html, actions, note) {
    const box = $('#aiMessages');
    const div = document.createElement('div');
    div.className = 'ai-msg ' + (role === 'user' ? 'user' : 'bot');
    div.innerHTML = html + (note ? '<span class="ai-note">' + esc(note) + '</span>' : '') + (actions && actions.length ? '<div class="ai-actions"></div>' : '');
    if (actions && actions.length) {
      const wrap = div.querySelector('.ai-actions');
      actions.forEach((a) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn ' + (a.primary ? 'btn-primary' : 'btn-ghost'); b.textContent = a.label;
        b.addEventListener('click', () => { if (a.onClick) a.onClick(); });
        wrap.appendChild(b);
      });
    }
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    return div;
  }
  function aiContextText() {
    const sheet = activeSheet();
    const ev = E.createEvaluator(sheet);
    const rc = AI.usedBounds(sheet) || { r1: 1, r2: 1, c1: 1, c2: 1 };
    const table = AI.analyzeTable(sheet, ev, rc);
    const parts = ['Classeur : ' + doc.name + ' · Feuille active : ' + sheet.name + ' · Plage utilisée : ' + E.rcToRef(rc.c1, rc.r1) + ':' + E.rcToRef(rc.c2, rc.r2)];
    table.cols.forEach((col) => {
      const st = col.stats;
      parts.push('Colonne ' + col.header + ' : somme=' + st.sum + ', moyenne=' + st.mean + ', min=' + st.min + ', max=' + st.max + ', n=' + st.n);
    });
    const errs = AI.allSheetsErrors(doc);
    parts.push('Erreurs de formule : ' + errs.length);
    return parts.join('\n');
  }
  function ensureAiOpen() { if (!state.aiOpen) toggleAi(true); }
  function openAiFor(prompt) {
    ensureAiOpen();
    runAi(prompt);
  }
  async function runAi(command) {
    command = String(command || '').trim();
    if (!command) return;
    ensureAiOpen();
    addAiMessage('user', esc(command));
    const sheet = activeSheet();
    const ev = E.createEvaluator(sheet);
    const ctx = {
      doc, sheet, ev, sel: Object.assign({}, sel), command: '',
      replaceDoc: (d) => {
        const fresh = normalizeDoc({ name: d.name, active: d.active, sheets: d.sheets });
        doc = fresh;
        docNameEl.value = doc.name;
        sel = { r: 1, c: 1, ar: 1, ac: 1 };
        saveDocLocal(doc);
        rebuildAll();
        saveNow();
      }
    };
    let result;
    try { result = AI.interpret(command, ctx); }
    catch (e) { result = { reply: 'Je n’ai pas pu traiter la demande : ' + esc(e.message), intent: 'erreur' }; }
    if (result.reply === null) {
      // Question libre : IA distante si le serveur est configuré et joignable, sinon aide locale.
      if (settings().remoteAi && state.cloud.online && api.isLoggedIn()) {
        const remoteConfigured = await api.remoteAiStatus();
        if (remoteConfigured) {
          const think = addAiMessage('bot', '<span class="ai-thinking">Elen AI réfléchit…</span>');
          try {
            const reply = await api.askRemoteAi(command, aiContextText());
            think.innerHTML = esc(reply).replace(/\n/g, '<br>') + '<span class="ai-note">Réponse de l’IA distante, à partir des indicateurs calculés localement. Aucune modification appliquée.</span>';
            return;
          } catch (e) {
            think.innerHTML = '<b>IA distante indisponible.</b> ' + esc(e.message || '') + '<br>' + esc(result.help || '');
            return;
          }
        }
      }
      addAiMessage('bot', esc(result.help || 'Je n’ai pas compris la demande.'), null, 'Astuce : en mode connecté avec une clé IA côté serveur, les questions libres sont envoyées à l’IA distante. Les commandes sur le classeur restent traitées localement.');
      return;
    }
    const actions = [];
    if (result.apply) {
      actions.push({
        label: result.label || 'Appliquer', primary: true,
        onClick: () => { applyAiResult(result); }
      });
      actions.push({ label: 'Ignorer', onClick: () => { } });
    }
    addAiMessage('bot', result.reply, actions.length ? actions : null, result.apply ? (result.destructive ? 'Modification destructive : vérifiez le résultat. Elle s’applique après confirmation et s’annule avec Ctrl+Z.' : 'Proposition non appliquée. Cliquez sur « ' + (result.label || 'Appliquer') + ' » pour l’appliquer.') : null);
  }
  function applyAiResult(result) {
    if (editing) commitEdit(false);
    const before = snapshot();
    try {
      result.apply();
      if (snapshot() !== before) {
        undoStack.push(before);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack.length = 0;
      }
      historyLog.unshift({ at: new Date().toISOString(), label: 'Elen AI : ' + (result.intent || 'action') });
      rebuildAll();
      saveNow();
      addAiMessage('bot', 'Action appliquée : <b>' + esc(result.label || 'terminé') + '</b>. Vous pouvez annuler avec Ctrl+Z.', null, 'Action réellement appliquée.');
      toast('Action IA appliquée');
    } catch (e) {
      addAiMessage('bot', 'Échec de l’application : ' + esc(e.message), null, 'Aucune modification appliquée.');
    }
  }
  $('#aiForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#aiInput');
    const v = input.value.trim();
    if (!v) return;
    input.value = '';
    runAi(v);
  });
  $('#aiClose').addEventListener('click', () => toggleAi(false));
  $('#btnAi').addEventListener('click', () => toggleAi());

  function openAiTemplateModal() {
    openModal({
      title: 'AI Template Generator',
      body: '<p>Décrivez le tableau souhaité. Elen AI construit un classeur complet (colonnes, formules, styles, totaux, graphiques).</p>' +
        '<div class="field"><label for="aiTplText">Votre description</label><textarea id="aiTplText" rows="4" placeholder="Ex. : Crée un tableau de gestion des dépenses mensuelles avec catégories, graphiques, totaux et indicateurs de budget."></textarea></div>',
      actions: [
        { label: 'Annuler', onClick: ({ close }) => close() },
        { label: 'Générer', primary: true, onClick: ({ close }) => {
          const text = $('#aiTplText').value.trim();
          if (!text) return;
          const d = T.generateFromText(text);
          close();
          ensureAiOpen();
          addAiMessage('user', esc(text));
          addAiMessage('bot', 'Modèle <b>' + esc(d.name) + '</b> généré avec ' + d.sheets.length + ' feuille(s), formules, styles' + (d.sheets.some((s) => (s.charts || []).length) ? ' et graphiques' : '') + '.', [
            { label: 'Ouvrir ce classeur', primary: true, onClick: () => { const before = snapshot(); doc = normalizeDoc(d); docNameEl.value = doc.name; undoStack.push(before); undoStack.length = Math.min(undoStack.length, MAX_UNDO); sel = { r: 1, c: 1, ar: 1, ac: 1 }; saveDocLocal(doc); rebuildAll(); saveNow(); addActivity('Modèle IA généré', doc.name); toast('Modèle IA chargé'); } },
            { label: 'Ignorer', onClick: () => { } }
          ], 'Le classeur actuel sera remplacé (annulable avec Ctrl+Z).');
        } }
      ]
    });
  }

  // ============================================================
  //  Feuilles
  // ============================================================
  function renderTabs() {
    const wrap = $('#tabs');
    let html = '';
    for (const sheet of doc.sheets) {
      const active = sheet.id === doc.active;
      html += '<div class="tab' + (active ? ' active' : '') + '" role="tab" aria-selected="' + active + '" data-id="' + sheet.id + '" title="Double-cliquez pour renommer">' +
        '<span class="tab-label">' + esc(sheet.name) + '</span>' +
        (doc.sheets.length > 1 ? '<button class="tab-close" type="button" data-close="' + sheet.id + '" title="Supprimer la feuille" aria-label="Supprimer la feuille ' + esc(sheet.name) + '">×</button>' : '') +
        '</div>';
    }
    wrap.innerHTML = html;
  }
  function switchSheet(id) {
    if (id === doc.active) return;
    if (editing) commitEdit(false);
    doc.active = id;
    sel = { r: 1, c: 1, ar: 1, ac: 1 };
    activeChartId = null;
    rebuildAll();
    saveSoon();
  }
  function addSheet() {
    if (editing) commitEdit(false);
    const names = new Set(doc.sheets.map((s) => s.name.toLowerCase()));
    let n = doc.sheets.length + 1;
    while (names.has(('feuille ' + n).toLowerCase())) n++;
    const sheet = newSheet('Feuille ' + n);
    mutate(() => { doc.sheets.push(sheet); doc.active = sheet.id; sel = { r: 1, c: 1, ar: 1, ac: 1 }; activeChartId = null; }, 'Ajout de feuille');
    rebuildAll();
    saveNow();
  }
  function deleteSheet(id) {
    if (doc.sheets.length <= 1) return;
    const sheet = doc.sheets.find((s) => s.id === id);
    if (!sheet) return;
    if (sheet.id === doc.active && editing) commitEdit(false);
    if (!window.confirm('Supprimer la feuille « ' + sheet.name + ' » ?')) return;
    const before = snapshot();
    const idx = doc.sheets.findIndex((s) => s.id === id);
    doc.sheets.splice(idx, 1);
    if (doc.active === id) { doc.active = doc.sheets[Math.min(idx, doc.sheets.length - 1)].id; sel = { r: 1, c: 1, ar: 1, ac: 1 }; }
    undoStack.push(before); if (undoStack.length > MAX_UNDO) undoStack.shift(); redoStack.length = 0;
    rebuildAll(); saveNow();
    toast('Feuille supprimée');
  }
  $('#tabs').addEventListener('click', (e) => {
    const close = e.target.closest('.tab-close');
    if (close) { e.stopPropagation(); deleteSheet(close.dataset.close); return; }
    const tab = e.target.closest('.tab');
    if (tab) switchSheet(tab.dataset.id);
  });
  $('#tabs').addEventListener('dblclick', (e) => {
    const tab = e.target.closest('.tab');
    if (!tab) return;
    const id = tab.dataset.id;
    const sheet = doc.sheets.find((s) => s.id === id);
    const label = tab.querySelector('.tab-label');
    if (!sheet || !label) return;
    const input = document.createElement('input');
    input.type = 'text'; input.className = 'tab-rename'; input.value = sheet.name; input.maxLength = 40;
    label.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = (commit) => {
      if (done) return; done = true;
      const value = input.value.trim().slice(0, 40);
      if (commit && value && value !== sheet.name) { mutate(() => { sheet.name = value; }, 'Renommage de feuille'); renderTabs(); }
      else renderTabs();
    };
    input.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); } });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (ev) => ev.stopPropagation());
    input.addEventListener('dblclick', (ev) => ev.stopPropagation());
  });
  $('#btnAddSheet').addEventListener('click', addSheet);

  // ============================================================
  //  Nouveau / Ouvrir / Exporter / Importer
  // ============================================================
  const hasContent = () => doc.sheets.some((s) => Object.keys(s.cells || {}).length > 0);

  function syncChartsCount() { /* les graphiques sont déjà dans sheet.charts */ }
  function openDoc(newDoc, opts) {
    opts = opts || {};
    if (editing) commitEdit(false);
    if (doc && doc.meta && state.view === 'editor') saveNow();
    doc = normalizeDoc(newDoc, newDoc.meta || {});
    docNameEl.value = doc.name;
    undoStack = []; redoStack = []; historyLog = []; selectedTds = []; activeChartId = null;
    sel = { r: 1, c: 1, ar: 1, ac: 1 };
    saveDocLocal(doc);
    state.view = 'editor';
    homeView.hidden = true; editorView.hidden = false;
    rebuildAll();
    saveNow();
    updateCloudUi();
    addActivity('Classeur ouvert', doc.name);
    if (opts.openAi) toggleAi(true);
    $('.ribbon-tab[data-tab="home"]') && $('.ribbon-tab[data-tab="home"]').click();
    closeFind();
    gridScroll.focus({ preventScroll: true });
  }
  function createFromTemplate(tplId) {
    const d = T.buildTemplate(tplId);
    if (!d) return toast('Modèle introuvable');
    const full = normalizeDoc(d);
    openDoc(full);
    addActivity('Modèle utilisé', (T.getTemplate(tplId) || {}).name || '');
    toast('Modèle chargé');
  }
  function loadNewDoc(kind) {
    if (editing) finishEditing();
    let d;
    if (kind === 'budget') d = T.buildTemplate('budget-mensuel');
    else if (kind === 'devis') d = T.buildTemplate('devis-client');
    else if (kind === 'dashboard') d = T.buildTemplate('tableau-bord-ventes');
    else d = { name: 'Classeur sans titre', sheets: [newSheet('Feuille 1')], active: null };
    if (kind !== 'blank') { openDoc(normalizeDoc(d)); return; }
    doc = normalizeDoc(d);
    docNameEl.value = doc.name;
    undoStack = []; redoStack = []; historyLog = [];
    sel = { r: 1, c: 1, ar: 1, ac: 1 };
    rebuildAll(); saveDocLocal(doc); saveNow();
    toast('Nouveau classeur');
  }

  function downloadBytes(bytes, filename, mime) {
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function exportElen() {
    return { format: 'elen-sheet', version: 1, app: 'Elen Sheets ' + APP_VERSION, exportedAt: new Date().toISOString(), name: doc.name, active: doc.active, sheets: doc.sheets };
  }
  async function deliverFile(bytes, filename, mime, kind) {
    if (window.ElenDesktop.isDesktop()) {
      try {
        const path = await window.ElenDesktop.saveFile(bytes, filename, kind);
        if (path) return { where: 'desktop', path };
        return { where: 'cancelled' };
      } catch (e) {
        // repli : téléchargement WebView
      }
    }
    downloadBytes(bytes, filename, mime);
    return { where: 'download' };
  }
  async function exportXlsxFile() {
    if (editing) commitEdit(false);
    try {
      const bytes = await X.exportXlsx(doc.sheets);
      const r = await deliverFile(bytes, safeFileName(doc.name) + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx');
      if (r.where === 'cancelled') return;
      toast(r.where === 'desktop' ? 'Classeur enregistré en .xlsx' : 'Classeur exporté en .xlsx');
      addActivity('Export .xlsx', doc.name);
      if (doc.meta.remoteId) syncCurrentDoc(false).catch(() => {});
    } catch (err) { console.error(err); toast('Échec de l’export : ' + err.message); }
  }
  async function exportCsvFile() {
    if (editing) commitEdit(false);
    try {
      const sheet = activeSheet();
      const ev = E.createEvaluator(sheet);
      const text = X.exportCsv(sheet, ev);
      const r = await deliverFile(new TextEncoder().encode(text), safeFileName(sheet.name) + '.csv', 'text/csv;charset=utf-8', 'csv');
      if (r.where === 'cancelled') return;
      toast(r.where === 'desktop' ? 'Feuille enregistrée en .csv' : 'Feuille exportée en .csv');
      addActivity('Export .csv', sheet.name);
    } catch (err) { toast('Échec de l’export : ' + err.message); }
  }
  async function exportPdfFile() {
    if (editing) commitEdit(false);
    try {
      const bytes = P.exportPdf({ name: doc.name, sheets: doc.sheets });
      const r = await deliverFile(bytes, safeFileName(doc.name) + '.pdf', 'application/pdf', 'pdf');
      if (r.where === 'cancelled') return;
      toast(r.where === 'desktop' ? 'Document enregistré en .pdf' : 'Document exporté en .pdf');
      addActivity('Export .pdf', doc.name);
    } catch (err) { console.error(err); toast('Échec de l’export PDF : ' + err.message); }
  }
  async function exportElenFile() {
    if (editing) commitEdit(false);
    const bytes = new TextEncoder().encode(JSON.stringify(exportElen(), null, 1));
    const r = await deliverFile(bytes, safeFileName(doc.name) + '.elen', 'application/json', 'elen');
    if (r.where === 'cancelled') return;
    currentFilePath = r.path || null;
    toast(r.where === 'desktop' ? 'Projet Elen enregistré' : 'Projet Elen exporté (.elen)');
    addActivity('Export .elen', doc.name);
  }
  async function importFileBytes(name, buffer) {
    if (editing) finishEditing();
    try {
      if (/\.elen$/i.test(name)) {
        const text = new TextDecoder().decode(buffer);
        const d = JSON.parse(text);
        if (!d || d.format !== 'elen-sheet' || !Array.isArray(d.sheets)) throw new Error('Format .elen invalide');
        openDoc(normalizeDoc({ name: d.name || name.replace(/\.elen$/i, ''), active: d.active, sheets: d.sheets }));
        toast('Projet Elen importé');
        addActivity('Import .elen', name);
      } else if (/\.csv$/i.test(name)) {
        const text = new TextDecoder().decode(buffer);
        const sheet = normalizeSheet(X.sheetFromCsv(text, name.replace(/\.[^.]+$/, '')));
        const before = snapshot();
        const idx = doc.sheets.findIndex((s) => s.id === doc.active);
        doc.sheets[idx] = sheet;
        doc.active = sheet.id;
        sel = { r: 1, c: 1, ar: 1, ac: 1 };
        undoStack.push(before); redoStack.length = 0;
        rebuildAll(); saveNow();
        toast('Fichier CSV importé');
        addActivity('Import .csv', name);
      } else {
        const imported = await X.importXlsx(buffer, name);
        if (!imported.sheets.length) throw new Error('Aucune feuille trouvée');
        openDoc(normalizeDoc({ name: imported.name || name.replace(/\.[^.]+$/, '') || 'Classeur importé', sheets: imported.sheets }));
        toast('Classeur .xlsx importé');
        addActivity('Import .xlsx', name);
      }
    } catch (err) {
      console.error(err);
      toast('Impossible d’ouvrir ce fichier : ' + (err.message || err));
    }
  }
  async function openFromDisk() {
    if (window.ElenDesktop.isDesktop()) {
      try {
        const f = await window.ElenDesktop.openFile('classeur');
        if (!f) return;
        const buf = f.bytes.buffer.slice(f.bytes.byteOffset, f.bytes.byteOffset + f.bytes.byteLength);
        await importFileBytes(f.name, buf);
      } catch (e) { toast('Ouverture impossible : ' + (e.message || e)); }
      return;
    }
    $('#fileOpen').click();
  }
  $('#fileOpen').addEventListener('change', async () => {
    const input = $('#fileOpen');
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (hasContent() && state.view === 'editor' && /\.(xlsx|elen)$/i.test(file.name)) {
      if (!window.confirm('Remplacer le classeur actuel par « ' + file.name + ' » ? Le classeur actuel reste enregistré dans vos documents récents.')) return;
    }
    const buf = await file.arrayBuffer();
    await importFileBytes(file.name, buf);
  });

  // ============================================================
  //  Menus
  // ============================================================
  function closeMenus() {
    $$('.menu').forEach((m) => { m.hidden = true; });
    $$('[aria-haspopup]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  function setupMenus() {
    $$('.menu-wrap').forEach((wrap) => {
      const btn = wrap.querySelector('[aria-haspopup]');
      const menu = wrap.querySelector('.menu');
      if (!btn || !menu) return;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = menu.hidden;
        closeMenus();
        menu.hidden = !willOpen;
        btn.setAttribute('aria-expanded', String(willOpen));
      });
      menu.addEventListener('click', (e) => {
        e.stopPropagation();
        const newItem = e.target.closest('[data-new]');
        if (newItem) { closeMenus(); loadNewDoc(newItem.dataset.new); return; }
        const exportItem = e.target.closest('[data-export]');
        if (exportItem) {
          closeMenus();
          const k = exportItem.dataset.export;
          if (k === 'xlsx') exportXlsxFile();
          else if (k === 'csv') exportCsvFile();
          else if (k === 'pdf') exportPdfFile();
          else if (k === 'elen') exportElenFile();
        }
      });
    });
    document.addEventListener('click', closeMenus);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });
  }
  $('#btnOpen').addEventListener('click', openFromDisk);
  $('#btnSaveDesktop').addEventListener('click', saveFromKeyboard);
  $('#btnHome').addEventListener('click', () => showHome('home'));
  $('#btnTheme').addEventListener('click', toggleTheme);
  $('#btnThemeHome').addEventListener('click', toggleTheme);
  $('#btnCloud').addEventListener('click', () => openCloudModal());
  $('#btnServerHome').addEventListener('click', () => openCloudModal());
  $('#btnAccount').addEventListener('click', () => openCloudModal());

  // ============================================================
  //  Délégation d'événements
  // ============================================================
  document.addEventListener('click', (e) => {
    const cmdEl = e.target.closest('[data-cmd]');
    if (cmdEl && !cmdEl.disabled && state.view === 'editor') {
      const fn = COMMANDS[cmdEl.dataset.cmd];
      if (fn) { fn(); return; }
    }
    const aiPrompt = e.target.closest('[data-ai-prompt]');
    if (aiPrompt) { openAiFor(aiPrompt.dataset.aiPrompt); return; }
    const ribTab = e.target.closest('.ribbon-tab');
    if (ribTab) {
      $$('.ribbon-tab').forEach((b) => b.classList.toggle('is-active', b === ribTab));
      $$('.ribbon-panel').forEach((p) => { p.hidden = p.dataset.panel !== ribTab.dataset.tab; });
      return;
    }
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) { showHome(navBtn.dataset.nav); return; }
    const newDocBtn = e.target.closest('[data-new-doc]');
    if (newDocBtn) { if (state.view === 'home') { openDoc(newBlankDoc()); } else loadNewDoc(newDocBtn.dataset.newDoc); return; }
    if (e.target.closest('[data-new-ai]')) { openDoc(newBlankDoc(), { openAi: true }); openAiTemplateModal(); return; }
    const tplCat = e.target.closest('[data-tpl-cat]');
    if (tplCat) { state.tplCategory = tplCat.dataset.tplCat; renderHome(); return; }
    const useTpl = e.target.closest('[data-use-tpl]');
    if (useTpl) { createFromTemplate(useTpl.dataset.useTpl); return; }
    if (e.target.closest('[data-gen-ai]')) {
      const input = $('#aiTemplateInput');
      const text = input ? input.value.trim() : '';
      if (!text) { toast('Décrivez le tableau souhaité.'); if (input) input.focus(); return; }
      const d = T.generateFromText(text);
      openDoc(normalizeDoc(d));
      addActivity('Modèle IA généré', d.name);
      openAiFor(text);
      return;
    }
    const star = e.target.closest('[data-star]');
    if (star) {
      e.stopPropagation();
      const id = star.dataset.star;
      if (star.closest('[data-doc-card]') && star.closest('[data-doc-card]').querySelector('[data-cloud-open]')) {
        const cd = state.cloud.cloudDocs.find((d) => d.id === id);
        if (cd) { api.updateDocument(id, { name: cd.name }); }
      }
      const idx = libraryIndex(); const entry = idx.find((x) => x.id === id);
      if (entry) {
        entry.favorite = !entry.favorite;
        saveIndex(idx);
        const d = loadDocLocal(id);
        if (d) { d.meta.favorite = entry.favorite; try { localStorage.setItem(LS_DOC_PREFIX + id, JSON.stringify({ name: d.name, active: d.active, sheets: d.sheets, meta: d.meta })); } catch (err) { /* ignore */ } }
        if (doc && doc.meta && doc.meta.id === id) doc.meta.favorite = entry.favorite;
        renderHome();
      }
      return;
    }
    const del = e.target.closest('[data-del-doc]');
    if (del) {
      e.stopPropagation();
      const id = del.dataset.delDoc;
      const entry = libraryIndex().find((x) => x.id === id);
      if (!entry) return;
      if (!window.confirm('Supprimer définitivement « ' + entry.name + ' » de cet appareil ?')) return;
      deleteDocLocal(id);
      addActivity('Document supprimé', entry.name);
      renderHome();
      toast('Document supprimé');
      return;
    }
    const cloudOpen = e.target.closest('[data-cloud-open]');
    if (cloudOpen) {
      e.stopPropagation();
      openCloudDoc(cloudOpen.dataset.cloudOpen);
      return;
    }
    const openLocal = e.target.closest('[data-open-doc]');
    if (openLocal) {
      const d = loadDocLocal(openLocal.dataset.openDoc);
      if (d) { openDoc(d); addActivity('Classeur ouvert', d.name); }
      else toast('Document introuvable sur cet appareil.');
      return;
    }
    const cardClick = e.target.closest('[data-doc-card]');
    if (cardClick && !e.target.closest('button, a, input, [data-star], [data-del-doc]')) {
      const target = cardClick.querySelector('[data-cloud-open]') || cardClick.querySelector('[data-open-doc]');
      if (target) { target.click(); return; }
    }
    if (e.target.closest('[data-cloud-edit]')) { closeModal(); openCloudModal(); return; }
    if (e.target.closest('[data-cloud-sync]')) { syncAllNow(); return; }
  });
  async function openCloudDoc(id) {
    if (!state.cloud.online || !api.isLoggedIn()) return toast('Connectez-vous pour ouvrir un document cloud.');
    try {
      const d = await api.getDocument(id);
      const localMeta = { remoteId: d.id, version: d.version, favorite: !!d.favorite, ownerName: d.ownerName };
      const local = normalizeDoc(d.data, localMeta);
      openDoc(local);
      toast('Document cloud ouvert' + (d.role !== 'owner' ? ' (' + (d.role === 'read' ? 'lecture seule' : 'écriture') + ')' : ''));
      addActivity('Document cloud ouvert', d.name);
    } catch (e) { toast('Ouverture impossible : ' + e.message); }
  }
  async function syncAllNow() {
    if (!api.isLoggedIn()) return openCloudModal();
    if (!state.cloud.online) return toast('Serveur indisponible : synchronisation mise en attente.');
    let sent = 0, ok = 0, fail = 0;
    for (const entry of libraryIndex()) {
      if (!entry.remoteId) continue;
      sent++;
      try {
        const d = loadDocLocal(entry.id);
        if (!d) continue;
        const r = await api.syncDocument(d, false);
        if (r.status === 'conflict') { fail++; continue; }
        d.meta.version = r.remote.version; saveDocLocal(d); ok++;
      } catch (e) { fail++; }
    }
    try { await api.flushQueue(); } catch (e) { /* ignore */ }
    await refreshCloud();
    toast(ok + ' document(s) synchronisé(s)' + (fail ? ' · ' + fail + ' en conflit ou en échec' : ''));
  }

  // ============================================================
  //  Paramètres
  // ============================================================
  function openSettingsModal() {
    const st = settings();
    const p = st.profile || {};
    openModal({
      title: 'Paramètres',
      body: '<div class="field"><label for="setName">Nom affiché</label><input id="setName" type="text" value="' + esc(p.name || '') + '" placeholder="Votre nom"></div>' +
        '<div class="field"><label for="setServer">Adresse du serveur Elen</label><input id="setServer" type="url" value="' + esc(st.serverUrl || '') + '" placeholder="https://mon-serveur.exemple"><span class="hint">Utilisée pour la synchronisation, le partage et l’IA distante. Le mode local reste toujours disponible.</span></div>' +
        '<div class="row-2"><div class="field"><label for="setTimeout">Délai d’attente API (ms)</label><input id="setTimeout" type="number" min="1000" max="30000" step="500" value="' + (st.timeoutMs || 7000) + '"></div>' +
        '<div class="field"><label for="setTheme">Thème</label><select id="setTheme"><option value="light"' + (st.theme !== 'dark' ? ' selected' : '') + '>Clair</option><option value="dark"' + (st.theme === 'dark' ? ' selected' : '') + '>Sombre</option></select></div></div>' +
        '<div class="field"><label><input type="checkbox" id="setAutoSync" ' + (st.autoSync !== false ? 'checked' : '') + ' style="width:auto;height:auto;margin-right:6px">Synchronisation automatique des classeurs liés au cloud</label></div>' +
        '<div class="field"><label><input type="checkbox" id="setRemoteAi" ' + (st.remoteAi !== false ? 'checked' : '') + ' style="width:auto;height:auto;margin-right:6px">Autoriser l’envoi des questions libres à l’IA distante (si configurée sur le serveur)</label></div>' +
        '<p class="hint">Elen Sheets ' + APP_VERSION + ' · ' + (window.ElenDesktop.isDesktop() ? 'Application de bureau (Tauri 2)' : 'Version web / locale') + ' · Données locales stockées dans le navigateur.</p>',
      actions: [
        { label: 'Fermer', onClick: ({ close }) => close() },
        { label: 'Enregistrer', primary: true, onClick: async ({ close }) => {
          const theme = $('#setTheme').value;
          window.ElenApi.saveSettings({
            serverUrl: $('#setServer').value.trim(),
            timeoutMs: Math.max(1000, Math.min(30000, Number($('#setTimeout').value) || 7000)),
            theme, autoSync: $('#setAutoSync').checked, remoteAi: $('#setRemoteAi').checked,
            profile: { name: $('#setName').value.trim(), email: p.email || '' }
          });
          applyTheme(theme);
          close();
          await refreshCloud();
          toast('Paramètres enregistrés');
        } }
      ]
    });
  }

  // ============================================================
  //  Nom du classeur + divers
  // ============================================================
  docNameEl.addEventListener('input', () => {
    doc.name = docNameEl.value.slice(0, 80) || 'Classeur sans titre';
    saveSoon();
  });
  docNameEl.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); docNameEl.blur(); } });
  $('#globalSearch').addEventListener('input', (e) => { state.search = e.target.value; renderHome(); });
  $('#fmtSelect').addEventListener('change', (e) => {
    if (e.target.value === 'custom') openCustomFormatModal();
    else setFormat(e.target.value);
  });
  $('#colorText').addEventListener('input', (e) => setStyleProp('color', e.target.value));
  $('#colorFill').addEventListener('input', (e) => setStyleProp('bg', e.target.value));
  const fontSel = $('#fontFamily');
  if (fontSel) fontSel.addEventListener('change', (e) => setStyleProp('ff', e.target.value || undefined));
  const sizeSel = $('#fontSize');
  if (sizeSel) sizeSel.addEventListener('change', (e) => setStyleProp('fs', e.target.value ? Number(e.target.value) : undefined));
  const chartColor = $('#chartColor');
  if (chartColor) chartColor.addEventListener('input', (e) => {
    const sheet = activeSheet();
    const chart = (sheet.charts || []).find((c) => c.id === activeChartId);
    if (chart) { chart.color = e.target.value; renderCharts(); saveSoon(); }
    else toast('Cliquez sur un graphique pour changer sa couleur.');
  });

  // ============================================================
  //  Démarrage
  // ============================================================
  function init() {
    applyTheme(currentTheme());
    setupMenus();
    $('#savedBadgeHome').hidden = false;
    // Raccourci global : Ctrl+S hors éditeur
    const desktop = window.ElenDesktop.isDesktop();
    $('#btnSaveDesktop').title = desktop ? 'Enregistrer sur l’ordinateur (.elen)' : 'Enregistrer sur cet appareil (Ctrl+S)';
    // Accessibilité : fermer la modale avec Échap
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('#modalBackdrop').hidden) closeModal();
    });
    // Santé du serveur au démarrage (non bloquant) et périodiquement
    refreshCloud();
    setInterval(() => { if (!document.hidden) api.checkHealth(true).then((ok) => { if (ok !== state.cloud.online) refreshCloud(); }); }, 30000);
    window.addEventListener('online', () => refreshCloud());
    window.addEventListener('offline', () => { state.cloud.online = false; updateCloudUi(); });
    window.addEventListener('beforeunload', () => { if (doc && doc.meta) saveNow(); });
    window.addEventListener('resize', () => { if (editing) positionEditor(); });
    showHome('home');
  }
  init();
})();
