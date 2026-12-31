/* Elen Sheets — pont Tauri 2 (application de bureau) avec repli navigateur */
(function (global) {
  'use strict';

  function tauri() { return global.__TAURI__ || null; }
  function isDesktop() { return !!(global.__TAURI__ || global.__TAURI_INTERNALS__); }
  function invoke(cmd, args) {
    const t = tauri();
    if (t && t.core && typeof t.core.invoke === 'function') return t.core.invoke(cmd, args || {});
    return Promise.reject(new Error('Tauri indisponible'));
  }

  const filters = {
    classeur: [{ name: 'Classeur Elen', extensions: ['elen', 'xlsx', 'csv'] }],
    xlsx: [{ name: 'Classeur Excel', extensions: ['xlsx'] }],
    csv: [{ name: 'Fichier CSV', extensions: ['csv'] }],
    elen: [{ name: 'Classeur Elen', extensions: ['elen'] }],
    pdf: [{ name: 'Document PDF', extensions: ['pdf'] }]
  };

  // Ouvre un dialogue natif et lit le fichier. Renvoie { name, bytes } ou null.
  async function openFile(kind) {
    const t = tauri();
    if (!t || !t.dialog) return null;
    const path = await t.dialog.open({ multiple: false, directory: false, filters: filters[kind || 'classeur'] || filters.classeur });
    if (!path) return null;
    const p = typeof path === 'string' ? path : path.path || path;
    const bytes = await invoke('read_local_file', { path: p });
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const name = String(p).split(/[\\/]/).pop();
    return { name, bytes: arr, path: p };
  }

  // Enregistre des octets via un dialogue natif. Renvoie le chemin ou null.
  async function saveFile(bytes, defaultName, kind) {
    const t = tauri();
    if (!t || !t.dialog) return null;
    const path = await t.dialog.save({ defaultPath: defaultName, filters: filters[kind || 'xlsx'] || filters.xlsx });
    if (!path) return null;
    const data = Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    await invoke('write_local_file', { path, data });
    return path;
  }

  async function notify(title, body) {
    const t = tauri();
    try {
      if (t && t.notification) {
        let granted = await t.notification.isPermissionGranted();
        if (!granted) granted = (await t.notification.requestPermission()) === 'granted';
        if (granted) { await t.notification.sendNotification({ title, body }); return true; }
        return false;
      }
      if (typeof Notification !== 'undefined') {
        if (Notification.permission === 'granted') { new Notification(title, { body }); return true; }
        if (Notification.permission === 'default') {
          const p = await Notification.requestPermission();
          if (p === 'granted') { new Notification(title, { body }); return true; }
        }
      }
    } catch (e) { /* notification non critique */ }
    return false;
  }

  async function appVersion() {
    if (isDesktop()) {
      try { return await invoke('app_version'); } catch (e) { /* repli */ }
    }
    return null;
  }

  global.ElenDesktop = { isDesktop, invoke, openFile, saveFile, notify, appVersion };
})(typeof window !== 'undefined' ? window : globalThis);
