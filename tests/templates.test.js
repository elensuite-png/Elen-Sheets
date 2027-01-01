'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.ElenEngine = require('../frontend/js/engine.js');
require('../frontend/js/templates.js');
const E = globalThis.ElenEngine;
const T = globalThis.ElenTemplates;

function assertValidWorkbook(d, label) {
  assert.ok(d && d.name && Array.isArray(d.sheets) && d.sheets.length > 0, label);
  const sheet = d.sheets[0];
  assert.ok(Object.keys(sheet.cells).length > 0, label + ' contient des cellules');
  const ev = E.createEvaluator(sheet);
  for (const [ref, cell] of Object.entries(sheet.cells)) {
    if (typeof cell.v === 'string' && cell.v.startsWith('=')) assert.ok(!E.isErr(ev.get(ref)), label + ' formule ' + ref);
  }
}

test('générateur IA : budget structuré avec totaux et graphiques', () => {
  const d = T.generateFromText('Crée un tableau de gestion des dépenses mensuelles avec catégories, graphiques, totaux et indicateurs de budget');
  assertValidWorkbook(d, 'budget');
  assert.ok(d.sheets[0].charts.length > 0);
});

test('générateur IA : stock, ventes, projet, RH, CRM et demande libre', () => {
  for (const prompt of ['Suivi de stock', 'Tableau des ventes avec graphique', 'Planning de projet', 'Liste du personnel', 'Pipeline CRM prospects', 'Suivi des fournisseurs']) {
    assertValidWorkbook(T.generateFromText(prompt), prompt);
  }
});

test('API publique : pas de catalogue de modèles statiques', () => {
  assert.equal(typeof T.generateFromText, 'function');
  assert.equal('TEMPLATES' in T, false);
  assert.equal('buildTemplate' in T, false);
});
