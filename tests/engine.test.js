'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../frontend/js/engine.js');

function sheetWith(cells) {
  const map = {};
  for (const k in cells) map[k.toUpperCase()] = { v: String(cells[k]) };
  return { cells: map };
}
function val(sheet, ref) {
  const ev = E.createEvaluator(sheet);
  return ev.get(ref);
}
function calc(formula, extra) {
  const cells = Object.assign({ A1: formula }, extra || {});
  return val(sheetWith(cells), 'A1');
}

test('fonctions de base : SOMME, MOYENNE, MIN, MAX, NB, NBVAL', () => {
  const s = sheetWith({ A1: 10, A2: 20, A3: 30, A4: 'texte', A5: '=SOMME(A1:A3)', A6: '=MOYENNE(A1:A3)', A7: '=MIN(A1:A3)', A8: '=MAX(A1:A3)', A9: '=NB(A1:A4)', A10: '=NBVAL(A1:A4)', A11: '=SOMME(A1:A3;5)' });
  assert.equal(val(s, 'A5'), 60);
  assert.equal(val(s, 'A6'), 20);
  assert.equal(val(s, 'A7'), 10);
  assert.equal(val(s, 'A8'), 30);
  assert.equal(val(s, 'A9'), 3);
  assert.equal(val(s, 'A10'), 4);
  assert.equal(val(s, 'A11'), 65);
});

test('noms français et anglais acceptés', () => {
  assert.equal(calc('=SOMME(2;3)'), 5);
  assert.equal(calc('=SUM(2;3)'), 5);
  assert.equal(calc('=MOYENNE(2;4)'), 3);
  assert.equal(calc('=AVERAGE(2;4)'), 3);
  assert.equal(calc('=ARRONDI(2.345;2)'), 2.35);
  assert.equal(calc('=ROUND(2.345;2)'), 2.35);
  assert.equal(calc('=ABS(-7)'), 7);
  assert.equal(calc('=ET(VRAI;1=1)'), true);
  assert.equal(calc('=AND(TRUE;TRUE)'), true);
  assert.equal(calc('=OU(FAUX;1=1)'), true);
  assert.equal(calc('=OR(FALSE;FALSE)'), false);
  assert.equal(calc('=NON(FAUX)'), true);
  assert.equal(calc('=NOT(TRUE)'), false);
});

test('SI, SI.ERREUR et erreurs', () => {
  assert.equal(calc('=SI(2>1;"oui";"non")'), 'oui');
  assert.equal(calc('=IF(2<1;"oui";"non")'), 'non');
  assert.equal(calc('=SI.ERREUR(1/0;"protégé")'), 'protégé');
  assert.deepEqual(calc('=1/0'), { err: '#DIV/0!' });
  assert.deepEqual(calc('=FONCTION_INCONNUE(1)'), { err: '#NAME?' });
  assert.deepEqual(calc('=A1', { A2: 3 }), { err: '#CIRC!' });
  const r1 = sheetWith({ A1: 9, A2: 8, A3: 7, C1: '=VLOOKUP(9;A1:A3;4;FAUX)' });
  assert.deepEqual(val(r1, 'C1'), { err: '#REF!' });
  const r2 = sheetWith({ A1: 1, B1: 'un', A2: 2, B2: 'deux', A3: 3, B3: 'trois', C1: '=VLOOKUP(9;A1:B3;2;FAUX)' });
  assert.deepEqual(val(r2, 'C1'), { err: '#N/A' });
  assert.equal(val(r2, 'C1') && val(r2, 'C1').err, '#N/A');
});

test('détection des références circulaires', () => {
  // A1 contient =A2, A2 contient =A1
  const s = sheetWith({ A1: '=A2', A2: '=A1' });
  assert.deepEqual(val(s, 'A1'), { err: '#CIRC!' });
  // auto-référence
  assert.deepEqual(calc('=A1+1'), { err: '#CIRC!' });
});

