/* Elen Sheets — moteur de graphiques SVG (barres, lignes, aires, camembert, KPI) */
(function (global) {
  'use strict';
  const E = global.ElenEngine;
  const PALETTE = ['#b24e29', '#2f6e6a', '#d98e4a', '#1f4b48', '#8a3a1c', '#7a9e9a', '#c9a227', '#6b4f8a'];

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function rangeValues(sheet, ev, range) {
    const m = /^([A-Z]{1,3}\d+)(?::([A-Z]{1,3}\d+))?$/i.exec(String(range || '').trim());
    if (!m) return null;
    const a = E.refToRC(m[1]);
    const b = m[2] ? E.refToRC(m[2]) : a;
    if (!a || !b) return null;
    const r1 = Math.min(a.r, b.r), r2 = Math.max(a.r, b.r);
    const c1 = Math.min(a.c, b.c), c2 = Math.max(a.c, b.c);
    const grid = [];
    for (let r = r1; r <= r2; r++) {
      const row = [];
      for (let c = c1; c <= c2; c++) row.push(ev.get(E.rcToRef(c, r)));
      grid.push(row);
    }
    return { grid, r1, c1, r2, c2 };
  }

  // Convertit une plage en séries exploitables par les graphiques.
  function parseData(sheet, ev, range, range2) {
    const out = { categories: [], series: [], error: null };
    const main = rangeValues(sheet, ev, range);
    if (!main) { out.error = 'Plage invalide'; return out; }
    const g = main.grid;
    const isNum = (v) => typeof v === 'number';

    if (range2) {
      const sec = rangeValues(sheet, ev, range2);
      if (!sec) { out.error = 'Seconde plage invalide'; return out; }
      // Catégories : première colonne de la plage principale ; valeurs : colonne de range2
      const cats = g.map((row) => row[0]);
      const vals = sec.grid.map((row) => row[row.length - 1]);
      let start = 0;
      if (cats.length > 1 && typeof cats[0] === 'string' && !isNum(vals[0])) start = 1;
      out.categories = cats.slice(start).map((v) => (v === null || v === undefined || v === '' ? '' : String(E.formatValue(v, {}))));
      out.series.push({ name: seriesName(sheet, sec.c1, sec.r1, main.c1 === sec.c1 && main.r1 === sec.r1 ? 'Valeurs' : 'Série 1'), values: vals.slice(start).map((v) => (isNum(v) ? v : null)) });
      return out;
    }

    if (g.length === 1) {
      // une seule ligne : chaque cellule est une catégorie
      const vals = g[0].map((v) => (isNum(v) ? v : null));
      if (!vals.some((v) => v !== null)) { out.error = 'Aucune donnée numérique dans la plage'; return out; }
      out.categories = g[0].map((v, i) => String(E.formatValue(v, {})));
      out.series.push({ name: 'Série 1', values: vals });
      return out;
    }
    if (g[0].length === 1) {
      const vals = g.map((row) => (isNum(row[0]) ? row[0] : null));
      if (!vals.some((v) => v !== null)) { out.error = 'Aucune donnée numérique dans la plage'; return out; }
      out.categories = g.map((row, i) => (isNum(row[0]) && i === 0 ? '1' : String(E.formatValue(row[0], {}))));
      out.series.push({ name: 'Série 1', values: vals });
      return out;
    }
    // Tableau : la première ligne sert d'en-têtes si elle contient du texte
    const header = g[0];
    const firstRowIsHeader = header.some((v) => typeof v === 'string') && g.length > 1;
    const cols = header.length;
    const firstColText = g.slice(firstRowIsHeader ? 1 : 0).some((row) => typeof row[0] === 'string');
    if (firstColText) out.categories = g.slice(firstRowIsHeader ? 1 : 0).map((row) => (row[0] === null || row[0] === undefined ? '' : String(E.formatValue(row[0], {}))));
    else out.categories = g.slice(firstRowIsHeader ? 1 : 0).map((row, i) => String(i + 1));
    for (let c = firstColText ? 1 : 0; c < cols; c++) {
      const values = g.slice(firstRowIsHeader ? 1 : 0).map((row) => (isNum(row[c]) ? row[c] : null));
      if (!values.some((v) => v !== null)) continue;
      const name = firstRowIsHeader ? String(E.formatValue(header[c], {})) : 'Série ' + (out.series.length + 1);
      out.series.push({ name, values });
    }
    if (!out.series.length) out.error = 'Aucune donnée numérique dans la plage';
    return out;
  }

  function seriesName(sheet, c, r, fallback) {
    const cell = sheet.cells && sheet.cells[E.rcToRef(c, r)];
    if (cell && cell.v != null && String(cell.v) !== '' && E.parseNum(String(cell.v)) === null) return String(cell.v);
    return fallback;
  }

  function shortNum(n) {
    const a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 0 : 1).replace('.', ',') + ' Md';
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',') + ' M';
    if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace('.', ',') + ' k';
    return E.formatGeneral(Number(n.toFixed(2)));
  }
  function trunc(s, n) {
    s = String(s);
    return s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s;
  }
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return nf * p;
  }

  // Construit le SVG d'un graphique. Renvoie '' pour un KPI (rendu par l'interface).
  function renderSVG(chart, data, opts) {
    opts = opts || {};
    if (chart.type === 'kpi') return '';
    const w = Math.max(160, chart.w || 420), h = Math.max(120, chart.h || 260);
    const dark = !!opts.dark;
    const ink = dark ? '#e9e4dc' : '#1b2624';
    const muted = dark ? '#a39c92' : '#55625e';
    const gridC = dark ? 'rgba(255,255,255,0.09)' : 'rgba(27,38,36,0.08)';
    const bg = dark ? '#201f1d' : '#ffffff';
    const main = chart.color || PALETTE[0];
    const palette = [main, ...PALETTE.filter((c) => c !== main)];
    const titleH = 30;
    const parts = [];
    parts.push('<rect width="' + w + '" height="' + h + '" rx="10" fill="' + bg + '"/>');
    parts.push('<text x="14" y="20" font-family="Inter,Segoe UI,system-ui,sans-serif" font-size="13" font-weight="700" fill="' + ink + '">' + esc(trunc(chart.title || 'Graphique', Math.max(8, Math.floor(w / 8)))) + '</text>');

    if (!data || data.error || !data.series || !data.series.length) {
      parts.push('<text x="' + (w / 2) + '" y="' + (h / 2 + 8) + '" text-anchor="middle" font-family="Inter,Segoe UI,system-ui,sans-serif" font-size="12" fill="' + muted + '">' + esc((data && data.error) || 'Aucune donnée') + '</text>');
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img">' + parts.join('') + '</svg>';
    }

    if (chart.type === 'pie') {
      const vals = data.series[0].values.map((v) => (typeof v === 'number' && v > 0 ? v : 0));
      const total = vals.reduce((a, b) => a + b, 0);
      const legendW = Math.min(150, w * 0.42);
      const cx = Math.max(60, (w - legendW) / 2 + 4);
      const cy = titleH + (h - titleH) / 2;
      const r = Math.max(24, Math.min(cx - 14, (h - titleH) / 2 - 14));
      if (total <= 0) {
        parts.push('<text x="' + (w / 2) + '" y="' + (h / 2) + '" text-anchor="middle" font-size="12" fill="' + muted + '">Valeurs positives requises</text>');
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img">' + parts.join('') + '</svg>';
      }
      let angle = -Math.PI / 2;
      vals.forEach((v, i) => {
        if (v <= 0) return;
        const slice = (v / total) * Math.PI * 2;
        const a2 = angle + slice;
        const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
        const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
        const large = slice > Math.PI ? 1 : 0;
        const color = palette[i % palette.length];
        if (slice >= Math.PI * 2 - 1e-6) {
          parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + color + '"/>');
        } else {
          parts.push('<path d="M' + cx + ' ' + cy + ' L' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + ' Z" fill="' + color + '"/>');
        }
        angle = a2;
      });
      parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.45).toFixed(1) + '" fill="' + bg + '"/>');
      parts.push('<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="11" font-weight="700" fill="' + ink + '">' + esc(shortNum(total)) + '</text>');
      parts.push('<text x="' + cx + '" y="' + (cy + 12) + '" text-anchor="middle" font-size="9.5" fill="' + muted + '">Total</text>');
      // légende
      const lx = w - legendW + 4;
      const maxItems = Math.max(1, Math.floor((h - titleH - 10) / 20));
      const shown = vals.map((v, i) => ({ v, i })).filter((o) => o.v > 0).slice(0, maxItems);
      shown.forEach((o, k) => {
        const y = titleH + 8 + k * 20;
        parts.push('<rect x="' + lx + '" y="' + (y - 8) + '" width="10" height="10" rx="2" fill="' + palette[o.i % palette.length] + '"/>');
        const label = trunc((data.categories[o.i] || 'Série ' + (o.i + 1)) + ' · ' + Math.round((o.v / total) * 100) + ' %', Math.max(6, Math.floor((legendW - 24) / 6.2)));
        parts.push('<text x="' + (lx + 15) + '" y="' + y + '" font-size="10.5" fill="' + muted + '">' + esc(label) + '</text>');
      });
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img">' + parts.join('') + '</svg>';
    }

    // Graphiques cartésiens : bar, line, area
    const multi = data.series.length > 1;
    const showLegend = multi;
    const m = { l: 50, r: 14, t: titleH + (showLegend ? 18 : 8), b: 34 };
    const pw = Math.max(40, w - m.l - m.r), ph = Math.max(40, h - m.t - m.b);
    const allVals = [];
    data.series.forEach((s) => s.values.forEach((v) => { if (typeof v === 'number') allVals.push(v); }));
    let minV = Math.min(0, ...allVals), maxV = Math.max(0, ...allVals);
    if (minV === maxV) maxV = minV + 1;
    const top = niceMax(maxV), bottom = minV < 0 ? -niceMax(-minV) : 0;
    const span = top - bottom;
    const yOf = (v) => m.t + ph - ((v - bottom) / span) * ph;

    // lignes de grille
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const v = bottom + (span * i) / ticks;
      const y = yOf(v);
      parts.push('<line x1="' + m.l + '" y1="' + y.toFixed(1) + '" x2="' + (w - m.r) + '" y2="' + y.toFixed(1) + '" stroke="' + gridC + '" stroke-width="1"/>');
      parts.push('<text x="' + (m.l - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="9.5" fill="' + muted + '">' + esc(shortNum(v)) + '</text>');
    }
    if (showLegend) {
      let lx = m.l;
      data.series.forEach((s, i) => {
        parts.push('<rect x="' + lx + '" y="' + (titleH + 4) + '" width="9" height="9" rx="2" fill="' + palette[i % palette.length] + '"/>');
        parts.push('<text x="' + (lx + 13) + '" y="' + (titleH + 12) + '" font-size="10" fill="' + muted + '">' + esc(trunc(s.name, 14)) + '</text>');
        lx += 26 + Math.min(120, s.name.length * 5.6);
      });
    }

    const n = data.categories.length || data.series[0].values.length;
    const slot = pw / Math.max(1, n);
    const labelEvery = Math.max(1, Math.ceil((n * 46) / pw));
    const maxLabel = Math.max(3, Math.floor(slot / 6.5));

    // étiquettes de l'axe X
    data.categories.forEach((cat, i) => {
      if (i % labelEvery !== 0) return;
      const x = m.l + slot * i + slot / 2;
      parts.push('<text x="' + x.toFixed(1) + '" y="' + (h - 12) + '" text-anchor="middle" font-size="9.5" fill="' + muted + '">' + esc(trunc(cat, maxLabel * labelEvery)) + '</text>');
    });

    // ligne zéro
    if (bottom < 0) {
      const y0 = yOf(0);
      parts.push('<line x1="' + m.l + '" y1="' + y0.toFixed(1) + '" x2="' + (w - m.r) + '" y2="' + y0.toFixed(1) + '" stroke="' + (dark ? 'rgba(255,255,255,0.3)' : 'rgba(27,38,36,0.3)') + '" stroke-width="1"/>');
    }

    if (chart.type === 'bar') {
      const groupW = slot * 0.72;
      const barW = Math.max(3, groupW / data.series.length);
      data.series.forEach((s, si) => {
        const color = palette[si % palette.length];
        s.values.forEach((v, i) => {
          if (typeof v !== 'number') return;
          const x = m.l + slot * i + (slot - groupW) / 2 + barW * si;
          const y1 = yOf(v), y0 = yOf(0);
          const y = Math.min(y1, y0), hh = Math.max(1, Math.abs(y1 - y0));
          parts.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(1, barW - 2).toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="2" fill="' + color + '"/>');
          if (data.series.length === 1 && n <= 8 && slot > 34) {
            const txt = shortNum(v);
            if (txt.length * 5.4 < slot) parts.push('<text x="' + (x + (barW - 2) / 2).toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" text-anchor="middle" font-size="9" fill="' + muted + '">' + esc(txt) + '</text>');
          }
        });
      });
    } else {
      // line / area
      data.series.forEach((s, si) => {
        const color = palette[si % palette.length];
        const pts = [];
        s.values.forEach((v, i) => {
          if (typeof v !== 'number') return;
          pts.push([m.l + slot * i + slot / 2, yOf(v)]);
        });
        if (!pts.length) return;
        if (chart.type === 'area') {
          const base = yOf(Math.max(bottom, 0));
          const d = 'M' + pts[0][0].toFixed(1) + ' ' + base.toFixed(1) + ' ' + pts.map((p) => 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + base.toFixed(1) + ' Z';
          parts.push('<path d="' + d + '" fill="' + color + '" opacity="0.18"/>');
        }
        parts.push('<polyline points="' + pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>');
        pts.forEach((p) => parts.push('<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="' + bg + '" stroke="' + color + '" stroke-width="2"/>'));
      });
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img">' + parts.join('') + '</svg>';
  }

  // Rend un SVG en PNG (data URL) pour l'export.
  function toPNG(svg, w, h, scale) {
    return new Promise((resolve, reject) => {
      try {
        const img = new Image();
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        img.onload = () => {
          try {
            const sc = scale || 2;
            const canvas = document.createElement('canvas');
            canvas.width = Math.round((w || 400) * sc);
            canvas.height = Math.round((h || 260) * sc);
            const ctx = canvas.getContext('2d');
            ctx.scale(sc, sc);
            ctx.drawImage(img, 0, 0, w || 400, h || 260);
            URL.revokeObjectURL(url);
            resolve(canvas.toDataURL('image/png'));
          } catch (e) { URL.revokeObjectURL(url); reject(e); }
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Rendu SVG impossible')); };
        img.src = url;
      } catch (e) { reject(e); }
    });
  }

  global.ElenCharts = { parseData, renderSVG, toPNG, PALETTE, shortNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.ElenCharts;
})(typeof window !== 'undefined' ? window : globalThis);
