/* Elen Sheets — galerie de modèles professionnels */
(function (global) {
  'use strict';

  const E = global.ElenEngine;
  const uid = () => Math.random().toString(36).slice(2, 10);

  function mkSheet(name) {
    return { id: uid(), name, rows: 100, cols: 26, cells: {}, colW: {}, rowH: {}, merges: [], charts: [], rules: [] };
  }
  const HEAD = { b: true, bg: '#f2ece3', color: '#1b2624' };
  const TITLE = { b: true, fs: 15, bg: '#fbe9dc', color: '#8a3a1c' };
  const TOTAL = { b: true, bg: '#f2ece3' };

  // Construit une feuille à partir d'une description simple.
  function build(spec) {
    const sheet = mkSheet(spec.name);
    const c = sheet.cells;
    const put = (ref, v, s) => {
      if (v === null || v === undefined || v === '') return;
      c[ref] = { v: String(v) };
      if (s) c[ref].s = Object.assign({}, s);
    };
    const headers = spec.headers || [];
    const nCol = Math.max(1, headers.length);
    const startRow = 4;
    put('A1', spec.title || spec.name, TITLE);
    if (spec.subtitle) put('A2', spec.subtitle, { i: true, color: '#55625e' });
    headers.forEach((h, i) => put(E.rcToRef(i + 1, 3), h, Object.assign({}, HEAD, { align: i === 0 ? 'left' : 'center' })));

    const colKind = spec.colFormats || [];
    const styleFor = (ci) => {
      const k = colKind[ci];
      if (k === 'currency') return { fmt: 'currency' };
      if (k === 'number') return { fmt: 'number', dec: 0 };
      if (k === 'percent') return { fmt: 'percent', dec: 1 };
      if (k === 'date') return { fmt: 'date' };
      return null;
    };

    (spec.rows || []).forEach((row, ri) => {
      const r = startRow + ri;
      row.forEach((val, ci) => {
        if (val === null || val === undefined) return;
        let v = val;
        if (typeof val === 'object' && val !== null) v = val.v !== undefined ? val.v : val.formula;
        const s = Object.assign({}, styleFor(ci) || {}, (typeof val === 'object' && val && val.s) || {});
        const ref = E.rcToRef(ci + 1, r);
        put(ref, v, Object.keys(s).length ? s : null);
        if (typeof v === 'string' && /^-?\d+([.,]\d+)?\s*%$/.test(v.trim())) {
          c[ref].s = Object.assign({}, c[ref].s, { fmt: 'percent' });
        }
      });
    });

    let lastRow = startRow + (spec.rows || []).length - 1;
    (spec.totals || []).forEach((t) => {
      lastRow += 1;
      if (lastRow === startRow) lastRow += 0;
      const r = lastRow;
      put('A' + r, t.label, TOTAL);
      headers.forEach((h, ci) => {
        if (ci === 0) return;
        const kind = colKind[ci];
        const from = startRow, to = startRow + (spec.rows || []).length - 1;
        if (t.cols && !t.cols.includes(ci)) return;
        if (!(kind === 'currency' || kind === 'number' || kind === 'percent')) return;
        const fn = t.fn === 'avg' ? (spec.sumNames && spec.sumNames[ci]) || 'MOYENNE' : 'SOMME';
        const s = Object.assign({}, styleFor(ci) || {}, { b: true, bg: '#f2ece3' });
        put(E.rcToRef(ci + 1, r), '=' + fn + '(' + E.rcToRef(ci + 1, from) + ':' + E.rcToRef(ci + 1, to) + ')', s);
      });
    });

    const widths = spec.widths || [];
    for (let ci = 1; ci <= nCol; ci++) sheet.colW[ci] = widths[ci - 1] || (ci === 1 ? 200 : 125);

    if (spec.chart) {
      const ch = spec.chart;
      const chart = {
        id: uid(), type: ch.type || 'bar', title: ch.title || 'Graphique',
        range: ch.range || ('A3:' + E.rcToRef(Math.min(nCol, 2), Math.max(startRow, startRow + (spec.rows || []).length - 1))),
        range2: ch.range2 || null,
        x: ch.x || 30, y: ch.y || 30, w: ch.w || 420, h: ch.h || 260, color: ch.color || '#b24e29'
      };
      sheet.charts.push(chart);
    }
    if (spec.kpi && spec.kpi.length) {
      spec.kpi.forEach((k, i) => {
        sheet.charts.push({
          id: uid(), type: 'kpi', title: k.title, range: k.ref, x: 30 + i * 180, y: 30,
          w: 170, h: 96, color: k.color || '#b24e29'
        });
      });
    }
    if (spec.extra) spec.extra(sheet, put);
    return sheet;
  }

  function doc(name, sheets) {
    const list = Array.isArray(sheets) ? sheets : [sheets];
    return { name, active: list[0].id, sheets: list };
  }

  // ---------- AI Template Generator ----------
  // Génère un classeur structuré à partir d'une description libre (sans réseau).
  function generateFromText(text) {
    const t = String(text || '').toLowerCase();
    const has = (re) => re.test(t);
    const wantsChart = has(/graphi|chart|visuali/);
    const wantsKpi = has(/kpi|indicateur|tableau de bord|dashboard/);
    const wantsTotals = has(/total|somme/);
    const date = new Date();
    const mois = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    const m = date.getMonth();

    if (has(/stock|inventaire|article|produit en stock/)) {
      const s = buildStock(wantsChart, wantsTotals);
      return doc('Stock — ' + mois[m] + ' ' + date.getFullYear(), s);
    }
    if (has(/budget|dépense|depense|financ|compte personnel|épargne|epargne/)) {
      return budgetDoc(has(/personnel|famille|foyer|moi/), wantsChart, wantsKpi, wantsTotals, mois[m], date.getFullYear());
    }
    if (has(/vente|chiffre|commercial|boutique|magasin/)) {
      return salesDoc(wantsChart, wantsKpi, wantsTotals, mois[m], date.getFullYear());
    }
    if (has(/projet|tâche|tache|planning|planning|jalon/)) {
      return projectDoc(wantsChart, wantsTotals);
    }
    if (has(/rh|personnel|employé|employe|salaire|effectif/)) {
      return staffDoc(wantsTotals);
    }
    if (has(/crm|prospect|client|pipeline|vente/)) {
      return crmDoc(wantsChart);
    }
    // Modèle générique structuré selon les mots-clés
    const s = build({
      name: 'Tableau', title: 'Tableau de gestion', subtitle: 'Généré par IA à partir de votre demande',
      headers: ['Élément', 'Catégorie', 'Quantité', 'Prix unitaire', 'Montant', 'Statut'],
      colFormats: [null, null, 'number', 'currency', 'currency', null],
      rows: [
        ['Élément 1', 'Catégorie A', 2, 15000, '=C4*D4', '=SI(E4>0;"Validé";"À vérifier")'],
        ['Élément 2', 'Catégorie B', 5, 8000, '=C5*D5', '=SI(E5>0;"Validé";"À vérifier")'],
        ['Élément 3', 'Catégorie A', 1, 45000, '=C6*D6', '=SI(E6>0;"Validé";"À vérifier")'],
        ['Élément 4', 'Catégorie C', 3, 12000, '=C7*D7', '=SI(E7>0;"Validé";"À vérifier")']
      ],
      totals: [{ label: 'Total', fn: 'sum', cols: [2, 4] }],
      widths: [170, 150, 100, 140, 150, 130],
      chart: wantsChart ? { type: 'bar', title: 'Montant par élément', range: 'A3:B7', range2: 'E3:E7' } : null
    });
    if (wantsKpi) {
      s.cells['H3'] = { v: 'Total général', s: { b: true } };
      s.cells['I3'] = { v: '=SOMME(E4:E7)', s: { b: true, fmt: 'currency' } };
      s.charts.push({ id: uid(), type: 'kpi', title: 'Total général', range: 'I3', x: 24, y: 24, w: 180, h: 96, color: '#b24e29' });
    }
    return doc('Tableau de gestion', s);
  }

  function buildStock(chart, totals) {
    const s = build({
      name: 'Stock', title: 'Gestion de stock', subtitle: 'Généré par IA',
      headers: ['Référence', 'Article', 'Stock initial', 'Entrées', 'Sorties', 'Stock final', 'Valeur', 'Alerte'],
      colFormats: [null, null, 'number', 'number', 'number', 'number', 'currency', null],
      rows: [
        ['ART-01', 'Article 1', 100, 20, 35, '=C4+D4-E4', '=F4*2500', '=SI(F4<10;"À commander";"OK")'],
        ['ART-02', 'Article 2', 50, 0, 12, '=C5+D5-E5', '=F5*6000', '=SI(F5<10;"À commander";"OK")'],
        ['ART-03', 'Article 3', 8, 0, 3, '=C6+D6-E6', '=F6*1500', '=SI(F6<10;"À commander";"OK")'],
        ['ART-04', 'Article 4', 40, 10, 25, '=C7+D7-E7', '=F7*9000', '=SI(F7<10;"À commander";"OK")']
      ],
      totals: totals ? [{ label: 'Total', fn: 'sum', cols: [2, 3, 4, 5, 6] }] : [],
      widths: [110, 180, 105, 90, 90, 105, 130, 140],
      chart: chart ? { type: 'bar', title: 'Valeur du stock', range: 'A3:A7', range2: 'G3:G7', x: 30, y: 30, w: 420, h: 260 } : null
    });
    return s;
  }

  function budgetDoc(personal, chart, kpi, totals, monthName, year) {
    const rows = personal
      ? [
          ['Salaire', 'Revenu', 550000, 550000], ['Location', 'Revenu', 30000, 30000],
          ['Loyer', 'Dépense', 180000, 180000], ['Courses', 'Dépense', 110000, 125000],
          ['Transport', 'Dépense', 45000, 50000], ['Internet', 'Dépense', 35000, 35000], ['Loisirs', 'Dépense', 40000, 52000]
        ]
      : [
          ['Loyer', 'Dépense', 180000, 180000], ['Personnel', 'Dépense', 350000, 365000],
          ['Fournitures', 'Dépense', 60000, 72000], ['Transport', 'Dépense', 45000, 42000],
          ['Énergie', 'Dépense', 30000, 34500], ['Marketing', 'Dépense', 80000, 65000], ['Épargne', 'Dépense', 100000, 100000]
        ];
    const last = 4 + rows.length - 1;
    const s = build({
      name: 'Budget', title: (personal ? 'Budget personnel' : 'Budget de gestion') + ' — ' + monthName + ' ' + year,
      subtitle: 'Prévu contre réel (FCFA) — généré par IA',
      headers: ['Catégorie', 'Type', 'Prévu', 'Réel', 'Écart'],
      colFormats: [null, null, 'currency', 'currency', 'currency'],
      rows: rows.map((r, i) => [r[0], r[1], r[2], r[3], '=C' + (4 + i) + '-D' + (4 + i)]),
      totals: totals ? [{ label: 'Total', fn: 'sum', cols: [2, 3, 4] }] : [],
      widths: [190, 110, 130, 130, 130]
    });
    s.cells['A' + (last + 3)] = { v: 'Écart total (prévu − réel)', s: { b: true } };
    s.cells['B' + (last + 3)] = { v: '=E' + (last + 1), s: { b: true, fmt: 'currency' } };
    if (chart) s.charts.push({ id: uid(), type: 'bar', title: 'Prévu contre réel', range: 'A3:D' + last, x: 24, y: 24, w: 430, h: 260, color: '#b24e29' });
    if (kpi) s.charts.push({ id: uid(), type: 'kpi', title: 'Écart total', range: 'B' + (last + 3), x: 470, y: 24, w: 190, h: 100, color: '#2f6e6a' });
    return doc(personal ? 'Budget personnel' : 'Budget de gestion', s);
  }

  function salesDoc(chart, kpi, totals, monthName, year) {
    const s = build({
      name: 'Ventes', title: 'Tableau des ventes — ' + monthName + ' ' + year,
      subtitle: 'Suivi du chiffre d’affaires par mois — généré par IA',
      headers: ['Mois', 'Ventes', 'Objectif', 'Écart', 'Taux d’atteinte'],
      colFormats: [null, 'currency', 'currency', 'currency', 'percent'],
      rows: [
        ['Janvier', 2100000, 2000000, '=B4-C4', '=B4/C4'],
        ['Février', 2350000, 2200000, '=B5-C5', '=B5/C5'],
        ['Mars', 2600000, 2400000, '=B6-C6', '=B6/C6'],
        ['Avril', 2500000, 2500000, '=B7-C7', '=B7/C7'],
        ['Mai', 2900000, 2600000, '=B8-C8', '=B8/C8'],
        ['Juin', 3200000, 2800000, '=B9-C9', '=B9/C9']
      ],
      totals: totals ? [{ label: 'Total', fn: 'sum', cols: [1, 2, 3] }] : [],
      widths: [130, 150, 150, 150, 145]
    });
    s.cells.F3 = { v: 'Indicateurs', s: { b: true, bg: '#fbe9dc' } };
    s.cells.F4 = { v: 'Ventes totales', s: { b: true } }; s.cells.G4 = { v: '=SOMME(B4:B9)', s: { fmt: 'currency' } };
    s.cells.F5 = { v: 'Ventes moyennes', s: { b: true } }; s.cells.G5 = { v: '=MOYENNE(B4:B9)', s: { fmt: 'currency' } };
    s.colW[6] = 160; s.colW[7] = 150;
    if (chart) s.charts.push({ id: uid(), type: 'bar', title: 'Ventes par mois', range: 'A3:B9', x: 24, y: 24, w: 420, h: 260, color: '#b24e29' });
    if (kpi) {
      s.charts.push({ id: uid(), type: 'kpi', title: 'Ventes totales', range: 'G4', x: 460, y: 24, w: 180, h: 96, color: '#b24e29' });
      s.charts.push({ id: uid(), type: 'kpi', title: 'Ventes moyennes', range: 'G5', x: 460, y: 132, w: 180, h: 96, color: '#2f6e6a' });
    }
    return doc('Ventes ' + monthName + ' ' + year, s);
  }

  function projectDoc(chart, totals) {
    const s = build({
      name: 'Projet', title: 'Planning de projet', subtitle: 'Tâches et avancement — généré par IA',
      headers: ['Tâche', 'Responsable', 'Début', 'Fin', 'Avancement', 'Statut'],
      colFormats: [null, null, 'date', 'date', 'percent', null],
      rows: [
        ['Cadrage', 'Équipe', '=DATE(2026;1;5)', '=DATE(2026;1;9)', 1, '=SI(E4>=1;"Terminé";SI(E4>0;"En cours";"À faire"))'],
        ['Conception', 'Design', '=DATE(2026;1;12)', '=DATE(2026;1;23)', 0.8, '=SI(E5>=1;"Terminé";SI(E5>0;"En cours";"À faire"))'],
        ['Développement', 'Technique', '=DATE(2026;1;26)', '=DATE(2026;2;20)', 0.4, '=SI(E6>=1;"Terminé";SI(E6>0;"En cours";"À faire"))'],
        ['Tests', 'Qualité', '=DATE(2026;2;23)', '=DATE(2026;3;6)', 0, '=SI(E7>=1;"Terminé";SI(E7>0;"En cours";"À faire"))'],
        ['Livraison', 'Équipe', '=DATE(2026;3;9)', '=DATE(2026;3;13)', 0, '=SI(E8>=1;"Terminé";SI(E8>0;"En cours";"À faire"))']
      ],
      widths: [190, 130, 110, 110, 115, 120]
    });
    if (totals) {
      s.cells.A10 = { v: 'Avancement moyen', s: { b: true } };
      s.cells.B10 = { v: '=MOYENNE(E4:E8)', s: { b: true, fmt: 'percent', dec: 1 } };
    }
    if (chart) s.charts.push({ id: uid(), type: 'bar', title: 'Avancement par tâche', range: 'A3:A8', range2: 'E3:E8', x: 24, y: 24, w: 430, h: 260, color: '#2f6e6a' });
    return doc('Planning de projet', s);
  }

  function staffDoc(totals) {
    const s = build({
      name: 'Personnel', title: 'Liste du personnel', subtitle: 'Effectif et masse salariale — généré par IA',
      headers: ['Matricule', 'Nom', 'Poste', 'Service', 'Embauche', 'Salaire brut'],
      colFormats: [null, null, null, null, 'date', 'currency'],
      rows: [
        ['P001', 'Employé 1', 'Comptable', 'Finance', '=DATE(2023;3;15)', 450000],
        ['P002', 'Employé 2', 'Développeur', 'Technique', '=DATE(2024;1;8)', 650000],
        ['P003', 'Employé 3', 'Commercial', 'Ventes', '=DATE(2022;9;1)', 380000],
        ['P004', 'Employé 4', 'Technicien', 'Support', '=DATE(2024;6;20)', 320000]
      ],
      totals: totals ? [{ label: 'Masse salariale', fn: 'sum', cols: [5] }] : [],
      widths: [110, 175, 190, 115, 120, 150]
    });
    return doc('Liste du personnel', s);
  }

  function crmDoc(chart) {
    const s = build({
      name: 'Prospects', title: 'Pipeline commercial', subtitle: 'Prospects et montants — généré par IA',
      headers: ['Entreprise', 'Contact', 'Étape', 'Montant estimé', 'Probabilité', 'Montant pondéré'],
      colFormats: [null, null, null, 'currency', 'percent', 'currency'],
      rows: [
        ['Entreprise A', 'Contact 1', 'Qualifié', 1200000, 0.3, '=D4*E4'],
        ['Entreprise B', 'Contact 2', 'Proposition', 2500000, 0.5, '=D5*E5'],
        ['Entreprise C', 'Contact 3', 'Négociation', 900000, 0.7, '=D6*E6'],
        ['Entreprise D', 'Contact 4', 'Gagné', 1800000, 1, '=D7*E7']
      ],
      widths: [170, 140, 140, 150, 125, 160],
      chart: chart ? { type: 'bar', title: 'Montant estimé', range: 'A3:D7', color: '#2f6e6a' } : null
    });
    s.cells.C9 = { v: 'Pipeline pondéré', s: { b: true, align: 'right' } };
    s.cells.D9 = { v: '=SOMME(F4:F7)', s: { b: true, fmt: 'currency' } };
    return doc('Pipeline commercial', s);
  }

  global.ElenTemplates = { generateFromText, HEAD, TITLE, TOTAL };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.ElenTemplates;
})(typeof window !== 'undefined' ? window : globalThis);
