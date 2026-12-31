#!/usr/bin/env node
/* Vérification avant livraison : structure, fichiers indispensables, syntaxe JS, configurations. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
let errors = 0;
function ok(msg) { console.log('  OK   ' + msg); }
function bad(msg) { console.log('  ÉCHEC ' + msg); errors++; }
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

console.log('[check] Structure du projet');
const required = [
  'frontend/index.html', 'frontend/css/styles.css', 'frontend/css/workspace.css',
  'frontend/js/engine.js', 'frontend/js/xlsx.js', 'frontend/js/pdf.js', 'frontend/js/templates.js',
  'frontend/js/charts.js', 'frontend/js/ai.js', 'frontend/js/api.js', 'frontend/js/desktop.js', 'frontend/js/app.js',
  'frontend/img/elen-sheets.png',
  'backend/server.js', 'backend/package.json',
  'src-tauri/Cargo.toml', 'src-tauri/build.rs', 'src-tauri/tauri.conf.json', 'src-tauri/src/main.rs', 'src-tauri/src/lib.rs',
  'src-tauri/capabilities/default.json', 'src-tauri/icons/icon.ico', 'src-tauri/icons/32x32.png', 'src-tauri/icons/128x128.png', 'src-tauri/icons/128x128@2x.png', 'src-tauri/icons/icon.png',
  'assets/img/elen-sheets.png', 'assets/brand/elen-sheets.png', 'assets/icons/elen-sheets.png',
  'scripts/check.js', 'scripts/package-zip.js', 'scripts/make-icons.py',
  'scripts/start-dev.sh', 'scripts/start-dev.bat', 'scripts/build-windows.ps1', 'scripts/build-windows.bat',
  'tests/engine.test.js', 'tests/templates.test.js', 'tests/charts-ai.test.js', 'tests/files.test.js', 'tests/backend.test.js', 'tests/frontend-static.test.js',
  'docs/ARCHITECTURE.md', 'docs/INSTALLATION.md', 'docs/COMPILATION-TAURI.md', 'docs/API.md', 'docs/TESTS.md', 'docs/DEPLOIEMENT.md',
  'deploy/render.yaml', 'deploy/Caddyfile.example',
  '.env.example', '.gitignore', 'README.md', 'LICENSE', 'CHANGELOG.md', 'package.json'
];
for (const f of required) { if (exists(f)) ok('présent : ' + f); else bad('manquant : ' + f); }

console.log('[check] Fichiers sensibles exclus');
for (const f of ['.env', 'backend/data/db.json', 'backend/data/audit.log']) { if (exists(f)) bad('ne doit pas être livré : ' + f); else ok('absent : ' + f); }

console.log('[check] Syntaxe JavaScript');
const jsFiles = ['frontend/js/engine.js', 'frontend/js/xlsx.js', 'frontend/js/pdf.js', 'frontend/js/templates.js', 'frontend/js/charts.js', 'frontend/js/ai.js', 'frontend/js/api.js', 'frontend/js/desktop.js', 'frontend/js/app.js', 'backend/server.js', 'scripts/check.js', 'scripts/package-zip.js'].concat(
  fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.js')).map((f) => 'tests/' + f)
);
for (const f of jsFiles) {
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); ok('syntaxe : ' + f); }
  catch (e) { bad('erreur de syntaxe : ' + f + '\n' + (e.stderr ? e.stderr.toString() : '')); }
}

console.log('[check] Configurations JSON');
for (const f of ['package.json', 'backend/package.json', 'src-tauri/tauri.conf.json', 'src-tauri/capabilities/default.json']) {
  try { JSON.parse(read(f)); ok('JSON valide : ' + f); } catch (e) { bad('JSON invalide : ' + f + ' — ' + e.message); }
}
const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
if (conf.productName === 'Elen Sheets' && conf.version === '1.0.0' && conf.identifier === 'com.elensuite.sheets') ok('métadonnées Tauri : Elen Sheets 1.0.0 (com.elensuite.sheets)');
else bad('métadonnées Tauri inattendues');
for (const icon of conf.bundle.icon) { if (exists('src-tauri/' + icon)) ok('icône Tauri : ' + icon); else bad('icône manquante : ' + icon); }
const ico = fs.readFileSync(path.join(ROOT, 'src-tauri/icons/icon.ico'));
if (ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) >= 1) ok('fichier ICO valide (' + ico.readUInt16LE(4) + ' images)');
else bad('fichier ICO invalide');

console.log('[check] Références du frontend');
const html = read('frontend/index.html');
for (const m of html.matchAll(/(?:href|src)="((?:css|js|img)\/[^"]+)"/g)) {
  if (exists('frontend/' + m[1])) ok('ressource : ' + m[1]); else bad('ressource introuvable : ' + m[1]);
}

console.log('[check] Fin — ' + (errors ? errors + ' problème(s) détecté(s)' : 'aucun problème détecté'));
process.exit(errors ? 1 : 0);