test('NB.SI, SOMME.SI, NB.SI.ENS, SOMME.SI.ENS, MOYENNE.SI', () => {
  const s = sheetWith({
    A1: 'Loyer', A2: 'Courses', A3: 'Loyer', A4: 'Loyer',
    B1: 180000, B2: 90000, B3: 20000, B4: 50000,
    C1: '=NB.SI(A1:A4;"Loyer")',
    C2: '=SOMME.SI(A1:A4;"Loyer";B1:B4)',
    C3: '=SOMME.SI(B1:B4;">=50000")',
    C4: '=NB.SI.ENS(A1:A4;"Loyer";B1:B4;">0")',
    C5: '=SOMME.SI.ENS(B1:B4;A1:A4;"Loyer";B1:B4;">=50000")',
    C6: '=COUNTIF(B1:B4;"<100000")',
    C7: '=AVERAGEIF(A1:A4;"Loyer";B1:B4)'
  });
  assert.equal(val(s, 'C1'), 3);
  assert.equal(val(s, 'C2'), 250000);
  assert.equal(val(s, 'C3'), 320000);
  assert.equal(val(s, 'C4'), 3);
  assert.equal(val(s, 'C5'), 230000);
  assert.equal(val(s, 'C6'), 3);
  assert.equal(val(s, 'C7'), 250000 / 3);
});

test('RECHERCHEV, RECHERCHEX, INDEX, EQUIV', () => {
  const s = sheetWith({
    A1: 'Produit', B1: 'Prix', A2: 'Clavier', B2: 15000, A3: 'Souris', B3: 8000, A4: 'Écran', B4: 120000,
    D1: '=RECHERCHEV("Souris";A2:B4;2;FAUX)',
    D2: '=RECHERCHEX("Écran";A2:A4;B2:B4)',
    D3: '=RECHERCHEX("Inconnu";A2:A4;B2:B4;"Absent")',
    D4: '=INDEX(B2:B4;2)',
    D5: '=INDEX(A2:B4;3;2)',
    D6: '=EQUIV("Écran";A2:A4;0)',
    D7: '=INDEX(B2:B4;EQUIV("Clavier";A2:A4;0))',
    D8: '=XLOOKUP("Souris";A2:A4;B2:B4)'
  });
  assert.equal(val(s, 'D1'), 8000);
  assert.equal(val(s, 'D2'), 120000);
  assert.equal(val(s, 'D3'), 'Absent');
  assert.equal(val(s, 'D4'), 8000);
  assert.equal(val(s, 'D5'), 120000);
  assert.equal(val(s, 'D6'), 3);
  assert.equal(val(s, 'D7'), 15000);
  assert.equal(val(s, 'D8'), 8000);
});

test('texte : CONCAT, GAUCHE, DROITE, STXT, MAJUSCULE, SUBSTITUE', () => {
  assert.equal(calc('=CONCAT("Elen";" ";"Sheets")'), 'Elen Sheets');
  assert.equal(calc('=CONCATENER("a";"b")'), 'ab');
  assert.equal(calc('=GAUCHE("Bonjour";3)'), 'Bon');
  assert.equal(calc('=LEFT("Bonjour";4)'), 'Bonj');
  assert.equal(calc('=DROITE("Bonjour";3)'), 'our');
  assert.equal(calc('=RIGHT("Bonjour";2)'), 'ur');
  assert.equal(calc('=STXT("Bonjour";2;3)'), 'onj');
  assert.equal(calc('=MID("Bonjour";4;2)'), 'jo');
  assert.equal(calc('=MAJUSCULE("elen")'), 'ELEN');
  assert.equal(calc('=SUBSTITUE("a-b-c";"-";"_")'), 'a_b_c');
});

test('dates, AUJOURDHUI et MAINTENANT', () => {
  const t = calc('=AUJOURDHUI()');
  assert.equal(typeof t, 'number');
  assert.ok(t > 40000);
  assert.equal(calc('=ANNEE(DATE(2026;12;30))'), 2026);
  assert.equal(calc('=MOIS(DATE(2026;12;30))'), 12);
  assert.equal(calc('=JOUR(DATE(2026;12;30))'), 30);
  assert.equal(calc('=DATE(2026;1;1)-DATE(2025;12;31)'), 1);
  assert.equal(E.formatValue(calc('=DATE(2026;12;30)'), { fmt: 'date' }), '30/12/2026');
});

