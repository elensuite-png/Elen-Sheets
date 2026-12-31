'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { collect, buildZip } = require('./package-zip');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'ELEN-SHEETS-UI-REDESIGN.zip');
const allowed = ['frontend/', 'src-tauri/', 'assets/', 'docs/', 'deploy/', 'backend/', 'scripts/', 'tests/'];
const rootFiles = new Set(['README.md', 'LICENSE', 'CHANGELOG.md', 'package.json', '.env.example', '.gitignore']);
const { files, dirs } = collect();
const keep = (rel) => rootFiles.has(rel) || allowed.some((prefix) => rel.startsWith(prefix));
const entries = [
  ...dirs.filter(keep).map((rel) => ({ rel, dir: true, mtime: new Date() })),
  ...files.filter((f) => keep(f.rel)).map((f) => ({ rel: f.rel, dir: false, full: f.full, mtime: f.mtime }))
].sort((a, b) => a.rel.localeCompare(b.rel));
const zip = buildZip(entries, 'ELEN-SHEETS-UI-REDESIGN');
fs.writeFileSync(out, zip);
console.log('[zip] ' + path.basename(out) + ' : ' + entries.filter((e) => !e.dir).length + ' fichiers, ' + (zip.length / 1024).toFixed(1) + ' Ko');
