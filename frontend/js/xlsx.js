/* Elen Sheets — fichiers .xlsx et .csv (ZIP + XML, sans dépendance) */
(function (global) {
  'use strict';
  const E = global.ElenEngine || (typeof require !== 'undefined' ? require('./engine.js') : null);

  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');

  // ---------- CRC32 ----------
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  async function deflateRaw(u8) {
    if (typeof CompressionStream === 'undefined' || typeof Blob === 'undefined') return { data: u8, method: 0 };
    try {
      const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      return { data: new Uint8Array(buf), method: 8 };
    } catch (e) {
      return { data: u8, method: 0 };
    }
  }
  async function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Décompression non prise en charge par ce navigateur');
    const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // ---------- Écrire un ZIP ----------
  function writeU16(view, off, v) { view.setUint16(off, v, true); }
  function writeU32(view, off, v) { view.setUint32(off, v, true); }

  async function zipWrite(files) {
    const chunks = [];
    const central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(raw);
      const { data, method } = await deflateRaw(raw);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      writeU32(lv, 0, 0x04034b50);
      writeU16(lv, 4, 20);
      writeU16(lv, 6, 0x0800);
      writeU16(lv, 8, method);
      writeU16(lv, 10, dosTime);
      writeU16(lv, 12, dosDate);
      writeU32(lv, 14, crc);
      writeU32(lv, 18, data.length);
      writeU32(lv, 22, raw.length);
      writeU16(lv, 26, nameBytes.length);
      writeU16(lv, 28, 0);
      local.set(nameBytes, 30);
      chunks.push(local, data);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      writeU32(cv, 0, 0x02014b50);
      writeU16(cv, 4, 20);
      writeU16(cv, 6, 20);
      writeU16(cv, 8, 0x0800);
      writeU16(cv, 10, method);
      writeU16(cv, 12, dosTime);
      writeU16(cv, 14, dosDate);
      writeU32(cv, 16, crc);
      writeU32(cv, 20, data.length);
      writeU32(cv, 24, raw.length);
      writeU16(cv, 28, nameBytes.length);
      writeU16(cv, 30, 0);
      writeU16(cv, 32, 0);
      writeU16(cv, 34, 0);
      writeU16(cv, 36, 0);
      writeU32(cv, 38, 0);
      writeU32(cv, 42, offset);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += local.length + data.length;
    }

    let cdSize = 0;
    for (const c of central) cdSize += c.length;
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    writeU32(ev, 0, 0x06054b50);
    writeU16(ev, 4, 0);
    writeU16(ev, 6, 0);
    writeU16(ev, 8, central.length);
    writeU16(ev, 10, central.length);
    writeU32(ev, 12, cdSize);
    writeU32(ev, 16, offset);
    writeU16(ev, 20, 0);

    const out = new Uint8Array(offset + cdSize + 22);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    for (const c of central) { out.set(c, p); p += c.length; }
    out.set(eocd, p);
    return out;
  }

  // ---------- Lire un ZIP ----------
  async function zipRead(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Fichier ZIP invalide');
    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const entries = new Map();
    for (let i = 0; i < count; i++) {
      if (view.getUint32(p, true) !== 0x02014b50) throw new Error('Répertoire ZIP invalide');
      const method = view.getUint16(p + 10, true);
      const compSize = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const localOffset = view.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
      entries.set(name, { method, compSize, localOffset });
      p += 46 + nameLen + extraLen + commentLen;
    }
    const out = new Map();
    for (const [name, info] of entries) {
      const lv = new DataView(arrayBuffer, info.localOffset, 30);
      const nameLen = lv.getUint16(26, true);
      const extraLen = lv.getUint16(28, true);
      const start = info.localOffset + 30 + nameLen + extraLen;
      const data = u8.subarray(start, start + info.compSize);
      if (info.method === 0) out.set(name, data);
      else if (info.method === 8) out.set(name, await inflateRaw(data));
      else throw new Error('Compression ZIP non prise en charge');
    }
    return out;
  }

  // ---------- Outils XML ----------
  function xmlEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function hexColor(c) {
    if (!c) return null;
    let h = String(c).replace('#', '').trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return 'FF' + h.toUpperCase();
  }
  function colorFromRgb(rgb) {
    if (!rgb) return null;
    let h = String(rgb).replace(/^FF/i, '');
    if (h === '00000000' || h === '') return null;
    return '#' + h.slice(-6).toUpperCase();
  }
  function XML(text) {
    return new DOMParser().parseFromString(text, 'application/xml');
  }
  function safeSheetName(name, used) {
    let n = String(name || 'Feuille').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Feuille';
    let base = n; let k = 2;
    while (used.has(n.toLowerCase())) { n = (base.slice(0, 28) + ' ' + k).trim(); k++; }
    used.add(n.toLowerCase());
    return n;
  }

  // ---------- Styles XLSX ----------
  function buildStyles(sheetList) {
    const numFmts = [];
    const customFmt = new Map();
    let nextFmtId = 164;
    const getCustomFmt = (code) => {
      if (customFmt.has(code)) return customFmt.get(code);
      const id = nextFmtId++;
      customFmt.set(code, id);
      numFmts.push({ id, code });
      return id;
    };
    const fonts = [{ b: false, i: false, u: false, color: null }];
    const fontsMap = new Map([[JSON.stringify(fonts[0]), 0]]);
    const fills = [null, 'gray125'];
    const fillsMap = new Map();
    const xfs = [{ numFmtId: 0, fontId: 0, fillId: 0, align: null }];
    const xfsMap = new Map([[JSON.stringify(xfs[0]), 0]]);
    const cellStyle = new Map();

    function numFmtId(style) {
      const fmt = style.fmt || 'general';
      const d = Number.isInteger(style.dec) ? style.dec : 2;
      if (fmt === 'general') return 0;
      if (fmt === 'date') return getCustomFmt('dd/mm/yyyy');
      if (fmt === 'currency') return getCustomFmt('#,##0.' + '0'.repeat(Math.max(0, Math.min(6, d))) + '" FCFA"');
      if (fmt === 'percent') {
        if (d === 2) return 10;
        return getCustomFmt(d === 0 ? '0%' : '0.' + '0'.repeat(d) + '%');
      }
      if (fmt === 'number') {
        if (d === 2) return 4;
        if (d === 0) return 3;
        return getCustomFmt('#,##0.' + '0'.repeat(d));
      }
      return 0;
    }

    function styleIndex(style) {
      if (!style) return 0;
      const key = [style.b ? 1 : 0, style.i ? 1 : 0, style.u ? 1 : 0, style.color || '', style.bg || '', style.fmt || '', style.dec == null ? '' : style.dec, style.align || ''].join('|');
      if (cellStyle.has(key)) return cellStyle.get(key);
      const font = { b: !!style.b, i: !!style.i, u: !!style.u, color: style.color || null };
      const fk = JSON.stringify(font);
      if (!fontsMap.has(fk)) { fontsMap.set(fk, fonts.length); fonts.push(font); }
      let fillId = 0;
      if (style.bg) {
        const bk = String(style.bg).toLowerCase();
        if (!fillsMap.has(bk)) { fillsMap.set(bk, fills.length); fills.push(bk); }
        fillId = fillsMap.get(bk);
      }
      const align = ['left', 'center', 'right'].includes(style.align) ? style.align : null;
      const xf = { numFmtId: numFmtId(style), fontId: fontsMap.get(fk), fillId, align };
      const xk = JSON.stringify(xf);
      if (!xfsMap.has(xk)) { xfsMap.set(xk, xfs.length); xfs.push(xf); }
      const idx = xfsMap.get(xk);
      cellStyle.set(key, idx);
      return idx;
    }

    // collecter tous les styles utilisés
    for (const sheet of sheetList) {
      for (const ref in sheet.cells || {}) {
        const c = sheet.cells[ref];
        if (c && c.s) styleIndex(c.s);
      }
    }

    const fontXml = fonts.map((f) => {
      let s = '<font>';
      if (f.b) s += '<b/>';
      if (f.i) s += '<i/>';
      if (f.u) s += '<u/>';
      s += '<sz val="11"/>';
      const col = hexColor(f.color);
      if (col) s += '<color rgb="' + col + '"/>';
      s += '<name val="Calibri"/></font>';
      return s;
    }).join('');

    const fillXml = fills.map((f) => {
      if (!f) return '<fill><patternFill patternType="none"/></fill>';
      if (f === 'gray125') return '<fill><patternFill patternType="gray125"/></fill>';
      return '<fill><patternFill patternType="solid"><fgColor rgb="' + hexColor(f) + '"/><bgColor indexed="64"/></patternFill></fill>';
    }).join('');

    const xfXml = xfs.map((x) => {
      let s = '<xf numFmtId="' + x.numFmtId + '" fontId="' + x.fontId + '" fillId="' + x.fillId + '" borderId="0" xfId="0"';
      if (x.numFmtId) s += ' applyNumberFormat="1"';
      if (x.fontId) s += ' applyFont="1"';
      if (x.fillId) s += ' applyFill="1"';
      if (x.align) { s += ' applyAlignment="1"><alignment horizontal="' + x.align + '"/></xf>'; }
      else s += '/>';
      return s;
    }).join('');

    const numFmtsXml = numFmts.length
      ? '<numFmts count="' + numFmts.length + '">' + numFmts.map((n) => '<numFmt numFmtId="' + n.id + '" formatCode="' + xmlEsc(n.code) + '"/>').join('') + '</numFmts>'
      : '';

    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + numFmtsXml +
      '<fonts count="' + fonts.length + '">' + fontXml + '</fonts>' +
      '<fills count="' + fills.length + '">' + fillXml + '</fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + xfs.length + '">' + xfXml + '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>';
    return { xml, styleIndex };
  }

  // ---------- Export XLSX ----------
  async function exportXlsx(sheets) {
    const usedNames = new Set();
    const list = sheets.map((s) => ({ ...s, exportName: safeSheetName(s.name, usedNames) }));
    const { xml: stylesXml, styleIndex } = buildStyles(list);

    const files = [];
    const sheetOverrides = [];
    let workbookSheets = '';
    let rels = '';

    list.forEach((sheet, i) => {
      const n = i + 1;
      const ev = E.createEvaluator(sheet);
      const cells = sheet.cells || {};
      const rowsMap = new Map();
      let maxR = 0, maxC = 0;
      for (const ref in cells) {
        const rc = E.refToRC(ref);
        if (!rc) continue;
        maxR = Math.max(maxR, rc.r); maxC = Math.max(maxC, rc.c);
        if (!rowsMap.has(rc.r)) rowsMap.set(rc.r, []);
        rowsMap.get(rc.r).push({ rc, cell: cells[ref] });
      }
      const rowNums = [...rowsMap.keys()].sort((a, b) => a - b);
      let sheetData = '';
      for (const r of rowNums) {
        const rowCells = rowsMap.get(r).sort((a, b) => a.rc.c - b.rc.c);
        sheetData += '<row r="' + r + '">';
        for (const { rc, cell } of rowCells) {
          const ref = E.rcToRef(rc.c, rc.r);
          const raw = cell.v == null ? '' : String(cell.v);
          if (raw === '' && !cell.s) continue;
          const sIdx = styleIndex(cell.s);
          const sAttr = sIdx ? ' s="' + sIdx + '"' : '';
          if (raw[0] === '=') {
            const val = ev.get(ref);
            let tAttr = '', vXml = '';
            if (E.isErr(val)) { tAttr = ' t="e"'; vXml = '<v>' + xmlEsc(val.err) + '</v>'; }
            else if (typeof val === 'number' && isFinite(val)) vXml = '<v>' + val + '</v>';
            else if (typeof val === 'boolean') { tAttr = ' t="b"'; vXml = '<v>' + (val ? 1 : 0) + '</v>'; }
            else if (typeof val === 'string' && val !== '') { tAttr = ' t="str"'; vXml = '<v>' + xmlEsc(val) + '</v>'; }
            sheetData += '<c r="' + ref + '"' + sAttr + tAttr + '><f>' + xmlEsc(E.toEnglishFormula(raw.slice(1))) + '</f>' + vXml + '</c>';
          } else {
            const lit = E.parseLiteral(raw);
            if (typeof lit === 'number' && isFinite(lit)) {
              sheetData += '<c r="' + ref + '"' + sAttr + '><v>' + lit + '</v></c>';
            } else if (typeof lit === 'boolean') {
              sheetData += '<c r="' + ref + '"' + sAttr + ' t="b"><v>' + (lit ? 1 : 0) + '</v></c>';
            } else {
              sheetData += '<c r="' + ref + '"' + sAttr + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(String(cell.v == null ? '' : cell.v)) + '</t></is></c>';
            }
          }
        }
        sheetData += '</row>';
      }

      let colsXml = '';
      const colW = sheet.colW || {};
      const colKeys = Object.keys(colW).filter((k) => colW[k] > 0);
      if (colKeys.length) {
        colsXml = '<cols>' + colKeys.map((k) => '<col min="' + k + '" max="' + k + '" width="' + (colW[k] / 7.2).toFixed(2) + '" customWidth="1"/>').join('') + '</cols>';
      }
      const dim = maxR && maxC ? 'A1:' + E.rcToRef(maxC, maxR) : 'A1';
      const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<dimension ref="' + dim + '"/>' + colsXml + '<sheetData>' + sheetData + '</sheetData></worksheet>';

      files.push({ name: 'xl/worksheets/sheet' + n + '.xml', data: sheetXml });
      sheetOverrides.push('<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
      workbookSheets += '<sheet name="' + xmlEsc(sheet.exportName) + '" sheetId="' + n + '" r:id="rId' + n + '"/>';
      rels += '<Relationship Id="rId' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/>';
    });

    const stylesRelId = 'rId' + (list.length + 1);
    rels += '<Relationship Id="' + stylesRelId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';

    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheetOverrides.join('') + '</Types>';

    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets>' + workbookSheets + '</sheets></workbook>';

    const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>';

    files.unshift(
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
      { name: 'xl/styles.xml', data: stylesXml }
    );

    return zipWrite(files);
  }

  // ---------- Import XLSX ----------
  const BUILTIN_FMTS = {
    0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%',
    14: 'dd/mm/yyyy', 15: 'dd-mmm-yy', 16: 'd/m/yyyy', 17: 'mmm-yy', 18: 'h:mm AM/PM',
    19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 49: '@'
  };
  function decimalsOf(code) {
    const m = /\.([0#]+)/.exec(code);
    return m ? m[1].length : 0;
  }
  function fmtFromCode(code) {
    if (!code) return { fmt: 'general' };
    const c = String(code);
    const clean = c.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
    if (/[yYdD]/.test(clean) && /[mM]/.test(clean) && !/[#0]/.test(clean)) return { fmt: 'date' };
    if (c.includes('%')) return { fmt: 'percent', dec: decimalsOf(c) };
    if (/fcfa|xaf|€|\$|£/i.test(c)) return { fmt: 'currency', dec: decimalsOf(c) };
    if (/[0#]/.test(clean)) {
      const dec = decimalsOf(c);
      return { fmt: 'number', dec };
    }
    return { fmt: 'general' };
  }

  function parseStylesXml(xmlText) {
    const doc = XML(xmlText);
    const custom = {};
    const numFmtEls = doc.getElementsByTagName('numFmt');
    for (const el of numFmtEls) custom[el.getAttribute('numFmtId')] = el.getAttribute('formatCode');
    const fonts = [];
    const fontEls = doc.getElementsByTagName('font');
    for (const el of fontEls) {
      const has = (tag) => el.getElementsByTagName(tag).length > 0;
      const colorEl = el.getElementsByTagName('color')[0];
      fonts.push({ b: has('b'), i: has('i'), u: has('u'), color: colorEl ? colorFromRgb(colorEl.getAttribute('rgb')) : null });
    }
    const fills = [];
    const fillEls = doc.getElementsByTagName('fill');
    for (const el of fillEls) {
      const pf = el.getElementsByTagName('patternFill')[0];
      let color = null;
      if (pf && /solid/i.test(pf.getAttribute('patternType') || '')) {
        const fg = pf.getElementsByTagName('fgColor')[0];
        color = fg ? colorFromRgb(fg.getAttribute('rgb')) : null;
      }
      fills.push(color);
    }
    const xfs = [];
    const xfParent = doc.getElementsByTagName('cellXfs')[0];
    if (xfParent) {
      for (const el of xfParent.getElementsByTagName('xf')) {
        const al = el.getElementsByTagName('alignment')[0];
        xfs.push({
          numFmtId: el.getAttribute('numFmtId') || '0',
          fontId: parseInt(el.getAttribute('fontId') || '0', 10),
          fillId: parseInt(el.getAttribute('fillId') || '0', 10),
          align: al ? al.getAttribute('horizontal') : null
        });
      }
    }
    return { custom, fonts, fills, xfs };
  }
  function styleFromXf(xf, styles) {
    if (!xf) return undefined;
    const s = {};
    const font = styles.fonts[xf.fontId];
    if (font) {
      if (font.b) s.b = true;
      if (font.i) s.i = true;
      if (font.u) s.u = true;
      if (font.color) s.color = font.color;
    }
    const fill = styles.fills[xf.fillId];
    if (fill) s.bg = fill;
    if (['left', 'center', 'right'].includes(xf.align)) s.align = xf.align;
    const code = styles.custom[xf.numFmtId] || BUILTIN_FMTS[xf.numFmtId] || '';
    const f = fmtFromCode(code);
    if (f.fmt !== 'general') { s.fmt = f.fmt; if (f.dec !== undefined && f.fmt !== 'date' && f.fmt !== 'currency') s.dec = f.dec; }
    return Object.keys(s).length ? s : undefined;
  }

  async function importXlsx(arrayBuffer, fileName) {
    const files = await zipRead(arrayBuffer);
    const readText = (name) => {
      const f = files.get(name.replace(/^\/+/, ''));
      return f ? dec.decode(f) : null;
    };

    // chaînes partagées
    const shared = [];
    const ssText = readText('xl/sharedStrings.xml');
    if (ssText) {
      const doc = XML(ssText);
      for (const si of doc.getElementsByTagName('si')) {
        let s = '';
        for (const t of si.getElementsByTagName('t')) s += t.textContent;
        shared.push(s);
      }
    }

    // styles
    let styles = { custom: {}, fonts: [], fills: [], xfs: [] };
    const stylesText = readText('xl/styles.xml');
    if (stylesText) { try { styles = parseStylesXml(stylesText); } catch (e) { /* styles ignorés */ } }

    // relations du classeur
    const relMap = {};
    const relsText = readText('xl/_rels/workbook.xml.rels');
    if (relsText) {
      const doc = XML(relsText);
      for (const rel of doc.getElementsByTagName('Relationship')) {
        relMap[rel.getAttribute('Id')] = rel.getAttribute('Target');
      }
    }
    const wbText = readText('xl/workbook.xml');
    if (!wbText) throw new Error('Classeur XLSX invalide');
    const wbDoc = XML(wbText);
    const sheetDefs = [];
    for (const sh of wbDoc.getElementsByTagName('sheet')) {
      const rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let target = relMap[rid] || '';
      if (target.startsWith('/')) target = target.slice(1);
      else if (!target.startsWith('xl/')) target = 'xl/' + target;
      sheetDefs.push({ name: sh.getAttribute('name') || 'Feuille', path: target });
    }
    if (!sheetDefs.length) throw new Error('Aucune feuille dans le classeur');

    const sheets = [];
    let idx = 0;
    for (const def of sheetDefs) {
      idx++;
      const xmlText = readText(def.path) || readText('xl/worksheets/sheet' + idx + '.xml');
      const sheet = {
        id: 'imp' + Math.random().toString(36).slice(2, 10),
        name: def.name.slice(0, 40),
        rows: 100, cols: 26, cells: {}, colW: {}, rowH: {}
      };
      if (xmlText) {
        const doc = XML(xmlText);
        // largeurs de colonnes
        const colEls = doc.getElementsByTagName('col');
        for (const col of colEls) {
          const w = parseFloat(col.getAttribute('width') || '0');
          if (w > 0) {
            const mn = parseInt(col.getAttribute('min') || '0', 10), mx = Math.min(parseInt(col.getAttribute('max') || '0', 10), 200);
            for (let c = mn; c <= mx; c++) sheet.colW[c] = Math.round(w * 7.2);
          }
        }
        let maxR = 1, maxC = 1;
        let lastRow = 0;
        for (const rowEl of doc.getElementsByTagName('row')) {
          const rAttr = parseInt(rowEl.getAttribute('r') || '0', 10);
          const r = rAttr || lastRow + 1;
          lastRow = r;
          let autoC = 0;
          for (const cEl of rowEl.getElementsByTagName('c')) {
            const refAttr = cEl.getAttribute('r');
            let rc = refAttr ? E.refToRC(refAttr) : null;
            if (!rc) { autoC++; rc = { r, c: autoC }; } else autoC = rc.c;
            maxR = Math.max(maxR, rc.r); maxC = Math.max(maxC, rc.c);
            const t = cEl.getAttribute('t') || 'n';
            const sIdx = cEl.getAttribute('s');
            let raw = '';
            const fEl = cEl.getElementsByTagName('f')[0];
            if (fEl && fEl.textContent) {
              raw = '=' + fEl.textContent;
            } else if (t === 's') {
              const v = cEl.getElementsByTagName('v')[0];
              const n = v ? parseInt(v.textContent, 10) : -1;
              raw = shared[n] !== undefined ? shared[n] : '';
            } else if (t === 'inlineStr') {
              let s = '';
              for (const tnode of cEl.getElementsByTagName('t')) s += tnode.textContent;
              raw = s;
            } else if (t === 'str') {
              const v = cEl.getElementsByTagName('v')[0];
              raw = v ? v.textContent : '';
            } else if (t === 'b') {
              const v = cEl.getElementsByTagName('v')[0];
              raw = v && v.textContent === '1' ? 'VRAI' : 'FAUX';
            } else if (t === 'e') {
              const v = cEl.getElementsByTagName('v')[0];
              raw = v ? v.textContent : '';
            } else {
              const v = cEl.getElementsByTagName('v')[0];
              raw = v ? v.textContent : '';
            }
            if (raw === '') continue;
            const style = sIdx != null ? styleFromXf(styles.xfs[parseInt(sIdx, 10)], styles) : undefined;
            const ref = E.rcToRef(rc.c, rc.r);
            const cell = { v: raw };
            if (style) cell.s = style;
            sheet.cells[ref] = cell;
          }
        }
        sheet.rows = Math.max(100, maxR + 20);
        sheet.cols = Math.max(26, Math.min(120, maxC + 6));
      }
      sheets.push(sheet);
    }
    return { name: String(fileName || 'Classeur').replace(/\.[^.]+$/, ''), sheets };
  }

  // ---------- CSV ----------
  function csvField(s) {
    s = String(s == null ? '' : s);
    if (/[";\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function exportCsv(sheet, ev) {
    const cells = sheet.cells || {};
    const evaluator = ev || E.createEvaluator(sheet);
    let maxR = 1, maxC = 1;
    for (const ref in cells) {
      const rc = E.refToRC(ref);
      if (rc) { maxR = Math.max(maxR, rc.r); maxC = Math.max(maxC, rc.c); }
    }
    const lines = [];
    for (let r = 1; r <= maxR; r++) {
      const row = [];
      for (let c = 1; c <= maxC; c++) {
        const ref = E.rcToRef(c, r);
        const cell = cells[ref];
        const val = cell ? evaluator.get(ref) : null;
        row.push(csvField(cell ? E.formatValue(val, cell.s || {}) : ''));
      }
      lines.push(row.join(';'));
    }
    return '\uFEFF' + lines.join('\r\n');
  }
  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const firstLine = text.split(/\r?\n/, 1)[0];
    const count = (ch) => (firstLine.match(new RegExp('\\' + ch, 'g')) || []).length;
    const delim = count(';') >= count('\t') && count(';') >= count(',') ? ';' : (count('\t') > count(',') ? '\t' : ',');
    const rows = [];
    let row = [], field = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
        } else field += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === delim) { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
      else if (ch !== '\r') field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  function sheetFromCsv(text, name) {
    const rows = parseCsv(text);
    const sheet = {
      id: 'csv' + Math.random().toString(36).slice(2, 10),
      name: String(name || 'Feuille').slice(0, 40),
      rows: 100, cols: 26, cells: {}, colW: {}, rowH: {}
    };
    let maxR = 0, maxC = 0;
    rows.forEach((row, ri) => {
      row.forEach((text, ci) => {
        if (text === '') return;
        maxR = Math.max(maxR, ri + 1); maxC = Math.max(maxC, ci + 1);
        sheet.cells[E.rcToRef(ci + 1, ri + 1)] = { v: text };
      });
    });
    sheet.rows = Math.max(100, Math.min(2000, maxR + 20));
    sheet.cols = Math.max(26, Math.min(120, maxC + 6));
    return sheet;
  }

  global.ElenXlsx = { exportXlsx, importXlsx, exportCsv, parseCsv, sheetFromCsv, zipWrite, zipRead, buildStyles, crc32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.ElenXlsx;
})(typeof window !== 'undefined' ? window : globalThis);