test('statistiques avancées : PREVISION, PENTE, ORDONNEE.ORIGINE, GRANDE.VALEUR', () => {
  // x = 1..4 (colonne A), y = 11, 13, 15, 17 (colonne B) : y = 2x + 9
  const s = sheetWith({ A1: 1, A2: 2, A3: 3, A4: 4, B1: 11, B2: 13, B3: 15, B4: 17, C1: '=PREVISION(5;B1:B4;A1:A4)', C2: '=PENTE(B1:B4;A1:A4)', C3: '=ORDONNEE.ORIGINE(B1:B4;A1:A4)', C4: '=GRANDE.VALEUR(B1:B4;2)', C5: '=SOMMEPROD(A1:A4;B1:B4)' });
  assert.equal(val(s, 'C1'), 19);
  assert.equal(val(s, 'C2'), 2);
  assert.equal(val(s, 'C3'), 9);
  assert.equal(val(s, 'C4'), 15);
  assert.equal(val(s, 'C5'), 1 * 11 + 2 * 13 + 3 * 15 + 4 * 17);
});

test('références absolues et mélangées', () => {
  const s = sheetWith({ A1: 5, B1: '=$A$1+$A1+A$1', B2: '=$A1' });
  assert.equal(val(s, 'B1'), 15);
  assert.equal(val(s, 'B2'), 5);
  const s2 = sheetWith({ A1: 5, A2: '=$A$1*2', A3: '=A$1+1' });
  assert.equal(val(s2, 'A2'), 10);
  assert.equal(val(s2, 'A3'), 6);
});

test('formules anglaises pour export .xlsx', () => {
  assert.equal(E.toEnglishFormula('SOMME(A1:A3)+MOYENNE(B1;B2)'), 'SUM(A1:A3)+AVERAGE(B1,B2)');
  assert.equal(E.toEnglishFormula('SI(A1>0;"oui";"non")'), 'IF(A1>0,"oui","non")');
  assert.equal(E.toEnglishFormula('RECHERCHEX("x";A1:A3;B1:B3;"absent")'), 'XLOOKUP("x",A1:A3,B1:B3,"absent")');
});

test('formatage : général, nombre, devise FCFA, pourcentage, personnalisé', () => {
  assert.equal(E.formatValue(1234.5, {}), '1234,5');
  assert.equal(E.formatValue(1234.5, { fmt: 'number', dec: 2 }), '1\u202f234,50');
  assert.match(E.formatValue(400000, { fmt: 'currency' }), /400[\s\u202f\u00a0]000 FCFA/);
  assert.equal(E.formatValue(0.125, { fmt: 'percent', dec: 1 }), '12,5 %');
  assert.equal(E.formatValue(12.5, { fmt: 'custom', pattern: '#,##0.0 "kg"' }), '12,5 kg');
  assert.equal(E.formatValue(12.5, { fmt: 'custom', pattern: '0.00" FCFA"' }), '12,50 FCFA');
  assert.equal(E.formatValue(5, { fmt: 'custom', pattern: '0000' }), '0005');
  assert.equal(E.formatValue(0.25, { fmt: 'custom', pattern: '0 %' }), '25 %');
  assert.equal(E.formatValue({ err: '#DIV/0!' }, {}), '#DIV/0!');
});

test('explication de formules', () => {
  const txt = E.explainFormula('=SOMME(B4:B9)');
  assert.match(txt, /Additionne/);
  assert.match(txt, /B4:B9/);
  const txt2 = E.explainFormula('=SI(A1>0;"ok";"non")');
  assert.match(txt2, /condition/i);
  assert.match(E.explainFormula('=1+'), /invalide/i);
});
