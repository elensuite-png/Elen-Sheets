#!/usr/bin/env node
/* Empaquette le projet ELEN SHEETS dans ELEN-SHEETS-FULL-PROJECT.zip (sans dépendance externe). */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const PREFIX = 'ELEN-SHEETS-FULL-PROJECT';
const OUT = path.join(ROOT, 'ELEN-SHEETS-FULL-PROJECT.zip');

// Dossiers et fichiers exclus (secrets, caches, dépendances régénérables, artefacts).
const EXCLUDE_DIRS = new Set(['node_modules', '.git', 'target', 'gen', 'data', '.cache', 'dist', 'build', '__pycache__', '.tmp', 'tmp']);
const EXCLUDE_FILES = new Set(['.env', '.DS_Store', 'Thumbs.db', 'ELEN-SHEETS-FULL-PROJECT.zip', 'db.json', 'audit.log', 'db.json.tmp']);
const EXCLUDE_PATTERNS = [/\.log$/, /\.broken-\d+$/, /^\.env\.(?!example$)/, /\.pyc$/, /\.zip$/];
const INCLUDE_EMPTY_DIRS = ['backend', 'src-tauri', 'src-tauri/icons', 'assets', 'assets/brand', 'assets/icons', 'scripts', 'tests', 'docs', 'deploy', 'frontend', 'frontend/css', 'frontend/js', 'frontend/img'];

function shouldExclude(rel, name, isDir) {
  if (isDir) return EXCLUDE_DIRS.has(name);
  if (EXCLUDE_FILES.has(name)) return true;
  if (rel === 'backend/data' || rel.startsWith('backend/data/')) return true;
  return EXCLUDE_PATTERNS.some((re) => re.test(name));
}

function collect() {
  const files = [];
  const dirs = new Set();
  function walk(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const rel = path.relative(ROOT, full).split(path.sep).join('/');
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (shouldExclude(rel, name, true)) continue;
        dirs.add(rel);
        walk(full);
      } else if (st.isFile()) {
        if (shouldExclude(rel, name, false)) continue;
        files.push({ rel, full, size: st.size, mtime: st.mtime });
      }
    }
  }
  walk(ROOT);
  for (const d of INCLUDE_EMPTY_DIRS) dirs.add(d);
  return { files, dirs: [...dirs].sort() };
}

// ---------- ZIP (deflate) ----------
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosDateTime(date) {
  const d = date || new Date();
  const time = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
  const day = (((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
  return { time, day };
}

function buildZip(entries, prefix = PREFIX) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(prefix + '/' + e.rel + (e.dir ? '/' : ''), 'utf8');
    const raw = e.dir ? Buffer.alloc(0) : fs.readFileSync(e.full);
    const crc = crc32(raw);
    let method = 0;
    let data = raw;
    if (!e.dir && raw.length > 0) {
      const deflated = zlib.deflateRawSync(raw, { level: 9 });
      if (deflated.length < raw.length) { data = deflated; method = 8; }
    }
    const { time, day } = dosDateTime(e.mtime);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, data);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(0x031e, 4); // version made by (Unix)
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(day, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(e.dir ? 0x10 : 0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    offset += local.length + name.length + data.length;
  }
  let cdSize = 0;
  for (const c of central) cdSize += c.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, ...central, eocd]);
}

function main() {
  const { files, dirs } = collect();
  const dirEntries = dirs.map((d) => ({ rel: d, dir: true, mtime: new Date() }));
  const fileEntries = files.map((f) => ({ rel: f.rel, dir: false, full: f.full, mtime: f.mtime }));
  const all = [...dirEntries, ...fileEntries].sort((a, b) => a.rel.localeCompare(b.rel));
  const zip = buildZip(all);
  fs.writeFileSync(OUT, zip);
  const totalRaw = files.reduce((n, f) => n + f.size, 0);
  console.log('[zip] ' + path.basename(OUT) + ' : ' + files.length + ' fichiers, ' + dirs.length + ' dossiers, ' + (zip.length / 1024).toFixed(1) + ' Ko compressés (' + (totalRaw / 1024).toFixed(1) + ' Ko bruts)');
  return { out: OUT, count: files.length };
}

if (require.main === module) main();
module.exports = { collect, buildZip, EXCLUDE_DIRS, EXCLUDE_FILES };
