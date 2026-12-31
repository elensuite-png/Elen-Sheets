'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.ElenEngine = require('../frontend/js/engine.js');
require('../frontend/js/templates.js');
require('../frontend/js/charts.js');
require('../frontend/js/ai.js');
const E = globalThis.ElenEngine;
const T = globalThis.ElenTemplates;
const C = globalThis.ElenCharts;
const AI = globalThis.ElenAI;

function sheetFrom(cells) {
  const c = {};
  for (const k in cells) c[k.toUpperCase()] = { v: String(cells[k]) };
  return { id: 's1', name: 'Feuille', rows: 100, cols: 26, cells: c, colW: {}, rowH: {}, merges: [], charts: [], rules: [] };
}
function ctxOf(doc, sel) {
  const sheet = doc.sheets[0];
  const ev = E.createEvaluator(sheet);
  return {
    doc, sheet, ev, sel: sel || { r: 1, c: 1, ar: 1, ac: 1 },
    replaceDoc: (d) => { doc.name = d.name; doc.sheets = d.sheets; }
  };
}

test('graphiques : parseData sur un tableau avec en-têtes', () => {
  const sheet = sheetFrom({ A3: 'Mois', B3: 'Ventes', A4: 'Janvier', B4: 100, A5: 'Février', B5: 150, A6: 'Mars', B6: 120 });
  const ev = E.createEvaluator(sheet);
  const data = C.parseData(sheet, ev, 'A3:B6');
  assert.deepEqual(data.categories, ['Janvier', 'Février', 'Mars']);
  assert.equal(data.series.length, 1);
  assert.equal(data.series[0].name, 'Ventes');
  assert.deepEqual(data.series[0].values, [100, 150, 120]);
});

test('graphiques : barres, lignes, camembert et aires produisent un SVG valide', () => {
  const sheet = sheetFrom({ A3: 'Mois', B3: 'Ventes', C3: 'Objectif', A4: 'Janvier', B4: 200, C4: 180, A5: 'Février', B5: 260, C5: 230, A6: 'Mars', B6: 210, C6: 250 });
  const ev = E.createEvaluator(sheet);
  const data = C.parseData(sheet, ev, 'A3:C6');
  assert.equal(data.series.length, 2);
  for (const type of ['bar', 'line', 'area', 'pie']) {
    const svg = C.renderSVG({ type, title: 'Test', w: 420, h: 260, color: '#b24e29' }, data, {});
    assert.match(svg, /^<svg /);
    assert.match(svg, /<\/svg>$/);
    assert.match(svg, /<rect|<path|<polyline/);
  }
});

test('graphiques : plage vide ou non numérique signalée', () => {
  const sheet = sheetFrom({ A1: 'texte', A2: 'autre' });
  const ev = E.createEvaluator(sheet);
  const data = C.parseData(sheet, ev, 'A1:A2');
  assert.ok(data.error || data.series.length === 0);
  const svg = C.renderSVG({ type: 'bar', title: 'Vide', w: 300, h: 200 }, data, {});
  assert.match(svg, /Aucune donnée/);
});

test('graphiques : KPI sans SVG (rendu par l’interface)', () => {
  assert.equal(C.renderSVG({ type: 'kpi', title: 'Total', w: 180, h: 90 }, {}, {}), '');
});

test('IA : analyse de vraies données', () => {
  const sheet = sheetFrom({ A3: 'Mois', B3: 'Ventes', A4: 'Janvier', B4: 100, A5: 'Février', B5: 200, A6: 'Mars', B6: 300 });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const r = AI.interpret('Analyse mes ventes', ctxOf(doc));
  assert.equal(r.intent, 'analyse');
  assert.match(r.reply, /600/);
  assert.match(r.reply, /200/);
  assert.match(r.reply, /hausse/i);
});

