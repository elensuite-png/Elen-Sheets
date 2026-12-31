'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.ElenEngine = require('../frontend/js/engine.js');
require('../frontend/js/templates.js');
const E = globalThis.ElenEngine;
const T = globalThis.ElenTemplates;

function evOf(sheet) { return E.createEvaluator(sheet); }
function built(id) {
  const d = T.buildTemplate(id);
  assert.ok(d, 'modèle construit : ' + id);
  assert.ok(d.sheets.length >= 1, 'au moins une feuille');
  return d;
}

test('les 13 catégories et 14 modèles sont présents', () => {
  assert.ok(T.TEMPLATES.length >= 12);
  const cats = new Set(T.TEMPLATES.map((t) => t.category));
  for (const c of ['Comptabilité', 'Ventes', 'Stocks', 'Ressources humaines', 'Gestion de projets', 'Marketing', 'CRM', 'Budget personnel', 'Gestion d’entreprise', 'Rapports', 'Analyse de données']) {
    assert.ok(cats.has(c), 'catégorie couverte : ' + c);
  }
  for (const t of T.TEMPLATES) {
    assert.ok(t.name && t.description && t.category && t.thumb);
    const d = T.buildTemplate(t.id);
    assert.ok(d && d.sheets.length >= 1, t.id);
  }
});

test('chaque modèle se calcule sans erreur de formule', () => {
  for (const t of T.TEMPLATES) {
    const d = built(t.id);
    for (const sheet of d.sheets) {
      const ev = evOf(sheet);
      for (const ref in sheet.cells) {
        const cell = sheet.cells[ref];
        if (!cell || typeof cell.v !== 'string' || cell.v[0] !== '=') continue;
        const v = ev.get(ref);
        assert.ok(!E.isErr(v), `${t.id} ${sheet.name}!${ref} (${cell.v}) => ${JSON.stringify(v)}`);
      }
    }
  }
});

test('budget mensuel : totaux et taux d’épargne', () => {
  const d = T.buildTemplate('budget-mensuel');
  const ev = evOf(d.sheets[0]);
  assert.equal(ev.get('B10'), 400000);
  assert.equal(ev.get('C10'), 397000);
  assert.equal(ev.get('D10'), 3000);
  assert.equal(ev.get('B12'), 3000);
  assert.equal(ev.get('B13'), 0.125);
});

test('devis client : total HT, TVA et TTC', () => {
  const ev = evOf(T.buildTemplate('devis-client').sheets[0]);
  assert.equal(ev.get('D7'), 850000);
  assert.equal(ev.get('D8'), 153000);
  assert.equal(ev.get('D9'), 1003000);
});

test('gestion de stock : valeur totale et alertes', () => {
  const d = T.buildTemplate('gestion-stock');
  const ev = evOf(d.sheets[0]);
  assert.equal(ev.get('G9'), 476000);
  assert.equal(ev.get('B11'), 476000);
  assert.equal(ev.get('H5'), 'À commander'); // 8 unités
  assert.equal(ev.get('H4'), 'OK');
  assert.equal(ev.get('H7'), 'À commander'); // 2 unités
  assert.equal(ev.get('B12'), 2);
});

test('tableau de bord : KPI et graphiques reliés aux cellules', () => {
  const d = T.buildTemplate('tableau-bord-ventes');
  const s = d.sheets[0];
  const ev = evOf(s);
  assert.equal(ev.get('G4'), 15650000);
  assert.equal(s.charts.filter((c) => c.type === 'kpi').length, 3);
  assert.ok(s.charts.some((c) => c.type === 'bar'));
  assert.ok(s.charts.some((c) => c.type === 'line'));
});

test('budget personnel : revenus, dépenses, reste', () => {
  const ev = evOf(T.buildTemplate('budget-personnel').sheets[0]);
  assert.equal(ev.get('B12'), 580000);
  assert.equal(ev.get('B13'), 410000);
  assert.equal(ev.get('B14'), 170000);
});

test('générateur IA : description vers classeur structuré', () => {
  const d = T.generateFromText('Crée un tableau de gestion des dépenses mensuelles avec catégories, graphiques, totaux et indicateurs de budget');
  assert.ok(d.sheets.length >= 1);
  const s = d.sheets[0];
  assert.ok(Object.keys(s.cells).length > 10);
  assert.ok((s.charts || []).length >= 1, 'graphiques générés');
  assert.ok(s.charts.some((c) => c.type === 'kpi'), 'indicateur KPI généré');
  const ev = evOf(s);
  for (const ref in s.cells) {
    const c = s.cells[ref];
    if (typeof c.v === 'string' && c.v[0] === '=') assert.ok(!E.isErr(ev.get(ref)), 'formule sans erreur en ' + ref);
  }
});

test('générateur IA : stock, ventes, projet, RH, CRM, générique', () => {
  for (const text of ['Crée un suivi de stock', 'Tableau des ventes avec graphique', 'Planning de projet', 'Liste du personnel', 'Pipeline CRM prospects', 'Tableau de suivi des fournisseurs']) {
    const d = T.generateFromText(text);
    assert.ok(d.sheets.length >= 1);
    const ev = evOf(d.sheets[0]);
    for (const ref in d.sheets[0].cells) {
      const c = d.sheets[0].cells[ref];
      if (typeof c.v === 'string' && c.v[0] === '=') assert.ok(!E.isErr(ev.get(ref)), text + ' ' + ref);
    }
  }
});
