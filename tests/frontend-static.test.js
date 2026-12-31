'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'frontend/index.html'), 'utf8');

test('dashboard : les actions rapides utilisent les fonctions existantes', () => {
  const app = fs.readFileSync(path.join(root, 'frontend/js/app.js'), 'utf8');
  for (const action of ['blank', 'ai', 'import']) assert.ok(app.includes("action === '" + action + "'"));
  assert.ok(!app.includes('ElenTemplates'));
  assert.ok(!app.includes('generateFromText'));
  assert.ok(!app.includes('templateGrid'));
});

test('index.html : ressources référencées présentes et scripts dans le bon ordre', () => {
  const refs = [...html.matchAll(/(?:href|src)="((?:css|js|img)\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 8);
  for (const r of refs) assert.ok(fs.existsSync(path.join(root, 'frontend', r)), 'ressource présente : ' + r);
  const scripts = [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ['js/engine.js', 'js/xlsx.js', 'js/pdf.js', 'js/charts.js', 'js/ai.js', 'js/api.js', 'js/desktop.js', 'js/app.js']);
});

test('index.html : éléments clés de l’interface présents', () => {
  for (const id of ['homeView', 'editorView', 'btnNewWorkbook', 'globalSearch', 'homeContent', 'docName', 'grid', 'formulaInput', 'nameBox', 'chartLayer', 'aiPanel', 'aiForm', 'findBar', 'modalBackdrop', 'toast', 'ribbon', 'fileOpen', 'exportMenu', 'tabs', 'btnAi']) {
    assert.ok(html.includes('id="' + id + '"'), 'élément #' + id);
  }
  for (const tab of ['Accueil', 'Insertion', 'Formules', 'Données', 'Mise en page', 'Graphiques', 'Automatisation', 'Affichage']) {
    assert.ok(html.includes('>' + tab + '</button>'), 'onglet du ruban : ' + tab);
  }
  assert.match(html, /class="toolbar"[\s\S]*?id="btnAi"[\s\S]*?Ouvrir l’IA/);
  assert.ok(!html.includes('data-nav="ai"'), 'IA accessible depuis la barre d’outils');
  assert.ok(!html.includes('data-tab="ai"'), 'pas d’onglet IA séparé');
  assert.match(html, /data-nav="settings"/);
  assert.ok(!html.includes('Elen AI'), 'nom IA retiré');
  const app = fs.readFileSync(path.join(root, 'frontend/js/app.js'), 'utf8');
  assert.ok(app.includes('Enregistré localement'));
  assert.ok(app.includes('À synchroniser'));
  assert.ok(app.includes('Synchronisé'));
  assert.ok(html.includes('data-nav="settings"'), 'navigation paramètres');
  for (const exp of ['data-export="xlsx"', 'data-export="csv"', 'data-export="pdf"', 'data-export="elen"']) {
    assert.ok(html.includes(exp), 'export : ' + exp);
  }
});

test('fichiers de configuration Tauri cohérents', () => {
  const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
  assert.equal(conf.productName, 'Elen Sheets');
  assert.equal(conf.identifier, 'com.elensuite.sheets');
  assert.equal(conf.version, '1.0.0');
  assert.equal(conf.app.withGlobalTauri, true);
  assert.ok(conf.build.frontendDist.includes('frontend'));
  assert.ok(conf.bundle.icon.length >= 3);
  for (const icon of conf.bundle.icon) assert.ok(fs.existsSync(path.join(root, 'src-tauri', icon)), 'icône présente : ' + icon);
  assert.ok(fs.existsSync(path.join(root, 'src-tauri/capabilities/default.json')));
  const cap = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/capabilities/default.json'), 'utf8'));
  assert.ok(cap.permissions.includes('core:default'));
  assert.ok(cap.permissions.some((p) => p.startsWith('dialog:')));
  const cargo = fs.readFileSync(path.join(root, 'src-tauri/Cargo.toml'), 'utf8');
  assert.match(cargo, /tauri = \{ version = "2"/);
  assert.match(cargo, /tauri-plugin-dialog/);
  const rust = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');
  assert.match(rust, /read_local_file/);
  assert.match(rust, /write_local_file/);
  assert.match(rust, /tauri::generate_handler/);
  const main = fs.readFileSync(path.join(root, 'src-tauri/src/main.rs'), 'utf8');
  assert.match(main, /run\(\)/);
});

test('aucun fichier .env réel ni secret dans les sources', () => {
  const banned = ['.env'];
  const walk = (dir, out) => {
    for (const name of fs.readdirSync(dir)) {
      if (['.git', 'node_modules', 'target', 'data'].includes(name)) continue;
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) walk(p, out); else out.push(p);
    }
  };
  const files = [];
  walk(root, files);
  for (const f of files) {
    assert.ok(!banned.includes(path.basename(f)), 'fichier .env trouvé : ' + f);
    if (/\.(js|json|md|rs|toml|html|sh|ps1|bat|example)$/.test(f) && fs.statSync(f).size < 500000) {
      const text = fs.readFileSync(f, 'utf8');
      assert.ok(!/sk-[A-Za-z0-9]{20,}/.test(text), 'clé d’API suspecte dans ' + f);
      assert.ok(!/ghp_[A-Za-z0-9]{20,}/.test(text), 'jeton GitHub suspect dans ' + f);
    }
  }
  assert.ok(fs.existsSync(path.join(root, '.env.example')));
});

test('frontend : pas de dépendance CDN externe (fonctionne hors ligne)', () => {
  assert.ok(!/https?:\/\/(cdn|unpkg|fonts\.googleapis|cdnjs)/.test(html));
  for (const f of ['frontend/js/app.js', 'frontend/js/ai.js', 'frontend/js/charts.js', 'frontend/css/styles.css']) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/https?:\/\/(cdn|unpkg|cdnjs)/.test(text), 'pas de CDN dans ' + f);
  }
});

test('interface sans modèles préfabriqués ni images distantes', () => {
  assert.ok(!fs.existsSync(path.join(root, 'frontend/js/templates.js')));
  assert.ok(!fs.existsSync(path.join(root, 'tests/templates.test.js')));
  assert.ok(!html.includes('Modèles'));
  assert.ok(!/https?:\/\/[^"'\s]+\.(?:png|jpe?g|webp|gif)(?:\?[^"'\s]*)?/i.test(html));
  assert.ok(html.includes('icons.svg#house'));
  const sprite = fs.readFileSync(path.join(root, 'frontend/icons.svg'), 'utf8');
  for (const name of ['house', 'clock-3', 'star', 'folder', 'users', 'activity', 'settings-2', 'sparkles', 'file-spreadsheet']) {
    assert.ok(sprite.includes('id="' + name + '"'), 'icône Lucide locale : ' + name);
  }
  assert.ok(fs.existsSync(path.join(root, 'frontend/icons/LICENSE.txt')));
});
