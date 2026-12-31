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

  // ---------- Modèles ----------
  const TEMPLATES = [
    {
      id: 'budget-mensuel', name: 'Budget mensuel', category: 'Budget personnel', color: '#b24e29',
      description: 'Suivez vos dépenses par catégorie et comparez le prévu au réel.',
      build: () => {
        const s = build({
          name: 'Budget', title: 'Budget mensuel — Janvier', subtitle: 'Prévu contre réel, en FCFA',
          headers: ['Catégorie', 'Prévu', 'Réel', 'Écart'],
          colFormats: [null, 'currency', 'currency', 'currency'],
          rows: [
            ['Loyer', 180000, 180000, '=B4-C4'],
            ['Courses', 90000, 96500, '=B5-C5'],
            ['Transport', 35000, 32000, '=B6-C6'],
            ['Internet', 25000, 25000, '=B7-C7'],
            ['Électricité', 20000, 23500, '=B8-C8'],
            ['Épargne', 50000, 40000, '=B9-C9']
          ],
          totals: [{ label: 'Total', fn: 'sum' }],
          widths: [240, 130, 130, 130]
        });
        const c = s.cells;
        c.A12 = { v: 'Reste à vivre (prévu − réel)', s: { b: true } };
        c.B12 = { v: '=B10-C10', s: { b: true, fmt: 'currency' } };
        c.A13 = { v: 'Taux d’épargne prévu', s: { b: true } };
        c.B13 = { v: '=B9/B10', s: { b: true, fmt: 'percent' } };
        return doc('Budget mensuel', s);
      },
      thumb: { type: 'bars', bars: [70, 40, 85, 55, 60] }
    },
    {
      id: 'devis-client', name: 'Devis client', category: 'Ventes', color: '#2f6e6a',
      description: 'Devis détaillé avec quantités, TVA 18 % et total TTC.',
      build: () => {
        const s = build({
          name: 'Devis', title: 'Devis — Application de gestion', subtitle: 'Valable 30 jours',
          headers: ['Désignation', 'Qté', 'Prix unitaire', 'Montant'],
          colFormats: [null, 'number', 'currency', 'currency'],
          rows: [
            ['Conception', 1, 250000, '=B4*C4'],
            ['Développement', 1, 450000, '=B5*C5'],
            ['Formation', 2, 75000, '=B6*C6']
          ],
          widths: [220, 70, 140, 150]
        });
        const c = s.cells;
        c.C7 = { v: 'Total HT', s: { b: true, align: 'right' } };
        c.D7 = { v: '=SOMME(D4:D6)', s: { b: true, fmt: 'currency' } };
        c.C8 = { v: 'TVA 18 %', s: { align: 'right' } };
        c.D8 = { v: '=D7*0.18', s: { fmt: 'currency' } };
        c.C9 = { v: 'Total TTC', s: { b: true, align: 'right' } };
        c.D9 = { v: '=D7+D8', s: { b: true, fmt: 'currency', bg: '#fbe9dc' } };
        return doc('Devis client', s);
      },
      thumb: { type: 'table', rows: 4 }
    },
    {
      id: 'facture', name: 'Facture', category: 'Comptabilité', color: '#8a3a1c',
      description: 'Facture avec échéance, remise et TVA.',
      build: () => {
        const s = build({
          name: 'Facture', title: 'Facture N° 2026-001', subtitle: 'Échéance : 30 jours',
          headers: ['Article', 'Qté', 'Prix unitaire', 'Montant'],
          colFormats: [null, 'number', 'currency', 'currency'],
          rows: [
            ['Abonnement Elen Suite (1 an)', 5, 60000, '=B4*C4'],
            ['Installation et paramétrage', 1, 100000, '=B5*C5'],
            ['Support prioritaire', 2, 25000, '=B6*C6']
          ],
          widths: [250, 70, 140, 150]
        });
        const c = s.cells;
        c.C8 = { v: 'Sous-total', s: { align: 'right' } }; c.D8 = { v: '=SOMME(D4:D6)', s: { fmt: 'currency' } };
        c.C9 = { v: 'TVA 18 %', s: { align: 'right' } }; c.D9 = { v: '=D8*0.18', s: { fmt: 'currency' } };
        c.C10 = { v: 'Total à payer', s: { b: true, align: 'right' } }; c.D10 = { v: '=D8+D9', s: { b: true, fmt: 'currency', bg: '#fbe9dc' } };
        return doc('Facture', s);
      },
      thumb: { type: 'doc', color: '#8a3a1c' }
    },
    {
      id: 'suivi-ventes', name: 'Suivi des ventes', category: 'Ventes', color: '#2f6e6a',
      description: 'Ventes par produit, marge et graphique automatique.',
      build: () => doc('Suivi des ventes', build({
        name: 'Ventes', title: 'Suivi des ventes — Trimestre', subtitle: 'Montants en FCFA',
        headers: ['Produit', 'Quantité', 'Prix unitaire', 'Chiffre d’affaires', 'Coût', 'Marge'],
        colFormats: [null, 'number', 'currency', 'currency', 'currency', 'currency'],
        rows: [
          ['Elen Sheets', 42, 15000, '=B4*C4', 180000, '=D4-E4'],
          ['Elen Docs', 30, 12000, '=B5*C5', 120000, '=D5-E5'],
          ['Elen Compta', 18, 25000, '=B6*C6', 150000, '=D6-E6'],
          ['Formation', 12, 50000, '=B7*C7', 180000, '=D7-E7'],
          ['Support', 25, 10000, '=B8*C8', 75000, '=D8-E8']
        ],
        totals: [{ label: 'Total', fn: 'sum' }],
        widths: [170, 95, 130, 150, 130, 130],
        chart: { type: 'bar', title: 'Chiffre d’affaires par produit', range: 'A3:D8', color: '#2f6e6a' }
      })),
      thumb: { type: 'bars', bars: [55, 70, 45, 80, 62], color: '#2f6e6a' }
    },
    {
      id: 'gestion-stock', name: 'Gestion de stock', category: 'Stocks', color: '#2f6e6a',
      description: 'Entrées, sorties, stock disponible et alerte de réapprovisionnement.',
      build: () => {
        const s = build({
          name: 'Stock', title: 'Gestion de stock', subtitle: 'Seuil d’alerte : 10 unités',
          headers: ['Référence', 'Article', 'Stock initial', 'Entrées', 'Sorties', 'Stock final', 'Valeur', 'Alerte'],
          colFormats: [null, null, 'number', 'number', 'number', 'number', 'currency', null],
          rows: [
            ['ART-01', 'Ramette A4', 120, 50, 95, '=C4+D4-E4', '=F4*3500', '=SI(F4<10;"À commander";"OK")'],
            ['ART-02', 'Cartouche encre', 18, 10, 20, '=C5+D5-E5', '=F5*12000', '=SI(F5<10;"À commander";"OK")'],
            ['ART-03', 'Cahier 200 pages', 80, 0, 35, '=C6+D6-E6', '=F6*900', '=SI(F6<10;"À commander";"OK")'],
            ['ART-04', 'Stylo bille', 6, 0, 4, '=C7+D7-E7', '=F7*250', '=SI(F7<10;"À commander";"OK")'],
            ['ART-05', 'Agrafeuse', 15, 5, 3, '=C8+D8-E8', '=F8*4500', '=SI(F8<10;"À commander";"OK")']
          ],
          totals: [{ label: 'Total', fn: 'sum', cols: [2, 3, 4, 5, 6] }],
          widths: [110, 180, 110, 90, 90, 105, 130, 140],
          chart: { type: 'bar', title: 'Valeur du stock', range: 'A3:A8', range2: 'G3:G8', color: '#2f6e6a' }
        });
        const c = s.cells;
        c.A11 = { v: 'Valeur totale du stock', s: { b: true } };
        c.B11 = { v: '=SOMME(G4:G8)', s: { b: true, fmt: 'currency' } };
        c.A12 = { v: 'Articles à commander', s: { b: true } };
        c.B12 = { v: '=NB.SI(H4:H8;"À commander")', s: { b: true, fmt: 'number', dec: 0 } };
        return doc('Gestion de stock', s);
      },
      thumb: { type: 'table', rows: 5, color: '#2f6e6a' }
    },
    {
      id: 'liste-personnel', name: 'Liste du personnel', category: 'Ressources humaines', color: '#b24e29',
      description: 'Effectif, postes, salaires et masse salariale.',
      build: () => doc('Liste du personnel', build({
        name: 'Personnel', title: 'Liste du personnel', subtitle: 'Effectif au 1er janvier',
        headers: ['Matricule', 'Nom', 'Poste', 'Service', 'Embauche', 'Salaire brut'],
        colFormats: [null, null, null, null, 'date', 'currency'],
        rows: [
          ['P001', 'Awa Diallo', 'Comptable', 'Finance', '=DATE(2023;3;15)', 450000],
          ['P002', 'Jean Mba', 'Développeur', 'Technique', '=DATE(2024;1;8)', 650000],
          ['P003', 'Sonia Ondo', 'Chargée de clientèle', 'Ventes', '=DATE(2022;9;1)', 380000],
          ['P004', 'Paul Nguema', 'Technicien', 'Support', '=DATE(2024;6;20)', 320000],
          ['P005', 'Claire Eyang', 'Assistante RH', 'RH', '=DATE(2025;2;3)', 350000]
        ],
        totals: [{ label: 'Masse salariale', fn: 'sum', cols: [5] }],
        widths: [105, 170, 190, 110, 120, 140]
      })),
      thumb: { type: 'table', rows: 4 }
    },
    {
      id: 'planning-projet', name: 'Planning de projet', category: 'Gestion de projets', color: '#2f6e6a',
      description: 'Tâches, responsables, dates, avancement et statut.',
      build: () => {
        const s = build({
          name: 'Planning', title: 'Planning de projet — Application Elen', subtitle: 'Échéances et avancement',
          headers: ['Tâche', 'Responsable', 'Début', 'Fin', 'Avancement', 'Statut'],
          colFormats: [null, null, 'date', 'date', 'percent', null],
          rows: [
            ['Cadrage du besoin', 'Sonia', '=DATE(2026;1;5)', '=DATE(2026;1;9)', '1', '=SI(E4>=1;"Terminé";SI(E4>0;"En cours";"À faire"))'],
            ['Maquettes', 'Jean', '=DATE(2026;1;12)', '=DATE(2026;1;23)', '0,75', '=SI(E5>=1;"Terminé";SI(E5>0;"En cours";"À faire"))'],
            ['Développement', 'Jean', '=DATE(2026;1;26)', '=DATE(2026;2;20)', '0,4', '=SI(E6>=1;"Terminé";SI(E6>0;"En cours";"À faire"))'],
            ['Tests et recette', 'Paul', '=DATE(2026;2;23)', '=DATE(2026;3;6)', '0', '=SI(E7>=1;"Terminé";SI(E7>0;"En cours";"À faire"))'],
            ['Mise en production', 'Awa', '=DATE(2026;3;9)', '=DATE(2026;3;13)', '0', '=SI(E8>=1;"Terminé";SI(E8>0;"En cours";"À faire"))']
          ],
          widths: [190, 130, 110, 110, 115, 120],
          extra: (sh) => { sh.cells.F4.s = { align: 'center' }; }
        });
        s.cells.A10 = { v: 'Avancement global', s: { b: true } };
        s.cells.B10 = { v: '=MOYENNE(E4:E8)', s: { b: true, fmt: 'percent', dec: 1 } };
        s.cells.A11 = { v: 'Tâches terminées', s: { b: true } };
        s.cells.B11 = { v: '=NB.SI(F4:F8;"Terminé")', s: { b: true, fmt: 'number', dec: 0 } };
        s.cells.F4.s = undefined;
        return doc('Planning de projet', s);
      },
      thumb: { type: 'timeline', color: '#2f6e6a' }
    },
    {
      id: 'campagne-marketing', name: 'Campagne marketing', category: 'Marketing', color: '#b24e29',
      description: 'Canaux, budget, dépenses, coût par contact et taux de conversion.',
      build: () => {
        const s = build({
          name: 'Campagne', title: 'Campagne marketing — Lancement Elen', subtitle: 'Suivi des canaux',
          headers: ['Canal', 'Budget', 'Dépensé', 'Contacts', 'Conversions', 'Coût par contact', 'Taux de conversion'],
          colFormats: [null, 'currency', 'currency', 'number', 'number', 'currency', 'percent'],
          rows: [
            ['Réseaux sociaux', 300000, 280000, 4200, 168, '=C4/D4', '=E4/D4'],
            ['Radio locale', 250000, 250000, 1800, 54, '=C5/D5', '=E5/D5'],
            ['Affichage', 180000, 150000, 900, 18, '=C6/D6', '=E6/D6'],
            ['Emailing', 60000, 55000, 1500, 120, '=C7/D7', '=E7/D7'],
            ['Partenariats', 150000, 140000, 1100, 66, '=C8/D8', '=E8/D8']
          ],
          totals: [{ label: 'Total', fn: 'sum', cols: [1, 2, 3, 4] }],
          widths: [160, 120, 120, 100, 115, 140, 150],
          chart: { type: 'pie', title: 'Budget par canal', range: 'A3:B8', color: '#b24e29' }
        });
        s.cells.F9 = { v: '=C9/D9', s: { b: true, fmt: 'currency' } };
        s.cells.G9 = { v: '=E9/D9', s: { b: true, fmt: 'percent', dec: 2 } };
        return doc('Campagne marketing', s);
      },
      thumb: { type: 'donut', color: '#b24e29' }
    },
    {
      id: 'suivi-prospects', name: 'Suivi des prospects', category: 'CRM', color: '#2f6e6a',
      description: 'Pipeline commercial : étapes, montants potentiels et prochaine action.',
      build: () => {
        const s = build({
          name: 'Prospects', title: 'Pipeline commercial', subtitle: 'Prospects et opportunités',
          headers: ['Entreprise', 'Contact', 'Étape', 'Montant estimé', 'Probabilité', 'Montant pondéré', 'Prochaine action'],
          colFormats: [null, null, null, 'currency', 'percent', 'currency', null],
          rows: [
            ['Société Kivu', 'Awa Diallo', 'Qualifié', 1200000, 0.3, '=D4*E4', '=AUJOURDHUI()+3'],
            ['Groupe Ogooué', 'Jean Mba', 'Proposition', 2500000, 0.5, '=D5*E5', '=AUJOURDHUI()+5'],
            ['PME Libreville', 'Sonia Ondo', 'Négociation', 900000, 0.7, '=D6*E6', '=AUJOURDHUI()+2'],
            ['Cabinet Nzeng', 'Paul Nguema', 'Qualifié', 600000, 0.2, '=D7*E7', '=AUJOURDHUI()+7'],
            ['Ecole Horizon', 'Claire Eyang', 'Gagné', 1800000, 1, '=D8*E8', '=AUJOURDHUI()']
          ],
          widths: [160, 140, 130, 140, 120, 155, 150],
          chart: { type: 'bar', title: 'Montant estimé par entreprise', range: 'A3:D8', color: '#2f6e6a' }
        });
        s.cells.C10 = { v: 'Pipeline pondéré', s: { b: true, align: 'right' } };
        s.cells.D10 = { v: '=SOMME(F4:F8)', s: { b: true, fmt: 'currency' } };
        return doc('Suivi des prospects', s);
      },
      thumb: { type: 'funnel', color: '#2f6e6a' }
    },
    {
      id: 'budget-personnel', name: 'Budget personnel', category: 'Budget personnel', color: '#b24e29',
      description: 'Revenus, dépenses fixes et variables, épargne restante.',
      build: () => {
        const s = build({
          name: 'Mon budget', title: 'Budget personnel — Mensuel', subtitle: 'Revenus et dépenses en FCFA',
          headers: ['Poste', 'Type', 'Montant'],
          colFormats: [null, null, 'currency'],
          rows: [
            ['Salaire', 'Revenu', 550000],
            ['Location parking', 'Revenu', 30000],
            ['Loyer', 'Dépense', 180000],
            ['Courses', 'Dépense', 110000],
            ['Transport', 'Dépense', 45000],
            ['Téléphone et internet', 'Dépense', 35000],
            ['Loisirs', 'Dépense', 40000]
          ],
          totals: [{ label: 'Total', fn: 'sum', cols: [2] }],
          widths: [210, 120, 140]
        });
        s.cells.A12 = { v: 'Revenus', s: { b: true } }; s.cells.B12 = { v: '=SOMME.SI(B4:B10;"Revenu";C4:C10)', s: { b: true, fmt: 'currency' } };
        s.cells.A13 = { v: 'Dépenses', s: { b: true } }; s.cells.B13 = { v: '=SOMME.SI(B4:B10;"Dépense";C4:C10)', s: { b: true, fmt: 'currency' } };
        s.cells.A14 = { v: 'Reste disponible', s: { b: true } }; s.cells.B14 = { v: '=B12-B13', s: { b: true, fmt: 'currency', bg: '#fbe9dc' } };
        s.cells.A15 = { v: 'Taux d’épargne', s: { b: true } }; s.cells.B15 = { v: '=B14/B12', s: { b: true, fmt: 'percent', dec: 1 } };
        return doc('Budget personnel', s);
      },
      thumb: { type: 'bars', bars: [80, 45, 65, 30, 50] }
    },
    {
      id: 'tresorerie', name: 'Suivi de trésorerie', category: 'Gestion d’entreprise', color: '#2f6e6a',
      description: 'Encaissements, décaissements et solde mensuel cumulé.',
      build: () => {
        const s = build({
          name: 'Trésorerie', title: 'Suivi de trésorerie', subtitle: 'Solde de départ : 1 500 000 FCFA',
          headers: ['Mois', 'Encaissements', 'Décaissements', 'Flux net', 'Solde'],
          colFormats: [null, 'currency', 'currency', 'currency', 'currency'],
          rows: [
            ['Janvier', 900000, 650000, '=B4-C4', '=1500000+D4'],
            ['Février', 750000, 700000, '=B5-C5', '=E4+D5'],
            ['Mars', 1100000, 820000, '=B6-C6', '=E5+D6'],
            ['Avril', 950000, 780000, '=B7-C7', '=E6+D7'],
            ['Mai', 1250000, 900000, '=B8-C8', '=E7+D8'],
            ['Juin', 1400000, 950000, '=B9-C9', '=E8+D9']
          ],
          totals: [{ label: 'Total', fn: 'sum', cols: [1, 2, 3] }],
          widths: [130, 150, 150, 130, 160]
        });
        s.cells.A11 = { v: 'Solde final', s: { b: true } };
        s.cells.B11 = { v: '=E9', s: { b: true, fmt: 'currency', bg: '#fbe9dc' } };
        const row = 13;
        s.cells['A' + row] = { v: 'Graphique : évolution du solde', s: { i: true, color: '#55625e' } };
        s.charts.push({ id: uid(), type: 'line', title: 'Évolution du solde', range: 'A3:A9', range2: 'E3:E9', x: 30, y: 30, w: 460, h: 260, color: '#2f6e6a' });
        return doc('Suivi de trésorerie', s);
      },
      thumb: { type: 'line', color: '#2f6e6a' }
    },
    {
      id: 'journal-comptable', name: 'Journal comptable', category: 'Comptabilité', color: '#8a3a1c',
      description: 'Écritures simples : débit, crédit et contrôle de l’équilibre.',
      build: () => {
        const s = build({
          name: 'Journal', title: 'Journal comptable — Janvier', subtitle: 'Débit et crédit en FCFA',
          headers: ['Date', 'Compte', 'Libellé', 'Débit', 'Crédit'],
          colFormats: ['date', null, null, 'currency', 'currency'],
          rows: [
            ['=DATE(2026;1;2)', '512 Banque', 'Solde d’ouverture', 1500000, 0],
            ['=DATE(2026;1;5)', '401 Fournisseurs', 'Achat fournitures', 85000, 0],
            ['=DATE(2026;1;5)', '512 Banque', 'Règlement fournitures', 0, 85000],
            ['=DATE(2026;1;10)', '512 Banque', 'Encaissement client', 450000, 0],
            ['=DATE(2026;1;10)', '706 Prestations', 'Vente de services', 0, 450000],
            ['=DATE(2026;1;20)', '641 Charges', 'Salaires', 320000, 0],
            ['=DATE(2026;1;20)', '512 Banque', 'Paiement salaires', 0, 320000]
          ],
          totals: [{ label: 'Total', fn: 'sum', cols: [3, 4] }],
          widths: [110, 150, 220, 130, 130]
        });
        s.cells.C12 = { v: 'Contrôle d’équilibre', s: { b: true, align: 'right' } };
        s.cells.D12 = { v: '=D11-E11', s: { b: true, fmt: 'currency' } };
        return doc('Journal comptable', s);
      },
      thumb: { type: 'table', rows: 5, color: '#8a3a1c' }
    },
    {
      id: 'tableau-bord-ventes', name: 'Tableau de bord des ventes', category: 'Analyse de données', color: '#b24e29',
      description: 'Indicateurs clés et graphiques reliés aux données réelles.',
      build: () => {
        const s = build({
          name: 'Données', title: 'Ventes mensuelles 2026', subtitle: 'Chiffre d’affaires par mois (FCFA)',
          headers: ['Mois', 'Chiffre d’affaires', 'Objectif', 'Écart'],
          colFormats: [null, 'currency', 'currency', 'currency'],
          rows: [
            ['Janvier', 2100000, 2000000, '=B4-C4'],
            ['Février', 2350000, 2200000, '=B5-C5'],
            ['Mars', 2600000, 2400000, '=B6-C6'],
            ['Avril', 2500000, 2500000, '=B7-C7'],
            ['Mai', 2900000, 2600000, '=B8-C8'],
            ['Juin', 3200000, 2800000, '=B9-C9']
          ],
          totals: [{ label: 'Total', fn: 'sum', cols: [1, 2, 3] }],
          widths: [130, 170, 150, 150]
        });
        const c = s.cells;
        c.F3 = { v: 'Indicateurs', s: { b: true, bg: '#fbe9dc' } };
        c.F4 = { v: 'CA total', s: { b: true } }; c.G4 = { v: '=SOMME(B4:B9)', s: { b: true, fmt: 'currency' } };
        c.F5 = { v: 'CA moyen', s: { b: true } }; c.G5 = { v: '=MOYENNE(B4:B9)', s: { fmt: 'currency' } };
        c.F6 = { v: 'Meilleur mois', s: { b: true } }; c.G6 = { v: '=MAX(B4:B9)', s: { fmt: 'currency' } };
        c.F7 = { v: 'Objectif atteint', s: { b: true } }; c.G7 = { v: '=NB.SI(D4:D9;">=0")&" / 6 mois"', s: {} };
        s.colW[6] = 160; s.colW[7] = 150;
        s.charts = [
          { id: uid(), type: 'kpi', title: 'CA total', range: 'G4', x: 24, y: 24, w: 175, h: 96, color: '#b24e29' },
          { id: uid(), type: 'kpi', title: 'CA moyen / mois', range: 'G5', x: 212, y: 24, w: 175, h: 96, color: '#2f6e6a' },
          { id: uid(), type: 'kpi', title: 'Meilleur mois', range: 'G6', x: 400, y: 24, w: 175, h: 96, color: '#8a3a1c' },
          { id: uid(), type: 'bar', title: 'Chiffre d’affaires par mois', range: 'A3:B9', x: 24, y: 136, w: 420, h: 250, color: '#b24e29' },
          { id: uid(), type: 'line', title: 'CA contre objectif', range: 'A3:C9', x: 458, y: 136, w: 400, h: 250, color: '#2f6e6a' }
        ];
        return doc('Tableau de bord des ventes', s);
      },
      thumb: { type: 'dashboard', color: '#b24e29' }
    },
    {
      id: 'analyse-couts', name: 'Analyse des coûts', category: 'Rapports', color: '#2f6e6a',
      description: 'Structure des coûts, part de chaque poste et total.',
      build: () => {
        const s = build({
          name: 'Coûts', title: 'Analyse des coûts — Trimestre', subtitle: 'Répartition des charges',
          headers: ['Poste de coût', 'Montant', 'Part'],
          colFormats: [null, 'currency', 'percent'],
          rows: [
            ['Matières premières', 1250000, '=B4/$B$9'],
            ['Main-d’œuvre', 950000, '=B5/$B$9'],
            ['Logistique', 420000, '=B6/$B$9'],
            ['Énergie', 210000, '=B7/$B$9'],
            ['Autres charges', 170000, '=B8/$B$9']
          ],
          totals: [{ label: 'Total des coûts', fn: 'sum', cols: [1] }],
          widths: [220, 150, 120],
          chart: { type: 'pie', title: 'Répartition des coûts', range: 'A3:B8', color: '#2f6e6a' }
        });
        s.cells.C9 = { v: '=SOMME(C4:C8)', s: { b: true, fmt: 'percent', dec: 0, bg: '#f2ece3' } };
        return doc('Analyse des coûts', s);
      },
      thumb: { type: 'donut', color: '#2f6e6a' }
    },
    {
      id: 'rapport-activite', name: 'Rapport d’activité', category: 'Rapports', color: '#8a3a1c',
      description: 'Synthèse mensuelle : ventes, charges et résultat.',
      build: () => {
        const s = build({
          name: 'Rapport', title: 'Rapport d’activité — Semestre', subtitle: 'Synthèse financière en FCFA',
          headers: ['Mois', 'Ventes', 'Charges', 'Résultat', 'Marge'],
          colFormats: [null, 'currency', 'currency', 'currency', 'percent'],
          rows: [
            ['Janvier', 2100000, 1600000, '=B4-C4', '=D4/B4'],
            ['Février', 2350000, 1750000, '=B5-C5', '=D5/B5'],
            ['Mars', 2600000, 1900000, '=B6-C6', '=D6/B6'],
            ['Avril', 2500000, 1850000, '=B7-C7', '=D7/B7'],
            ['Mai', 2900000, 2050000, '=B8-C8', '=D8/B8'],
            ['Juin', 3200000, 2200000, '=B9-C9', '=D9/B9']
          ],
          totals: [{ label: 'Total', fn: 'sum', cols: [1, 2, 3] }],
          widths: [130, 150, 150, 150, 120]
        });
        s.cells.E10 = { v: '=D10/B10', s: { b: true, fmt: 'percent', dec: 1, bg: '#f2ece3' } };
        s.cells.A12 = { v: 'Commentaire', s: { b: true } };
        s.cells.B12 = { v: 'Marge moyenne', s: {} };
        s.cells.C12 = { v: '=MOYENNE(E4:E9)', s: { fmt: 'percent', dec: 1 } };
        return doc('Rapport d’activité', s);
      },
      thumb: { type: 'line', color: '#8a3a1c' }
    }
  ];

  const CATEGORIES = ['Tous', 'Finance', 'Comptabilité', 'Gestion commerciale', 'Ventes', 'Stocks', 'Ressources humaines', 'Gestion de projets', 'Marketing', 'CRM', 'Budget personnel', 'Gestion d’entreprise', 'Rapports', 'Analyse de données'];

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
      name: 'Tableau', title: 'Tableau de gestion', subtitle: 'Généré par Elen AI à partir de votre demande',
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
      name: 'Stock', title: 'Gestion de stock', subtitle: 'Généré par Elen AI',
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
      subtitle: 'Prévu contre réel (FCFA) — généré par Elen AI',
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
      subtitle: 'Suivi du chiffre d’affaires par mois — généré par Elen AI',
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
      name: 'Projet', title: 'Planning de projet', subtitle: 'Tâches et avancement — généré par Elen AI',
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
      name: 'Personnel', title: 'Liste du personnel', subtitle: 'Effectif et masse salariale — généré par Elen AI',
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
      name: 'Prospects', title: 'Pipeline commercial', subtitle: 'Prospects et montants — généré par Elen AI',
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

  function getTemplate(id) { return TEMPLATES.find((t) => t.id === id) || null; }
  function buildTemplate(id) {
    const t = getTemplate(id);
    if (!t) return null;
    return t.build();
  }

  global.ElenTemplates = { TEMPLATES: TEMPLATES.slice(0, 5), CATEGORIES, buildTemplate, getTemplate, generateFromText, HEAD, TITLE, TOTAL };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.ElenTemplates;
})(typeof window !== 'undefined' ? window : globalThis);
