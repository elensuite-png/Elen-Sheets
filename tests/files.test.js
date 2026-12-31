'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.ElenEngine = require('../frontend/js/engine.js');
const E = globalThis.ElenEngine;
const X = require('../frontend/js/xlsx.js');
const P = require('../frontend/js/pdf.js');

const enc = new TextEncoder();
const dec = new TextDecoder();

test('ZIP : écriture et lecture compressées (deflate)', async () => {
  const bytes = await X.zipWrite([
    { name: 'hello.txt', data: 'Bonjour Elen Sheets ' + 'x'.repeat(200) },
    { name: 'dossier/data.xml', data: '<a>éàü</a>' }
  ]);
  assert.equal(bytes[0], 0x50); assert.equal(bytes[1], 0x4b);
  const files = await X.zipRead(bytes.buffer);
  assert.equal(dec.decode(files.get('hello.txt')), 'Bonjour Elen Sheets ' + 'x'.repeat(200));
  assert.equal(dec.decode(files.get('dossier/data.xml')), '<a>éàü</a>');
});

test('XLSX : export contient les parties OOXML et des formules anglaises', async () => {
  const sheet = {
    id: 's1', name: 'Budget', rows: 50, cols: 10,
    cells: {
      A1: { v: 'Loyer', s: { b: true } }, B1: { v: '180000', s: { fmt: 'currency' } },
      A2: { v: 'Courses' }, B2: { v: '90000' },
      A3: { v: 'Total', s: { b: true } }, B3: { v: '=SOMME(B1:B2)', s: { b: true, fmt: 'currency' } }
    },
    colW: { 1: 200 }, charts: [], merges: [], rules: []
  };
  const bytes = await X.exportXlsx([sheet]);
  assert.equal(bytes[0], 0x50); assert.equal(bytes[1], 0x4b);
  const files = await X.zipRead(bytes.buffer);
  for (const part of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) {
    assert.ok(files.has(part), 'partie présente : ' + part);
  }
  const sheetXml = dec.decode(files.get('xl/worksheets/sheet1.xml'));
  assert.match(sheetXml, /<f>SUM\(B1:B2\)<\/f>/);
  assert.match(sheetXml, /<v>270000<\/v>/);
  assert.match(sheetXml, /t="inlineStr"/);
  const wb = dec.decode(files.get('xl/workbook.xml'));
  assert.match(wb, /<sheet name="Budget"/);
});

test('CSV : export et import aller-retour', () => {
  const sheet = {
    id: 's', name: 'F', cells: { A1: { v: 'Nom' }, B1: { v: 'Montant' }, A2: { v: 'Loyer' }, B2: { v: '1000' }, A3: { v: 'Dîner, "spécial"' } }
  };
  const ev = E.createEvaluator(sheet);
  const csv = X.exportCsv(sheet, ev);
  // Séparateur point-virgule (convention française) + BOM UTF-8
  assert.match(csv, /Nom;Montant/);
  assert.match(csv, /"Dîner, ""spécial"""/);
  const back = X.sheetFromCsv(csv, 'Retour');
  assert.equal(back.cells.A1.v, 'Nom');
  assert.equal(back.cells.A3.v, 'Dîner, "spécial"');
  assert.equal(back.cells.B2.v, '1000');
});

test('PDF : fichier valide, pagination et contenu', () => {
  const sheet = {
    id: 's', name: 'Ventes', cells: { A1: { v: 'Produit' }, B1: { v: 'Montant' }, A2: { v: 'Clavier' }, B2: { v: '15000', s: { fmt: 'currency' } } }
  };
  const pdf = P.exportPdf({ name: 'Test PDF', sheets: [sheet] });
  const text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /%%EOF\s*$/);
  assert.match(text, /\/Type \/Catalog/);
  assert.match(text, /\/Type \/Pages/);
  assert.match(text, /\(Test PDF - Ventes\)/);
  assert.match(text, /Clavier/);
  assert.match(text, /startxref/);
  // xref pointe vers le bon décalage
  const m = /startxref\s+(\d+)/.exec(text);
  assert.ok(m);
  assert.equal(text.slice(Number(m[1]), Number(m[1]) + 4), 'xref');
  // longueur de flux cohérente
  const len = /\/Length (\d+) >>\s*stream\n/.exec(text);
  assert.ok(len && Number(len[1]) > 50);
});

test('PDF : pagination sur plusieurs pages', () => {
  const cells = {};
  for (let r = 1; r <= 80; r++) cells['A' + r] = { v: 'Ligne ' + r };
  const pdf = P.exportPdf({ name: 'Long', sheets: [{ id: 's', name: 'Feuille', cells }] });
  const text = Buffer.from(pdf).toString('latin1');
  const count = (text.match(/\/Type \/Page\b/g) || []).length;
  assert.ok(count >= 2, 'plusieurs pages : ' + count);
  assert.match(text, /Page 1 \/ /);
});
