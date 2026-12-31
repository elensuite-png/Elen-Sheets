/* Elen Sheets — export PDF (générateur PDF minimal, sans dépendance) */
(function (global) {
  'use strict';
  const E = global.ElenEngine;

  function latin1Bytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xFF;
    return out;
  }
  // Convertit les caractères hors Latin-1 en équivalents simples.
  function toLatin(str) {
    return String(str)
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2013/g, '-').replace(/\u2014/g, '-').replace(/\u2026/g, '...')
      .replace(/[\u00a0\u202f\u2009\u2007]/g, ' ').replace(/\u20ac/g, 'EUR')
      .replace(/[^\x00-\xFF]/g, '?');
  }
  function pdfStr(s) {
    return '(' + toLatin(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')';
  }

  const PAGE_W = 842, PAGE_H = 595, MARGIN = 28; // A4 paysage

  function exportPdf(doc) {
    const sheets = doc.sheets || [];
    const pages = [];
    const name = doc.name || 'Classeur';

    sheets.forEach((sheet) => {
      const ev = E.createEvaluator(sheet);
      let maxR = 0, maxC = 0;
      for (const ref in sheet.cells || {}) {
        const cell = sheet.cells[ref];
        if (!cell || (cell.v === '' || cell.v == null)) continue;
        const rc = E.refToRC(ref);
        if (!rc) continue;
        maxR = Math.max(maxR, rc.r); maxC = Math.max(maxC, rc.c);
      }
      if (!maxR) {
        // Feuille vide : une page avec le nom
        pages.push({ sheet: sheet.name, lines: [{ x: MARGIN, y: PAGE_H - MARGIN - 34, size: 10, font: 'F1', text: 'Feuille vide' }], shapes: [], footer: name + ' — ' + sheet.name });
        return;
      }
      maxC = Math.min(maxC, 30);
      const usable = PAGE_W - MARGIN * 2;
      let widths = [];
      const colW = sheet.colW || {};
      for (let c = 1; c <= maxC; c++) widths.push(colW[c] || 104);
      let total = widths.reduce((a, b) => a + b, 0);
      if (total > usable) widths = widths.map((w) => Math.max(32, (w * usable) / total));
      else if (total < usable) widths = widths.map((w) => w * 1.0);
      const tableW = Math.min(usable, widths.reduce((a, b) => a + b, 0));
      const rowH = 17;
      const headerH = 22;
      const titleTop = MARGIN;
      const tableTop = MARGIN + 20; // coordonnées « haut de page » (top-down)
      const bottomLimit = PAGE_H - MARGIN - 14;
      const rowsPerPage = Math.max(1, Math.floor((bottomLimit - tableTop - headerH) / rowH));
      const rowStarts = [];
      for (let r = 1; r <= maxR; r += rowsPerPage) rowStarts.push(r);

      rowStarts.forEach((startRow, pageIndex) => {
        const lines = [];
        const shapes = [];
        const title = toLatin(name + ' — ' + sheet.name);
        lines.push({ x: MARGIN, y: PAGE_H - titleTop - 8, size: 9, font: 'F2', text: title });
        lines.push({ x: PAGE_W - MARGIN - 90, y: PAGE_H - titleTop - 8, size: 8, font: 'F1', text: 'Page ' + (pageIndex + 1) + ' / ' + rowStarts.length });
        shapes.push({ kind: 'line', x1: MARGIN, y1: titleTop + 13, x2: MARGIN + tableW, y2: titleTop + 13, width: 1 });
        const headerTop = tableTop, headerBottom = tableTop + headerH;
        let x = MARGIN;
        const rowCount = Math.min(rowsPerPage, maxR - startRow + 1);
        const colBottom = headerBottom + rowCount * rowH;
        shapes.push({ kind: 'rect', x, y: headerTop, w: tableW, h: headerH, gray: 0.92 });
        for (let c = 1; c <= maxC; c++) {
          const w = widths[c - 1] || 80;
          lines.push({ x: x + 4, y: PAGE_H - (headerTop + 15), size: 8.5, font: 'F2', text: E.indexToCol(c) });
          shapes.push({ kind: 'line', x1: x, y1: headerTop, x2: x, y2: colBottom, width: 0.4, gray: 0.75 });
          x += w;
        }
        shapes.push({ kind: 'line', x1: MARGIN, y1: headerTop, x2: MARGIN + tableW, y2: headerTop, width: 0.6 });
        shapes.push({ kind: 'line', x1: MARGIN, y1: headerBottom, x2: MARGIN + tableW, y2: headerBottom, width: 0.6 });

        for (let r = startRow; r < startRow + rowCount; r++) {
          const rowTop = headerBottom + (r - startRow) * rowH;
          const baseY = PAGE_H - (rowTop + rowH - 5);
          x = MARGIN;
          for (let c = 1; c <= maxC; c++) {
            const w = widths[c - 1] || 80;
            const ref = E.rcToRef(c, r);
            const cell = sheet.cells[ref];
            if (cell) {
              const val = ev.get(ref);
              let text = cell.v === '' || cell.v == null ? '' : E.formatValue(val, cell.s || {});
              if (text && String(text).length) {
                const maxChars = Math.max(3, Math.floor((w - 6) / 4.5));
                if (text.length > maxChars) text = text.slice(0, maxChars - 1) + '…';
                const align = (cell.s && cell.s.align) || (typeof val === 'number' ? 'right' : 'left');
                let tx = x + 4;
                if (align === 'right') tx = x + w - 4 - text.length * 4.5;
                else if (align === 'center') tx = x + (w - text.length * 4.5) / 2;
                lines.push({ x: Math.max(x + 2, tx), y: baseY, size: 8.5, font: cell.s && cell.s.b ? 'F2' : 'F1', text: String(text), gray: E.isErr(val) ? 0.6 : 0.1 });
              }
            }
            x += w;
          }
          shapes.push({ kind: 'line', x1: MARGIN, y1: rowTop + rowH, x2: MARGIN + tableW, y2: rowTop + rowH, width: 0.3, gray: 0.8 });
        }
        shapes.push({ kind: 'line', x1: MARGIN, y1: colBottom, x2: MARGIN + tableW, y2: colBottom, width: 0.6 });
        pages.push({ title, lines, shapes, footer: name + ' — ' + sheet.name });
      });
    });

    if (!pages.length) pages.push({ title: name, lines: [{ x: MARGIN, y: PAGE_H - MARGIN, size: 10, font: 'F1', text: 'Document vide' }], shapes: [], footer: name });

    // Construction des objets PDF
    const objects = [];
    const addObj = (body) => { objects.push(body); return objects.length; };
    const catalogId = addObj(null); // remplacé plus tard
    const pagesId = addObj(null);
    const font1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const font2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const pageIds = [];
    pages.forEach((pg) => {
      let ops = '0.1 0.1 0.1 rg ';
      pg.lines.forEach((ln) => {
        const gray = typeof ln.gray === 'number' ? ln.gray : 0.1;
        ops += gray + ' g BT /' + ln.font + ' ' + ln.size + ' Tf ' + ln.x.toFixed(1) + ' ' + ln.y.toFixed(1) + ' Td ' + pdfStr(ln.text) + ' Tj ET ';
      });
      pg.shapes.forEach((sh) => {
        const gray = typeof sh.gray === 'number' ? sh.gray : 0.2;
        if (sh.kind === 'line') {
          ops += gray + ' G ' + (sh.width || 0.5) + ' w ' + sh.x1.toFixed(1) + ' ' + (PAGE_H - (sh.y1 || 0)).toFixed(1) + ' m ' + sh.x2.toFixed(1) + ' ' + (PAGE_H - sh.y2).toFixed(1) + ' l S ';
        } else if (sh.kind === 'rect') {
          ops += gray + ' g ' + sh.x.toFixed(1) + ' ' + (PAGE_H - sh.y - sh.h).toFixed(1) + ' ' + sh.w.toFixed(1) + ' ' + sh.h.toFixed(1) + ' re f ';
        }
      });
      const content = latin1Bytes(ops);
      const contentId = addObj('<< /Length ' + content.length + ' >>\nstream\n' + ops + '\nendstream');
      const pageId = addObj('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] /Resources << /Font << /F1 ' + font1 + ' 0 R /F2 ' + font2 + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>');
      pageIds.push(pageId);
    });
    objects[catalogId - 1] = '<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>';
    objects[pagesId - 1] = '<< /Type /Pages /Kids [' + pageIds.map((id) => id + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>';

    // Assemblage avec table xref
    const chunks = [];
    let offset = 0;
    const push = (s) => { const b = latin1Bytes(s); chunks.push(b); offset += b.length; };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const offsets = [0];
    objects.forEach((body, i) => {
      offsets.push(offset);
      push((i + 1) + ' 0 obj\n' + body + '\nendobj\n');
    });
    const xrefPos = offset;
    let xref = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    push(xref);
    push('trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    const out = new Uint8Array(offset);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
  }

  const api = { exportPdf };
  global.ElenPdf = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