test('IA : détection d’erreurs réelles', () => {
  const sheet = sheetFrom({ A1: 10, A2: 0, B1: '=A1/A2', B2: '=INCONNUE(1)', B3: '=SOMME(A1:A2)' });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const r = AI.interpret('Trouve les erreurs', ctxOf(doc));
  assert.match(r.reply, /2 erreur/);
  assert.match(r.reply, /#DIV\/0!/);
  assert.match(r.reply, /#NAME\?/);
  const clean = sheetFrom({ A1: 1, B1: '=A1+1' });
  const r2 = AI.interpret('Trouve les erreurs', { doc: { sheets: [clean] }, sheet: clean });
  assert.match(r2.reply, /Aucune erreur/);
});

test('IA : nettoyage (espaces, doublons, lignes vides) avec confirmation', () => {
  const sheet = sheetFrom({ A1: '  Loyer ', B2: '', A3: 'Courses', B3: 5000, A4: 'Courses', B4: 5000, A5: 'Loyer', B5: 1000 });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const ctx = ctxOf(doc);
  const r = AI.interpret('Nettoie mes données', ctx);
  assert.equal(r.intent, 'nettoyage');
  assert.ok(r.apply, 'action proposée');
  assert.match(r.reply, /doublon/i);
  r.apply();
  // Ligne 2 vide supprimée, doublon de « Courses » supprimé : Loyer, Courses, Loyer
  assert.equal(sheet.cells.A1.v, 'Loyer');
  assert.equal(sheet.cells.A2.v, 'Courses');
  assert.equal(sheet.cells.A3.v, 'Loyer');
  assert.equal(sheet.cells.B3.v, '1000');
  assert.equal(sheet.cells.A4, undefined);
});

test('IA : formule de bénéfice calculée ligne par ligne', () => {
  const sheet = sheetFrom({ A3: 'Mois', B3: 'Ventes', C3: 'Coûts', A4: 'Janvier', B4: 500, C4: 300, A5: 'Février', B5: 700, C5: 400 });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const r = AI.interpret('Crée une formule pour calculer les bénéfices', ctxOf(doc));
  assert.equal(r.intent, 'formule');
  assert.ok(r.apply);
  r.apply();
  const ev = E.createEvaluator(sheet);
  assert.equal(sheet.cells.D4.v, '=B4-C4');
  assert.equal(ev.get('D4'), 200);
  assert.equal(ev.get('D5'), 300);
});

test('IA : graphique et tableau de bord réellement ajoutés', () => {
  const sheet = sheetFrom({ A3: 'Mois', B3: 'Ventes', A4: 'Janvier', B4: 100, A5: 'Février', B5: 200, A6: 'Mars', B6: 300 });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const ctx = ctxOf(doc, { r: 3, c: 1, ar: 6, ac: 2 });
  const g = AI.interpret('Génère un graphique', ctx);
  assert.ok(g.apply);
  g.apply();
  assert.equal(sheet.charts.length, 1);
  assert.equal(sheet.charts[0].type, 'bar');
  assert.equal(sheet.charts[0].range, 'A3:B6');
  const d = AI.interpret('Transforme ces données en tableau de bord', ctx);
  assert.ok(d.apply);
  d.apply();
  assert.equal(sheet.charts.length, 5);
  assert.equal(sheet.charts.filter((c) => c.type === 'kpi').length, 3);
});

test('IA : prévision par régression linéaire', () => {
  const sheet = sheetFrom({ A3: 'Mois', B3: 'Ventes', A4: 'Janvier', B4: 100, A5: 'Février', B5: 150, A6: 'Mars', B6: 200, A7: 'Avril', B7: 250 });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const r = AI.interpret('Prévois les ventes du prochain trimestre', ctxOf(doc));
  assert.equal(r.intent, 'prévision');
  assert.match(r.reply, /300/);
  assert.match(r.reply, /350/);
  assert.match(r.reply, /400/);
  assert.ok(r.apply);
  r.apply();
  const ev = E.createEvaluator(sheet);
  // Les lignes de prévision contiennent de vraies formules PREVISION
  const formulas = Object.values(sheet.cells).filter((c) => typeof c.v === 'string' && c.v.startsWith('=PREVISION('));
  assert.equal(formulas.length, 3);
  const vals = [];
  for (const ref in sheet.cells) { const c = sheet.cells[ref]; if (typeof c.v === 'string' && c.v.startsWith('=PREVISION(')) vals.push(Math.round(ev.get(ref))); }
  vals.sort((a, b) => a - b);
  assert.deepEqual(vals, [300, 350, 400]);
});

test('IA : automatisation (mise en forme conditionnelle)', () => {
  const sheet = sheetFrom({ A3: 'Résultat', A4: -50, A5: 20, A6: -10, A7: 80 });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const r = AI.interpret('Crée une automatisation qui colore les valeurs négatives', ctxOf(doc));
  assert.equal(r.intent, 'automatisation');
  assert.ok(r.apply);
  r.apply();
  assert.equal(sheet.rules.length, 1);
  assert.equal(sheet.rules[0].op, 'lt');
  assert.equal(sheet.rules[0].range, 'A4:A7');
});

test('IA : création de modèle et remplacement du classeur', () => {
  const sheet = sheetFrom({ A1: 'x' });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  let replaced = null;
  const ctx = ctxOf(doc);
  ctx.replaceDoc = (d) => { replaced = d; };
  const r = AI.interpret('Crée un tableau de gestion des dépenses mensuelles avec graphiques et indicateurs', ctx);
  assert.equal(r.intent, 'création');
  assert.ok(r.apply);
  r.apply();
  assert.ok(replaced, 'classeur remplacé');
  assert.ok(replaced.sheets[0].charts.length >= 1);
});

test('IA : question libre signalée pour l’IA distante', () => {
  const sheet = sheetFrom({ A1: 'x' });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const r = AI.interpret('Quelle est la meilleure stratégie de vente ?', ctxOf(doc));
  assert.equal(r.intent, 'libre');
  assert.equal(r.reply, null);
  assert.equal(r.remoteEligible, true);
  assert.ok(r.help);
});

test('IA : explication de formule de la cellule sélectionnée', () => {
  const sheet = sheetFrom({ A1: 10, A2: 20, A3: '=SOMME(A1:A2)' });
  const doc = { name: 'Test', sheets: [sheet], active: sheet.id };
  const r = AI.interpret('Explique la formule', ctxOf(doc, { r: 3, c: 1, ar: 3, ac: 1 }));
  assert.match(r.reply, /SOMME/);
  assert.match(r.reply, /30/);
});
