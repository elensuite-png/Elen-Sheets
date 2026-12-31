/* Elen Sheets — Elen AI (moteur local, hors ligne, sans invention de résultats) */
(function (global) {
  'use strict';
  const E = global.ElenEngine;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function rcRange(sel) {
    return { r1: Math.min(sel.r, sel.ar), r2: Math.max(sel.r, sel.ar), c1: Math.min(sel.c, sel.ac), c2: Math.max(sel.c, sel.ac) };
  }
  function rangeA1(rc) {
    const a = E.rcToRef(rc.c1, rc.r1), b = E.rcToRef(rc.c2, rc.r2);
    return a === b ? a : a + ':' + b;
  }
  function usedBounds(sheet) {
    let maxR = 0, maxC = 0, minR = Infinity, minC = Infinity;
    for (const ref in sheet.cells || {}) {
      const cell = sheet.cells[ref];
      if (!cell || (cell.v === '' || cell.v == null)) continue;
      const rc = E.refToRC(ref);
      if (!rc) continue;
      maxR = Math.max(maxR, rc.r); maxC = Math.max(maxC, rc.c);
      minR = Math.min(minR, rc.r); minC = Math.min(minC, rc.c);
    }
    if (!maxR) return null;
    return { r1: minR, r2: maxR, c1: minC, c2: maxC };
  }
  function selectionRC(ctx) {
    const rc = rcRange(ctx.sel);
    const multi = rc.r1 !== rc.r2 || rc.c1 !== rc.c2;
    if (multi) return rc;
    return usedBounds(ctx.sheet) || rc;
  }
  function colValues(sheet, ev, c, rc) {
    const out = [];
    for (let r = rc.r1; r <= rc.r2; r++) {
      const v = ev.get(E.rcToRef(c, r));
      out.push(typeof v === 'number' && isFinite(v) ? v : null);
    }
    return out;
  }
  function labelOf(sheet, c, r) {
    const cell = sheet.cells[E.rcToRef(c, r)];
    if (!cell || cell.v == null) return '';
    return String(cell.v);
  }
  function stats(nums) {
    if (!nums.length) return null;
    const s = nums.reduce((a, b) => a + b, 0);
    return { n: nums.length, sum: s, mean: s / nums.length, min: Math.min(...nums), max: Math.max(...nums) };
  }
  function linearFit(ys) {
    const pts = [];
    ys.forEach((y, i) => { if (typeof y === 'number') pts.push([i + 1, y]); });
    if (pts.length < 2) return null;
    const n = pts.length;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (const [x, y] of pts) { sx += x; sy += y; sxy += x * y; sxx += x * x; }
    const den = n * sxx - sx * sx;
    if (den === 0) return null;
    const slope = (n * sxy - sx * sy) / den;
    return { slope, intercept: (sy - slope * sx) / n, n, lastX: pts[pts.length - 1][0] };
  }
  function fmt(v, style) { return E.formatValue(v, style || {}); }
  function money(v) { return E.formatValue(v, { fmt: 'currency' }); }
  function num(v) { return E.formatValue(v, { fmt: 'number', dec: 2 }); }

  // Détecte les colonnes numériques d'une plage et leurs en-têtes.
  function analyzeTable(sheet, ev, rc) {
    const cols = [];
    // Cherche la ligne d'en-tête : première ligne avec majoritairement du texte
    let headerRow = rc.r1;
    for (let r = rc.r1; r <= Math.min(rc.r2, rc.r1 + 3); r++) {
      let text = 0, total = 0;
      for (let c = rc.c1; c <= rc.c2; c++) {
        const v = ev.get(E.rcToRef(c, r));
        total++;
        if (typeof v === 'string' && v !== '') text++;
      }
      if (text >= Math.ceil(total / 2)) { headerRow = r; break; }
    }
    const dataStart = headerRow + 1;
    // Lignes de synthèse (Total, Somme, Moyenne…) : exclues des statistiques pour ne pas compter deux fois.
    const isTotalRow = (r) => /^(total|totaux|somme|sous[- ]?total|moyenne|moyennes|average|subtotal)\b/.test(labelOf(sheet, rc.c1, r).trim().toLowerCase());
    const rows = [];
    for (let r = dataStart; r <= rc.r2; r++) if (!isTotalRow(r)) rows.push(r);
    for (let c = rc.c1; c <= rc.c2; c++) {
      const nums = [];
      for (const r of rows) {
        const v = ev.get(E.rcToRef(c, r));
        if (typeof v === 'number' && isFinite(v)) nums.push(v);
      }
      if (nums.length) {
        const head = labelOf(sheet, c, headerRow).trim();
        cols.push({
          c, header: head || ('Colonne ' + E.indexToCol(c)),
          labelHeader: labelOf(sheet, rc.c1, headerRow), stats: stats(nums), values: nums, hasHeader: !!head
        });
      }
    }
    // Ignore les colonnes sans en-tête (souvent des totaux calculés) dès qu'une colonne nommée existe.
    if (cols.some((c) => c.hasHeader)) {
      const named = cols.filter((c) => c.hasHeader);
      if (named.length) cols.splice(0, cols.length, ...named);
    }
    return { headerRow, dataStart, rows, cols, labelCol: rc.c1 };
  }

  function allSheetsErrors(doc) {
    const found = [];
    for (const sheet of doc.sheets) {
      const ev = E.createEvaluator(sheet);
      for (const ref in sheet.cells || {}) {
        const cell = sheet.cells[ref];
        if (!cell || typeof cell.v !== 'string' || cell.v[0] !== '=') continue;
        const v = ev.get(ref);
        if (E.isErr(v)) found.push({ sheet: sheet.name, ref, formula: cell.v, err: v.err });
      }
    }
    return found;
  }

  function analyzeText(ctx, command) {
    const { doc, sheet, ev, sel } = ctx;
    const rc = selectionRC(ctx);
    const table = analyzeTable(sheet, ev, rc);
    if (!table.cols.length) return { intent: 'analyse', reply: 'Aucune valeur numérique trouvée dans ' + rangeA1(rc) + '. Sélectionnez une plage de nombres ou ajoutez des données.' };
    const lines = [];
    lines.push('<b>Analyse de ' + esc(sheet.name) + ' (' + rangeA1(rc) + ')</b>');
    lines.push('Colonnes numériques détectées : ' + table.cols.map((c) => '<b>' + esc(c.header) + '</b>').join(', ') + '.');
    table.cols.forEach((col) => {
      const st = col.stats;
      lines.push('• <b>' + esc(col.header) + '</b> : somme ' + esc(money(st.sum)) + ', moyenne ' + esc(money(st.mean)) + ', min ' + esc(num(st.min)) + ', max ' + esc(num(st.max)) + ' sur ' + st.n + ' valeur(s).');
    });
    const first = table.cols[0];
    const fit = linearFit(first.values);
    if (fit && first.values.length >= 3) {
      const sens = Math.abs(fit.slope) < Math.abs(fit.intercept || 1) * 1e-9 ? 'stable' : fit.slope > 0 ? 'à la hausse' : 'à la baisse';
      lines.push('Tendance de <b>' + esc(first.header) + '</b> : ' + sens + ' (variation moyenne d’environ ' + esc(num(fit.slope)) + ' par ligne).');
    }
    // Meilleure et pire ligne de la première colonne numérique
    let best = -1, worst = -1, bestV = -Infinity, worstV = Infinity;
    for (const r of table.rows) {
      const v = ev.get(E.rcToRef(first.c, r));
      if (typeof v !== 'number') continue;
      if (v > bestV) { bestV = v; best = r; }
      if (v < worstV) { worstV = v; worst = r; }
    }
    if (best > 0) {
      const lab = table.labelCol !== first.c ? labelOf(sheet, table.labelCol, best) || ('ligne ' + best) : 'ligne ' + best;
      lines.push('Point fort : <b>' + esc(lab) + '</b> avec ' + esc(num(bestV)) + ' pour ' + esc(first.header) + '.');
      if (worst !== best) {
        const lab2 = table.labelCol !== first.c ? labelOf(sheet, table.labelCol, worst) || ('ligne ' + worst) : 'ligne ' + worst;
        lines.push('Point faible : <b>' + esc(lab2) + '</b> avec ' + esc(num(worstV)) + '.');
      }
    }
    if (/explique|résultat|resultat|résume|resume/.test(command) && ctx.sel && ctx.sel.r === ctx.sel.ar && ctx.sel.c === ctx.sel.ac) {
      const ref = E.rcToRef(ctx.sel.c, ctx.sel.r);
      const cell = sheet.cells[ref];
      if (cell && typeof cell.v === 'string' && cell.v[0] === '=') {
        lines.push('<b>Formule de ' + ref + '</b> : <code>' + esc(cell.v) + '</code> → ' + esc(fmt(ev.get(ref), cell.s || {})) + '. ' + esc(E.explainFormula(cell.v)));
      }
    }
    return { intent: 'analyse', reply: lines.join('<br>') };
  }

  function errorsText(doc) {
    const errs = allSheetsErrors(doc);
    if (!errs.length) return { intent: 'erreurs', reply: 'Aucune erreur de formule détectée dans les ' + doc.sheets.length + ' feuille(s) du classeur.' };
    const lines = ['<b>' + errs.length + ' erreur(s) détectée(s) :</b>'];
    errs.slice(0, 12).forEach((e) => lines.push('• ' + esc(e.sheet) + '!' + e.ref + ' : <code>' + esc(e.formula) + '</code> → ' + esc(e.err)));
    if (errs.length > 12) lines.push('… et ' + (errs.length - 12) + ' autre(s).');
    return { intent: 'erreurs', reply: lines.join('<br>') };
  }

  function cleanPreview(ctx) {
    const rc = selectionRC(ctx);
    const sheet = ctx.sheet;
    let trimmed = 0, emptyRows = 0, duplicates = 0;
    const seen = new Set();
    for (let r = rc.r1; r <= rc.r2; r++) {
      let rowKey = [];
      for (let c = rc.c1; c <= rc.c2; c++) {
        const cell = sheet.cells[E.rcToRef(c, r)];
        if (!cell) { rowKey.push(''); continue; }
        const raw = cell.v == null ? '' : String(cell.v);
        if (raw && raw[0] !== '=' && raw !== raw.trim().replace(/\s+/g, ' ')) trimmed++;
        rowKey.push(raw);
      }
      if (rowKey.every((v) => v === '')) { emptyRows++; continue; }
      const key = rowKey.join('\u0001').toLowerCase();
      if (seen.has(key)) duplicates++; else seen.add(key);
    }
    return { rc, trimmed, emptyRows, duplicates };
  }
  function applyClean(ctx) {
    const sheet = ctx.sheet;
    const rc = selectionRC(ctx);
    // 1. Nettoyer les espaces
    for (let r = rc.r1; r <= rc.r2; r++) {
      for (let c = rc.c1; c <= rc.c2; c++) {
        const ref = E.rcToRef(c, r);
        const cell = sheet.cells[ref];
        if (!cell) continue;
        const raw = cell.v == null ? '' : String(cell.v);
        if (raw && raw[0] !== '=') {
          const clean = raw.trim().replace(/\s+/g, ' ');
          if (clean !== raw) cell.v = clean;
        }
      }
    }
    // 2. Supprimer les lignes vides et les doublons (par contenu de ligne), en remontant les suivantes
    const seen = new Set();
    const kept = [];
    for (let r = rc.r1; r <= rc.r2; r++) {
      const rowKey = [];
      let nonEmpty = false;
      for (let c = rc.c1; c <= rc.c2; c++) {
        const cell = sheet.cells[E.rcToRef(c, r)];
        const raw = cell ? (cell.v == null ? '' : String(cell.v)) : '';
        if (raw !== '') nonEmpty = true;
        rowKey.push(raw);
      }
      const key = rowKey.join('\u0001').toLowerCase();
      if (!nonEmpty || seen.has(key)) continue;
      seen.add(key);
      kept.push(rowKey.map((raw, i) => ({ raw, cell: sheet.cells[E.rcToRef(rc.c1 + i, r)] })));
    }
    // Réécrire les lignes conservées, effacer le reste
    kept.forEach((row, i) => {
      const r = rc.r1 + i;
      row.forEach((entry, j) => {
        const ref = E.rcToRef(rc.c1 + j, r);
        if (entry.raw === '') delete sheet.cells[ref];
        else sheet.cells[ref] = { v: entry.raw, ...(entry.cell && entry.cell.s ? { s: entry.cell.s } : {}) };
      });
    });
    for (let r = rc.r1 + kept.length; r <= rc.r2; r++) {
      for (let c = rc.c1; c <= rc.c2; c++) delete sheet.cells[E.rcToRef(c, r)];
    }
  }

  function forecastText(ctx) {
    const rc = selectionRC(ctx);
    const table = analyzeTable(ctx.sheet, ctx.ev, rc);
    if (!table.cols.length) return { intent: 'prévision', reply: 'Aucune série numérique à prévoir. Ajoutez des données chiffrées ou sélectionnez-en une plage.' };
    const col = table.cols[0];
    let fit = linearFit(col.values);
    if (!fit) return { intent: 'prévision', reply: 'Il faut au moins 3 valeurs numériques dans <b>' + esc(col.header) + '</b> pour calculer une prévision fiable.' };
    const periods = /trimestre/.test(ctx.command) ? 3 : (/(\d+)\s*(mois|périodes?|periodes?|semaines?)/.exec(ctx.command) ? Math.min(12, parseInt(RegExp.$1, 10)) : 3);
    const future = [];
    for (let k = 1; k <= periods; k++) future.push(fit.intercept + fit.slope * (fit.lastX + k));
    const sens = fit.slope >= 0 ? 'hausse' : 'baisse';
    const lines = [];
    lines.push('<b>Prévision — ' + esc(col.header) + '</b> (régression linéaire sur ' + col.values.length + ' points)');
    lines.push('Tendance : ' + sens + ' d’environ ' + esc(num(fit.slope)) + ' par période.');
    lines.push('Valeurs prévues : ' + future.map((v, i) => 'P+' + (i + 1) + ' = <b>' + esc(num(v)) + '</b>').join(', ') + '.');
    lines.push('<i>Ces valeurs sont des estimations statistiques, pas des certitudes.</i>');
    return {
      intent: 'prévision', reply: lines.join('<br>'),
      label: 'Ajouter ' + periods + ' lignes de prévision',
      apply: () => {
        const sheet = ctx.sheet;
        // Colonne auxiliaire des périodes (x = 1, 2, 3…) pour des formules PREVISION réelles
        let xCol = rc.c2 + 1;
        if (xCol === col.c) xCol++;
        const n = col.values.length;
        sheet.cells[E.rcToRef(xCol, table.headerRow)] = { v: 'Période (x)', s: { b: true, bg: '#f2ece3', color: '#55625e' } };
        for (let i = 0; i < n; i++) sheet.cells[E.rcToRef(xCol, table.dataStart + i)] = { v: String(i + 1), s: { fmt: 'number', dec: 0, color: '#55625e' } };
        const yr = E.rcToRef(col.c, table.dataStart) + ':' + E.rcToRef(col.c, rc.r2);
        const xr = E.rcToRef(xCol, table.dataStart) + ':' + E.rcToRef(xCol, rc.r2);
        let startRow = rc.r2 + 2;
        sheet.cells[E.rcToRef(rc.c1, startRow)] = { v: 'Prévisions Elen AI (' + col.header + ')', s: { b: true, bg: '#fbe9dc', color: '#8a3a1c' } };
        startRow++;
        future.forEach((v, i) => {
          const r = startRow + i;
          sheet.cells[E.rcToRef(rc.c1, r)] = { v: 'Période +' + (i + 1), s: { i: true } };
          sheet.cells[E.rcToRef(xCol, r)] = { v: String(fit.lastX + i + 1), s: { fmt: 'number', dec: 0, color: '#55625e' } };
          sheet.cells[E.rcToRef(col.c, r)] = { v: '=PREVISION(' + E.rcToRef(xCol, r) + ';' + yr + ';' + xr + ')', s: { fmt: col.header.match(/vente|ca|chiffre|montant|prix|salaire|budget|coût|cout/i) ? 'currency' : 'number', dec: 2, i: true } };
        });
        const noteR = startRow + future.length + 1;
        sheet.cells[E.rcToRef(rc.c1, noteR)] = { v: 'Note : prévision statistique (régression linéaire), à interpréter avec prudence.', s: { i: true, color: '#55625e' } };
        if (!sheet.colW[xCol]) sheet.colW[xCol] = 110;
      }
    };
  }

  function formulaIntent(ctx) {
    const { sheet, ev, sel } = ctx;
    const cmd = ctx.command;
    const rc = selectionRC(ctx);
    const table = analyzeTable(sheet, ev, rc);
    const editRC = rcRange(sel);
    // Formule sur une cellule déjà sélectionnée : explication
    if (/explique|expliquer/.test(cmd)) {
      const ref = E.rcToRef(sel.c, sel.r);
      const cell = sheet.cells[ref];
      if (cell && typeof cell.v === 'string' && cell.v[0] === '=') {
        return { intent: 'formule', reply: '<b>' + ref + '</b> : <code>' + esc(cell.v) + '</code> → ' + esc(fmt(ev.get(ref), cell.s || {})) + '<br>' + esc(E.explainFormula(cell.v)) };
      }
      return { intent: 'formule', reply: 'La cellule ' + ref + ' ne contient pas de formule. Sélectionnez une cellule avec une formule, ou demandez « Crée une formule pour calculer les bénéfices ».' };
    }
    if (/bénéfice|benefice|marge|profit|résultat/.test(cmd) && table.cols.length >= 2) {
      const a = table.cols[0], b = table.cols[1];
      const refA = E.rcToRef(a.c, table.dataStart), refB = E.rcToRef(b.c, table.dataStart);
      const col = rc.c2 + 1;
      const headerCell = sheet.cells[E.rcToRef(col, table.headerRow)];
      const targetRef = E.rcToRef(col, table.headerRow);
      const formula = '=' + refA.replace(/\d+/, table.dataStart) + '-' + refB.replace(/\d+/, table.dataStart);
      const lines = ['Formule proposée : <code>=SOMME(' + E.indexToCol(a.c) + table.dataStart + ':' + E.indexToCol(a.c) + rc.r2 + ')-SOMME(' + E.indexToCol(b.c) + table.dataStart + ':' + E.indexToCol(b.c) + rc.r2 + ')</code> pour le total, et <code>' + formula + '</code> ligne par ligne.'];
      return {
        intent: 'formule', reply: lines.join('<br>'),
        label: 'Insérer la colonne « ' + esc(a.header) + ' − ' + esc(b.header) + ' »',
        apply: () => {
          sheet.cells[targetRef] = { v: a.header + ' − ' + b.header, s: { b: true, bg: '#f2ece3' } };
          for (let r = table.dataStart; r <= rc.r2; r++) {
            sheet.cells[E.rcToRef(col, r)] = { v: '=' + E.rcToRef(a.c, r) + '-' + E.rcToRef(b.c, r), s: { fmt: /%|taux/.test(a.header + b.header) ? 'percent' : 'currency' } };
          }
          const rTot = rc.r2 + 2;
          sheet.cells[E.rcToRef(rc.c1, rTot)] = { v: 'Total ' + a.header + ' − ' + b.header, s: { b: true } };
          sheet.cells[E.rcToRef(col, rTot)] = { v: '=SOMME(' + E.rcToRef(col, table.dataStart) + ':' + E.rcToRef(col, rc.r2) + ')', s: { b: true, fmt: 'currency' } };
          if (!sheet.colW[col]) sheet.colW[col] = 160;
        }
      };
    }
    const single = editRC.r1 === editRC.r2 && editRC.c1 === editRC.c2;
    let fn = 'SOMME', label = 'Somme';
    if (/moyenne/.test(cmd)) { fn = 'MOYENNE'; label = 'Moyenne'; }
    else if (/compte|nombre de/.test(cmd)) { fn = 'NB'; label = 'Nombre'; }
    else if (/maximum|max/.test(cmd)) { fn = 'MAX'; label = 'Maximum'; }
    else if (/minimum|min/.test(cmd)) { fn = 'MIN'; label = 'Minimum'; }
    else if (/arrondi/.test(cmd)) { fn = 'ARRONDI'; label = 'Arrondi'; }
    if (single && table.cols.length && /total|somme|moyenne|max|min|compte/.test(cmd)) {
      const c = table.cols[0];
      const range = E.rcToRef(c.c, table.dataStart) + ':' + E.rcToRef(c.c, rc.r2);
      const formula = '=' + fn + '(' + range + ')';
      const ref = E.rcToRef(sel.c, sel.r);
      return {
        intent: 'formule', reply: 'Formule proposée pour <b>' + ref + '</b> : <code>' + formula + '</code> (' + label + ' de ' + c.header + ').<br>' + esc(E.explainFormula(formula)),
        label: 'Écrire la formule en ' + ref,
        apply: () => { sheet.cells[ref] = { v: formula, s: { b: true, fmt: /vente|montant|prix|budget|salaire|coût|cout|ca/i.test(c.header) ? 'currency' : 'number', dec: 2 } }; }
      };
    }
    return {
      intent: 'formule', reply: 'Décrivez le calcul souhaité (par exemple « crée une formule pour calculer les bénéfices », « somme », « moyenne ») ou sélectionnez une plage de données puis demandez une formule.'
    };
  }

  function chartIntent(ctx) {
    const { sheet } = ctx;
    const cmd = ctx.command;
    let type = 'bar';
    if (/camembert|circulaire|secteur|donut/.test(cmd)) type = 'pie';
    else if (/aire/.test(cmd)) type = 'area';
    else if (/ligne|courbe/.test(cmd)) type = 'line';
    else if (/histogramme/.test(cmd)) type = 'bar';
    const selRC = rcRange(ctx.sel);
    const multi = selRC.r1 !== selRC.r2 || selRC.c1 !== selRC.c2;
    const rc = multi ? selRC : selectionRC(ctx);
    const range = rangeA1(rc);
    const data = global.ElenCharts ? global.ElenCharts.parseData(sheet, ctx.ev, range) : null;
    if (!data || data.error || !data.series.length) {
      return { intent: 'graphique', reply: 'Aucune donnée numérique exploitable dans ' + range + '. Sélectionnez une plage avec des nombres.' };
    }
    const names = { bar: 'barres', line: 'lignes', area: 'aires', pie: 'camembert' };
    const chart = {
      id: Math.random().toString(36).slice(2, 10), type,
      title: (data.series.length === 1 ? data.series[0].name : 'Graphique') + ' — ' + range,
      range, x: 24 + (sheet.charts.length % 4) * 22, y: 24 + (sheet.charts.length % 4) * 22, w: 430, h: 270,
      color: '#b24e29'
    };
    return {
      intent: 'graphique', reply: 'Graphique en ' + names[type] + ' préparé pour <b>' + range + '</b> : ' + data.series.length + ' série(s), ' + data.categories.length + ' catégorie(s).',
      label: 'Insérer le graphique',
      apply: () => { sheet.charts.push(chart); }
    };
  }

  function dashboardIntent(ctx) {
    const { sheet, ev } = ctx;
    const rc = selectionRC(ctx);
    const table = analyzeTable(sheet, ev, rc);
    if (!table.cols.length) return { intent: 'tableau de bord', reply: 'Aucune donnée numérique pour construire un tableau de bord. Ajoutez des chiffres dans la feuille.' };
    const col = table.cols[0];
    const st = col.stats;
    const range = rangeA1({ r1: table.headerRow, r2: rc.r2, c1: table.labelCol, c2: Math.max(col.c, table.cols[1] ? table.cols[1].c : col.c) });
    const width = Math.max(400, (ctx.sheet.colW[1] || 104) * 2 + 140);
    const kpis = [
      { title: 'Total — ' + col.header, value: st.sum, color: '#b24e29' },
      { title: 'Moyenne — ' + col.header, value: st.mean, color: '#2f6e6a' },
      { title: 'Maximum — ' + col.header, value: st.max, color: '#8a3a1c' }
    ];
    const charts = kpis.map((k, i) => ({ id: Math.random().toString(36).slice(2, 10), type: 'kpi', title: k.title, value: k.value, range: null, x: 24 + i * 185, y: 24, w: 175, h: 92, color: k.color }));
    charts.push({ id: Math.random().toString(36).slice(2, 10), type: 'bar', title: col.header + ' par ' + (labelOf(sheet, table.labelCol, table.headerRow) || 'catégorie'), range, x: 24, y: 132, w: Math.min(440, width), h: 270, color: '#b24e29' });
    if (table.cols.length > 1) {
      const c2 = table.cols[1];
      const range2 = rangeA1({ r1: table.headerRow, r2: rc.r2, c1: Math.min(table.labelCol, c2.c), c2: Math.max(table.labelCol, c2.c) });
      charts.push({ id: Math.random().toString(36).slice(2, 10), type: 'line', title: col.header + ' et ' + c2.header, range: range2, x: 24 + 460, y: 132, w: 420, h: 270, color: '#2f6e6a' });
    }
    return {
      intent: 'tableau de bord',
      reply: 'Tableau de bord prêt : 3 indicateurs KPI (total ' + esc(money(st.sum)) + ', moyenne ' + esc(money(st.mean)) + ', maximum ' + esc(money(st.max)) + ') et ' + (charts.length - 3) + ' graphique(s) reliés à <b>' + range + '</b>.',
      label: 'Construire le tableau de bord',
      apply: () => {
        charts.forEach((ch) => sheet.charts.push(ch));
        // Mise en forme légère de l'en-tête
        for (let c = rc.c1; c <= rc.c2; c++) {
          const cell = sheet.cells[E.rcToRef(c, table.headerRow)];
          if (cell) cell.s = Object.assign({}, cell.s || {}, { b: true, bg: '#fbe9dc', color: '#8a3a1c' });
        }
      }
    };
  }

  function automationIntent(ctx) {
    const { sheet, ev } = ctx;
    const cmd = ctx.command;
    const rc = selectionRC(ctx);
    const table = analyzeTable(sheet, ev, rc);
    if (!table.cols.length) return { intent: 'automatisation', reply: 'Sélectionnez une plage numérique pour créer une automatisation de mise en forme.' };
    const col = table.cols[0];
    const range = E.rcToRef(col.c, table.dataStart) + ':' + E.rcToRef(col.c, rc.r2);
    let rule = null;
    let desc = '';
    if (/négatif|negatif|négative|negative|< ?0|inférieur à 0|inferieur a 0/.test(cmd)) {
      rule = { range, op: 'lt', a: 0, bg: '#f8d7da', color: '#8a1c1c' };
      desc = 'les valeurs négatives de ' + col.header + ' (' + range + ')';
    } else {
      const m = /(?:supérieur|superieur|plus grand|>) ?(?:à|a)? ?(\d[\d\s.,]*)/.exec(cmd);
      const m2 = /(?:inférieur|inferieur|plus petit|<) ?(?:à|a)? ?(\d[\d\s.,]*)/.exec(cmd);
      if (m) {
        const val = E.parseNum(m[1].replace(/\s/g, '').replace(',', '.'));
        if (val !== null) { rule = { range, op: 'gt', a: val, bg: '#d9efe7', color: '#1f4b48' }; desc = 'les valeurs supérieures à ' + num(val) + ' dans ' + range; }
      } else if (m2) {
        const val = E.parseNum(m2[1].replace(/\s/g, '').replace(',', '.'));
        if (val !== null) { rule = { range, op: 'lt', a: val, bg: '#fbe9dc', color: '#8a3a1c' }; desc = 'les valeurs inférieures à ' + num(val) + ' dans ' + range; }
      }
    }
    if (!rule) {
      const avg = col.stats.mean;
      rule = { range, op: 'gt', a: avg, bg: '#d9efe7', color: '#1f4b48' };
      desc = 'les valeurs de ' + col.header + ' (' + range + ') supérieures à la moyenne (' + num(avg) + ')';
    }
    rule.id = Math.random().toString(36).slice(2, 10);
    return {
      intent: 'automatisation',
      reply: 'Règle de mise en forme conditionnelle prête : colorer ' + esc(desc) + '.',
      label: 'Ajouter la règle',
      apply: () => { if (!sheet.rules) sheet.rules = []; sheet.rules.push(rule); }
    };
  }

  function interpret(command, ctx) {
    const cmd = String(command || '').trim().toLowerCase();
    ctx.command = cmd;
    if (!cmd) return { intent: 'vide', reply: 'Écrivez une demande, par exemple « Analyse mes ventes ».', remoteEligible: false };

    // 1. Création / génération de tableau
    if (/^(crée|creer|créer|génère|genere|générer|construis|construire|fais|prépare|prepare|transforme|donne-moi|je veux|j'ai besoin)/.test(cmd) || /template|modèle|modele/.test(cmd)) {
      if (/tableau de bord|dashboard/.test(cmd)) return dashboardIntent(ctx);
      if (/graphique|graphe|courbe|camembert/.test(cmd) && !/tableau/.test(cmd)) return chartIntent(ctx);
      if (/formule/.test(cmd) && !/tableau/.test(cmd)) return formulaIntent(ctx);
      if (/automatis/.test(cmd)) return automationIntent(ctx);
      if (global.ElenTemplates) {
        const tpl = global.ElenTemplates.generateFromText(cmd);
        if (tpl) {
          const sheetNames = tpl.sheets.map((s) => s.name).join(', ');
          return {
            intent: 'création',
            reply: 'Modèle <b>' + esc(tpl.name) + '</b> généré : feuille ' + esc(sheetNames) + ', formules, styles' + (tpl.sheets.some((s) => s.charts && s.charts.length) ? ' et graphiques' : '') + '.',
            label: 'Ouvrir ce classeur',
            apply: () => { ctx.replaceDoc(tpl); }
          };
        }
      }
    }
    // 2. Erreurs
    if (/erreur|#nom|#div|#valeur|vérifie|verifie|contrôle|controle|valide/.test(cmd)) return errorsText(ctx.doc);
    // 3. Nettoyage
    if (/nettoie|nettoyer|nettoyage|doublon|espaces? superflu|données sales|donnees sales/.test(cmd)) {
      const p = cleanPreview(ctx);
      const rcTxt = rangeA1(p.rc);
      if (!p.trimmed && !p.emptyRows && !p.duplicates) return { intent: 'nettoyage', reply: 'Les données de ' + rcTxt + ' sont déjà propres : aucun espace superflu, aucune ligne vide, aucun doublon détecté.' };
      return {
        intent: 'nettoyage',
        reply: 'Nettoyage de <b>' + rcTxt + '</b> : ' + p.trimmed + ' cellule(s) à espaces superflus, ' + p.emptyRows + ' ligne(s) vide(s), ' + p.duplicates + ' doublon(s). Les lignes seront compactées vers le haut.',
        label: 'Nettoyer les données',
        destructive: true,
        apply: () => applyClean(ctx)
      };
    }
    // 4. Prévision
    if (/prévoi|prevoi|prévoir|prevoir|prévision|prevision|forecast|prochain trimestre|prochains mois|prochaine période/.test(cmd)) return forecastText(ctx);
    // 5. Graphique
    if (/graphique|graph|camembert|histogramme|diagramme/.test(cmd)) return chartIntent(ctx);
    // 6. Tableau de bord
    if (/tableau de bord|dashboard/.test(cmd)) return dashboardIntent(ctx);
    // 7. Formule
    if (/formule|calcul|bénéfice|benefice|marge|explique.*(cellule|résultat|resultat)|comment calculer/.test(cmd)) {
      if (/explique/.test(cmd) && /résultat|resultat|analyse|chiffre/.test(cmd) && !/cellule|formule/.test(cmd)) return analyzeText(ctx, cmd);
      return formulaIntent(ctx);
    }
    // 8. Automatisation / mise en forme conditionnelle
    if (/automatis|colore|colorie|surligne|mise en forme conditionnelle|en rouge|en vert/.test(cmd)) return automationIntent(ctx);
    // 9. Analyse / tendances / résumé
    if (/analyse|analyser|tendance|résume|resume|statistique|performance|explique|point fort|point faible|santé|sante/.test(cmd)) return analyzeText(ctx, cmd);
    // 10. Question libre → IA distante si disponible, sinon aide locale
    return {
      intent: 'libre',
      reply: null,
      remoteEligible: true,
      help: 'Je peux analyser vos données, trouver des erreurs, nettoyer une plage, créer des formules, des graphiques, des tableaux de bord et des prévisions, ou générer un modèle complet. Exemples : « Analyse mes ventes », « Trouve les erreurs », « Crée un tableau de gestion des dépenses avec graphiques », « Prévois les ventes du prochain trimestre ».'
    };
  }

  global.ElenAI = { interpret, analyzeTable, allSheetsErrors, linearFit, usedBounds, selectionRC, analyzeText, stats };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.ElenAI;
})(typeof window !== 'undefined' ? window : globalThis);
