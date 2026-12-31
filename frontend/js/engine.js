/* Elen Sheets — moteur de formules et de formatage */
(function (global) {
  'use strict';

  const ERRORS = {
    DIV0: '#DIV/0!', NAME: '#NAME?', REF: '#REF!', VALUE: '#VALUE!',
    NUM: '#NUM!', CIRC: '#CIRC!', NA: '#N/A'
  };
  const err = (code) => ({ err: code });
  const isErr = (v) => v !== null && typeof v === 'object' && typeof v.err === 'string';

  // ---------- Références ----------
  function colToIndex(col) {
    let n = 0;
    for (const ch of col.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n;
  }
  function indexToCol(n) {
    let s = '';
    while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }
  function refToRC(ref) {
    const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(String(ref || '').trim());
    if (!m) return null;
    const r = parseInt(m[2], 10);
    if (r < 1) return null;
    return { c: colToIndex(m[1]), r };
  }
  const rcToRef = (c, r) => indexToCol(c) + r;

  // ---------- Dates (numéro de série Excel) ----------
  const DATE_EPOCH = Date.UTC(1899, 11, 30);
  function dateToSerial(d) {
    return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) - DATE_EPOCH) / 86400000;
  }
  function serialToDate(n) {
    return new Date(DATE_EPOCH + Math.round(n * 86400000));
  }

  // ---------- Analyse lexicale ----------
  function tokenize(src) {
    const tokens = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '"') {
        let j = i + 1, s = '';
        while (j < n) {
          if (src[j] === '"') {
            if (src[j + 1] === '"') { s += '"'; j += 2; } else { j++; break; }
          } else s += src[j++];
        }
        tokens.push({ t: 'str', v: s });
        i = j;
        continue;
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
        tokens.push({ t: 'num', v: parseFloat(m[0]) });
        i += m[0].length;
        continue;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        const m = /^[A-Za-z_$][A-Za-z0-9_.$]*/.exec(src.slice(i));
        const word = m[0];
        i += word.length;
        const after = src.slice(i).match(/^\s*(.)/);
        const isCall = after && after[1] === '(';
        if (!isCall && /^\$?[A-Za-z]{1,3}\$?\d+$/.test(word)) {
          tokens.push({ t: 'ref', v: word.replace(/\$/g, '').toUpperCase() });
        } else {
          tokens.push({ t: 'ident', v: word.toUpperCase() });
        }
        continue;
      }
      const two = src.slice(i, i + 2);
      if (two === '<=' || two === '>=' || two === '<>') { tokens.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/^&=<>%'.includes(ch)) { tokens.push({ t: 'op', v: ch }); i++; continue; }
      if ('(),;:'.includes(ch)) { tokens.push({ t: 'punct', v: ch }); i++; continue; }
      throw new SyntaxError('Caractère inattendu : ' + ch);
    }
    return tokens;
  }

  // ---------- Analyse syntaxique ----------
  function parse(src) {
    const tokens = tokenize(src);
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const isPunct = (v) => peek() && peek().t === 'punct' && peek().v === v;
    const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;

    function expr() { return cmp(); }
    function cmp() {
      let a = concat();
      while (peek() && peek().t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) {
        const op = next().v; a = { t: 'bin', op, a, b: concat() };
      }
      return a;
    }
    function concat() {
      let a = add();
      while (isOp('&')) { next(); a = { t: 'bin', op: '&', a, b: add() }; }
      return a;
    }
    function add() {
      let a = mul();
      while (isOp('+') || isOp('-')) { const op = next().v; a = { t: 'bin', op, a, b: mul() }; }
      return a;
    }
    function mul() {
      let a = pow();
      while (isOp('*') || isOp('/')) { const op = next().v; a = { t: 'bin', op, a, b: pow() }; }
      return a;
    }
    function pow() {
      let a = unary();
      if (isOp('^')) { next(); a = { t: 'bin', op: '^', a, b: pow() }; }
      return a;
    }
    function unary() {
      if (isOp('+') || isOp('-')) { const op = next().v; return { t: 'un', op, a: unary() }; }
      return postfix();
    }
    function postfix() {
      let a = primary();
      while (isOp('%')) { next(); a = { t: 'pct', a }; }
      return a;
    }
    function primary() {
      const tk = next();
      if (!tk) throw new SyntaxError('Formule incomplète');
      if (tk.t === 'num') return { t: 'num', v: tk.v };
      if (tk.t === 'str') return { t: 'str', v: tk.v };
      if (tk.t === 'ref') {
        if (isPunct(':')) {
          next();
          const tk2 = next();
          if (!tk2 || tk2.t !== 'ref') throw new SyntaxError('Plage invalide');
          return { t: 'range', a: tk.v, b: tk2.v };
        }
        return { t: 'ref', ref: tk.v };
      }
      if (tk.t === 'ident') {
        if (isPunct('(')) {
          next();
          const args = [];
          if (!isPunct(')')) {
            for (;;) {
              if (isPunct(',') || isPunct(';')) { args.push(null); next(); continue; }
              args.push(expr());
              if (isPunct(',') || isPunct(';')) { next(); continue; }
              break;
            }
          }
          if (!isPunct(')')) throw new SyntaxError('Parentèse fermante manquante');
          next();
          return { t: 'fn', name: tk.v, args };
        }
        if (tk.v === 'TRUE' || tk.v === 'VRAI') return { t: 'bool', v: true };
        if (tk.v === 'FALSE' || tk.v === 'FAUX') return { t: 'bool', v: false };
        throw new SyntaxError('Nom inconnu : ' + tk.v);
      }
      if (tk.t === 'punct' && tk.v === '(') {
        const e = expr();
        if (!isPunct(')')) throw new SyntaxError('Parentèse fermante manquante');
        next();
        return e;
      }
      throw new SyntaxError('Formule invalide');
    }

    const ast = expr();
    if (pos < tokens.length) throw new SyntaxError('Formule invalide');
    return ast;
  }

  // Convertit une formule française en formule anglaise (pour l'export .xlsx)
  function toEnglishFormula(src) {
    let tokens;
    try { tokens = tokenize(src); } catch (e) { return src; }
    let out = '';
    for (const tk of tokens) {
      if (tk.t === 'str') out += '"' + tk.v.replace(/"/g, '""') + '"';
      else if (tk.t === 'num') out += String(tk.v);
      else if (tk.t === 'ref') out += tk.v;
      else if (tk.t === 'ident') {
        const info = FUNC_INFO[tk.v];
        out += info ? info.canonical : tk.v;
      } else if (tk.t === 'punct' && tk.v === ';') out += ',';
      else out += tk.v;
    }
    return out;
  }

  // ---------- Valeurs ----------
  function parseNum(s) {
    if (typeof s !== 'string') return null;
    const t = s.trim();
    if (/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return parseFloat(t);
    if (/^-?\d+,\d+$/.test(t)) return parseFloat(t.replace(',', '.'));
    return null;
  }
  function parseLiteral(raw) {
    if (raw == null) return null;
    const s = String(raw);
    if (s === '') return null;
    const up = s.trim().toUpperCase();
    if (up === 'TRUE' || up === 'VRAI') return true;
    if (up === 'FALSE' || up === 'FAUX') return false;
    const pct = /^(-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|-?\d+,\d+)\s*%$/.exec(s.trim());
    if (pct) { const n = parseNum(pct[1]); return n === null ? s : n / 100; }
    const n = parseNum(s);
    return n === null ? s : n;
  }
  function toNum(v) {
    if (isErr(v)) return v;
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') {
      const n = parseNum(v);
      return n === null ? err(ERRORS.VALUE) : n;
    }
    if (v && v.kind === 'range') return err(ERRORS.VALUE);
    return err(ERRORS.VALUE);
  }
  function toText(v) {
    if (isErr(v)) return v.err;
    if (v === null || v === undefined) return '';
    if (typeof v === 'boolean') return v ? 'VRAI' : 'FAUX';
    if (typeof v === 'number') return formatGeneral(v);
    if (v && v.kind === 'range') return toText(v.values[0] === undefined ? null : v.values[0]);
    return String(v);
  }
  function compare(a, b) {
    if (a === undefined) a = null;
    if (b === undefined) b = null;
    if (a === null) a = '';
    if (b === null) b = '';
    if (typeof a === 'boolean') a = a ? 1 : 0;
    if (typeof b === 'boolean') b = b ? 1 : 0;
    if (typeof a === 'string' && typeof b === 'string') {
      const x = a.toLowerCase(), y = b.toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    }
    if (typeof a === 'number' && typeof b === 'string') {
      const n = parseNum(b);
      if (n !== null) b = n; else { a = formatGeneral(a); return compare(a, b); }
    }
    if (typeof a === 'string' && typeof b === 'number') {
      const n = parseNum(a);
      if (n !== null) a = n; else { b = formatGeneral(b); return compare(a, b); }
    }
    return a < b ? -1 : a > b ? 1 : 0;
  }
  function truthy(v) {
    if (isErr(v)) return false;
    if (v && v.kind === 'range') v = v.values[0];
    if (v === null || v === undefined || v === '') return false;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    return true;
  }

  // ---------- Fonctions ----------
  const FUNCS = {};
  const FUNC_INFO = {};
  function def(names, fn) {
    const list = names.split(' ');
    const canonical = list[0];
    list.forEach((n) => { FUNCS[n] = fn; FUNC_INFO[n] = { canonical, fn }; });
  }
  const flat = (args) => {
    const out = [];
    for (const a of args) {
      if (a === undefined) { out.push(null); continue; }
      if (a && a.kind === 'range') for (const v of a.values) out.push(v);
      else out.push(a);
    }
    return out;
  };
  function firstErr(list) { for (const v of list) if (isErr(v)) return v; return null; }
  function nums(list) {
    const out = [];
    for (const v of list) { if (isErr(v)) return v; if (typeof v === 'number') out.push(v); }
    return out;
  }
  function argN(args, i, fallback) {
    const v = args[i];
    if (v === undefined || v === null) return fallback === undefined ? 0 : fallback;
    if (v && v.kind === 'range') return err(ERRORS.VALUE);
    return toNum(v);
  }
  function argT(args, i) {
    const v = args[i];
    if (v === undefined || v === null) return '';
    if (v && v.kind === 'range') return err(ERRORS.VALUE);
    if (isErr(v)) return v;
    return toText(v);
  }

  const roundTo = (x, d) => {
    const f = Math.pow(10, d);
    const r = Math.sign(x) * Math.round(Math.abs(x) * f + 1e-12) / f;
    return r;
  };

  def('SUM SOMME', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    let s = 0; for (const v of list) if (typeof v === 'number') s += v;
    return s;
  });
  def('AVERAGE MOYENNE', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    const ns = []; for (const v of list) if (typeof v === 'number') ns.push(v);
    if (!ns.length) return err(ERRORS.DIV0);
    return ns.reduce((a, b) => a + b, 0) / ns.length;
  });
  def('MIN', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    const ns = []; for (const v of list) if (typeof v === 'number') ns.push(v);
    return ns.length ? Math.min(...ns) : 0;
  });
  def('MAX', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    const ns = []; for (const v of list) if (typeof v === 'number') ns.push(v);
    return ns.length ? Math.max(...ns) : 0;
  });
  def('COUNT NB', (args) => {
    const ns = nums(flat(args)); if (isErr(ns)) return ns; return ns.length;
  });
  def('COUNTA NBVAL', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    let n = 0; for (const v of list) if (v !== null && v !== undefined && v !== '') n++;
    return n;
  });
  def('COUNTBLANK NB.VIDE', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    let n = 0; for (const v of list) if (v === null || v === undefined || v === '') n++;
    return n;
  });
  def('PRODUCT PRODUIT', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    let p = 1, any = false;
    for (const v of list) if (typeof v === 'number') { p *= v; any = true; }
    return any ? p : 0;
  });
  def('MEDIAN MEDIANE', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    const ns = []; for (const v of list) if (typeof v === 'number') ns.push(v);
    if (!ns.length) return err(ERRORS.NUM);
    ns.sort((a, b) => a - b);
    const m = Math.floor(ns.length / 2);
    return ns.length % 2 ? ns[m] : (ns[m - 1] + ns[m]) / 2;
  });
  def('ROUND ARRONDI', (args) => {
    const x = argN(args, 0), d = argN(args, 1, 0);
    if (isErr(x)) return x; if (isErr(d)) return d;
    return roundTo(x, Math.trunc(d));
  });
  def('ROUNDUP ARRONDI.SUP', (args) => {
    const x = argN(args, 0), d = argN(args, 1, 0);
    if (isErr(x)) return x; if (isErr(d)) return d;
    const f = Math.pow(10, Math.trunc(d));
    return Math.sign(x) * Math.ceil(Math.abs(x) * f - 1e-12) / f;
  });
  def('ROUNDDOWN ARRONDI.INF', (args) => {
    const x = argN(args, 0), d = argN(args, 1, 0);
    if (isErr(x)) return x; if (isErr(d)) return d;
    const f = Math.pow(10, Math.trunc(d));
    return Math.sign(x) * Math.floor(Math.abs(x) * f + 1e-12) / f;
  });
  def('ABS', (args) => { const x = argN(args, 0); return isErr(x) ? x : Math.abs(x); });
  def('SQRT RACINE', (args) => { const x = argN(args, 0); if (isErr(x)) return x; return x < 0 ? err(ERRORS.NUM) : Math.sqrt(x); });
  def('INT ENT', (args) => { const x = argN(args, 0); return isErr(x) ? x : Math.floor(x); });
  def('MOD', (args) => {
    const x = argN(args, 0), y = argN(args, 1);
    if (isErr(x)) return x; if (isErr(y)) return y;
    if (y === 0) return err(ERRORS.DIV0);
    return x - y * Math.floor(x / y);
  });
  def('POWER PUISSANCE', (args) => {
    const x = argN(args, 0), y = argN(args, 1);
    if (isErr(x)) return x; if (isErr(y)) return y;
    const r = Math.pow(x, y);
    return isFinite(r) ? r : err(ERRORS.NUM);
  });
  def('SIGN SIGNE', (args) => { const x = argN(args, 0); return isErr(x) ? x : Math.sign(x); });
  def('EXP', (args) => { const x = argN(args, 0); return isErr(x) ? x : Math.exp(x); });
  def('LN', (args) => { const x = argN(args, 0); if (isErr(x)) return x; return x <= 0 ? err(ERRORS.NUM) : Math.log(x); });
  def('LOG10', (args) => { const x = argN(args, 0); if (isErr(x)) return x; return x <= 0 ? err(ERRORS.NUM) : Math.log10(x); });
  def('PI', () => Math.PI);

  def('AND ET', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    let any = false;
    for (const v of list) { if (v === null || v === '') continue; any = true; if (!truthy(v)) return false; }
    return any;
  });
  def('OR OU', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    let any = false;
    for (const v of list) { if (v === null || v === '') continue; any = true; if (truthy(v)) return true; }
    return false;
  });
  def('NOT NON', (args) => { return !truthy(args[0]); });
  def('IF SI', (args) => {
    if (isErr(args[0])) return args[0];
    if (truthy(args[0])) return args[1] === undefined ? true : args[1];
    return args[2] === undefined ? false : args[2];
  });
  def('IFERROR SI.ERREUR', (args) => {
    const v = args[0];
    if (isErr(v)) return args[1] === undefined ? '' : args[1];
    return v === undefined ? '' : v;
  });

  def('LEN NBCAR', (args) => { const t = argT(args, 0); return isErr(t) ? t : t.length; });
  def('UPPER MAJUSCULE', (args) => { const t = argT(args, 0); return isErr(t) ? t : t.toUpperCase(); });
  def('LOWER MINUSCULE', (args) => { const t = argT(args, 0); return isErr(t) ? t : t.toLowerCase(); });
  def('TRIM SUPPRESPACE', (args) => { const t = argT(args, 0); return isErr(t) ? t : t.trim().replace(/\s+/g, ' '); });
  def('LEFT GAUCHE', (args) => {
    const t = argT(args, 0), n = argN(args, 1, 1);
    if (isErr(t)) return t; if (isErr(n)) return n;
    return t.slice(0, Math.max(0, Math.trunc(n)));
  });
  def('RIGHT DROITE', (args) => {
    const t = argT(args, 0), count = argN(args, 1, 1);
    if (isErr(t)) return t; if (isErr(count)) return count;
    const n = Math.max(0, Math.trunc(count));
    return n === 0 ? '' : t.slice(-n);
  });
  def('MID STXT', (args) => {
    const t = argT(args, 0), start = argN(args, 1, 1), len = argN(args, 2, 0);
    if (isErr(t)) return t; if (isErr(start)) return start; if (isErr(len)) return len;
    const i = Math.trunc(start);
    if (i < 1) return err(ERRORS.VALUE);
    return t.substr(i - 1, Math.max(0, Math.trunc(len)));
  });
  def('CONCAT CONCATENER', (args) => {
    const list = flat(args); const e = firstErr(list); if (e) return e;
    return list.map(toText).join('');
  });
  def('VALUE CNUM', (args) => {
    const v = args[0]; if (isErr(v)) return v;
    if (typeof v === 'number') return v;
    const n = parseNum(toText(v));
    return n === null ? err(ERRORS.VALUE) : n;
  });
  def('SUBSTITUTE SUBSTITUE', (args) => {
    const t = argT(args, 0), a = argT(args, 1), b = argT(args, 2);
    if (isErr(t)) return t; if (isErr(a)) return a; if (isErr(b)) return b;
    if (a === '') return t;
    return t.split(a).join(b);
  });
  def('FIND TROUVE', (args) => {
    const a = argT(args, 0), t = argT(args, 1), start = argN(args, 2, 1);
    if (isErr(a)) return a; if (isErr(t)) return t; if (isErr(start)) return start;
    const i = t.indexOf(a, Math.max(0, Math.trunc(start) - 1));
    return i < 0 ? err(ERRORS.VALUE) : i + 1;
  });
  def('SEARCH CHERCHE', (args) => {
    const a = argT(args, 0), t = argT(args, 1), start = argN(args, 2, 1);
    if (isErr(a)) return a; if (isErr(t)) return t; if (isErr(start)) return start;
    const i = t.toLowerCase().indexOf(a.toLowerCase(), Math.max(0, Math.trunc(start) - 1));
    return i < 0 ? err(ERRORS.VALUE) : i + 1;
  });
  def('REPT', (args) => {
    const t = argT(args, 0), n = argN(args, 1, 0);
    if (isErr(t)) return t; if (isErr(n)) return n;
    const k = Math.max(0, Math.trunc(n));
    return k > 10000 ? err(ERRORS.VALUE) : t.repeat(k);
  });
  def('EXACT', (args) => {
    const a = argT(args, 0), b = argT(args, 1);
    if (isErr(a)) return a; if (isErr(b)) return b;
    return a === b;
  });

  def('TODAY AUJOURDHUI', () => Math.floor(dateToSerial(new Date())));
  def('NOW MAINTENANT', () => dateToSerial(new Date()));
  def('DATE', (args) => {
    const y = argN(args, 0), m = argN(args, 1), d = argN(args, 2);
    if (isErr(y)) return y; if (isErr(m)) return m; if (isErr(d)) return d;
    return dateToSerial(new Date(Math.trunc(y), Math.trunc(m) - 1, Math.trunc(d)));
  });
  def('YEAR ANNEE', (args) => { const x = argN(args, 0); if (isErr(x)) return x; return serialToDate(x).getUTCFullYear(); });
  def('MONTH MOIS', (args) => { const x = argN(args, 0); if (isErr(x)) return x; return serialToDate(x).getUTCMonth() + 1; });
  def('DAY JOUR', (args) => { const x = argN(args, 0); if (isErr(x)) return x; return serialToDate(x).getUTCDate(); });

  // Critères de SUMIF / COUNTIF / AVERAGEIF
  function matchTextValue(v, pattern) {
    if (v === null || v === undefined || v === '') return pattern === '';
    if (typeof v === 'string') {
      if (pattern.includes('*') || pattern.includes('?')) {
        const re = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
        return re.test(v);
      }
      return v.toLowerCase() === pattern.toLowerCase();
    }
    if (typeof v === 'number') { const n = parseNum(pattern); return n !== null && n === v; }
    if (typeof v === 'boolean') return (v ? 'vrai' : 'faux') === pattern.toLowerCase();
    return false;
  }
  function matchOne(v, crit) {
    if (typeof crit === 'string') {
      const m = /^(<=|>=|<>|=|<|>)([\s\S]*)$/.exec(crit);
      if (m) {
        const op = m[1], rhs = m[2];
        if (rhs.trim() === '') {
          const blank = v === null || v === undefined || v === '';
          if (op === '=') return blank;
          if (op === '<>') return !blank;
          return false;
        }
        const num = parseNum(rhs);
        const target = num !== null ? num : rhs;
        const cmp = compare(v, target);
        switch (op) {
          case '=': return cmp === 0; case '<>': return cmp !== 0;
          case '<': return cmp < 0; case '>': return cmp > 0;
          case '<=': return cmp <= 0; case '>=': return cmp >= 0;
        }
      }
      return matchTextValue(v, crit);
    }
    if (crit === null || crit === undefined) return v === null || v === undefined || v === '';
    return compare(v, crit) === 0;
  }
  function rangeOrValue(args, i) {
    const a = args[i];
    if (a && a.kind === 'range') return a.values;
    return null;
  }

  def('COUNTIF NB.SI', (args) => {
    const values = rangeOrValue(args, 0);
    if (!values) return err(ERRORS.VALUE);
    const crit = args[1];
    if (isErr(crit)) return crit;
    let n = 0;
    for (const v of values) if (matchOne(v, crit)) n++;
    return n;
  });
  def('SUMIF SOMME.SI', (args) => {
    const values = rangeOrValue(args, 0);
    if (!values) return err(ERRORS.VALUE);
    const crit = args[1];
    if (isErr(crit)) return crit;
    const sumValues = args[2] === undefined ? values : rangeOrValue(args, 2);
    if (!sumValues) return err(ERRORS.VALUE);
    let s = 0;
    for (let i = 0; i < values.length; i++) {
      if (matchOne(values[i], crit)) { const v = sumValues[i]; if (typeof v === 'number') s += v; }
    }
    return s;
  });
  def('AVERAGEIF MOYENNE.SI', (args) => {
    const values = rangeOrValue(args, 0);
    if (!values) return err(ERRORS.VALUE);
    const crit = args[1];
    if (isErr(crit)) return crit;
    const avgValues = args[2] === undefined ? values : rangeOrValue(args, 2);
    if (!avgValues) return err(ERRORS.VALUE);
    let s = 0, n = 0;
    for (let i = 0; i < values.length; i++) {
      if (matchOne(values[i], crit)) { const v = avgValues[i]; if (typeof v === 'number') { s += v; n++; } }
    }
    return n ? s / n : err(ERRORS.DIV0);
  });
  def('VLOOKUP RECHERCHEV', (args) => {
    const lookup = args[0];
    if (isErr(lookup)) return lookup;
    const range = args[1];
    if (!range || range.kind !== 'range') return err(ERRORS.VALUE);
    const colN = argN(args, 2);
    if (isErr(colN)) return colN;
    const col = Math.trunc(colN);
    if (col < 1) return err(ERRORS.VALUE);
    if (col > range.cols) return err(ERRORS.REF);
    const approxArg = args[3];
    const approx = approxArg === undefined || approxArg === null ? true : truthy(approxArg);
    const rows = range.rows, cols = range.cols, vals = range.values;
    if (!approx) {
      for (let r = 0; r < rows; r++) {
        if (compare(vals[r * cols], lookup) === 0) {
          const v = vals[r * cols + col - 1];
          return v === null || v === undefined ? 0 : v;
        }
      }
      return err(ERRORS.NA);
    }
    let best = -1;
    for (let r = 0; r < rows; r++) {
      const k = vals[r * cols];
      if (k === null || k === undefined) continue;
      if (compare(k, lookup) <= 0) best = r; else break;
    }
    if (best < 0) return err(ERRORS.NA);
    const v = vals[best * cols + col - 1];
    return v === null || v === undefined ? 0 : v;
  });

  def('SUMIFS SOMME.SI.ENS', (args) => {
    const sumValues = args[0] && args[0].kind === 'range' ? args[0].values : null;
    if (!sumValues) return err(ERRORS.VALUE);
    const pairs = [];
    for (let i = 1; i + 1 < args.length; i += 2) {
      const r = args[i] && args[i].kind === 'range' ? args[i].values : null;
      if (!r) return err(ERRORS.VALUE);
      const c = args[i + 1];
      if (isErr(c)) return c;
      pairs.push([r, c]);
    }
    if (!pairs.length) return err(ERRORS.VALUE);
    let s = 0;
    for (let i = 0; i < sumValues.length; i++) {
      let ok = true;
      for (const [r, c] of pairs) { if (!matchOne(r[i], c)) { ok = false; break; } }
      if (ok && typeof sumValues[i] === 'number') s += sumValues[i];
    }
    return s;
  });
  def('COUNTIFS NB.SI.ENS', (args) => {
    const pairs = [];
    for (let i = 0; i + 1 < args.length; i += 2) {
      const r = args[i] && args[i].kind === 'range' ? args[i].values : null;
      if (!r) return err(ERRORS.VALUE);
      const c = args[i + 1];
      if (isErr(c)) return c;
      pairs.push([r, c]);
    }
    if (!pairs.length) return err(ERRORS.VALUE);
    const len = pairs[0][0].length;
    let n = 0;
    for (let i = 0; i < len; i++) {
      let ok = true;
      for (const [r, c] of pairs) { if (!matchOne(r[i], c)) { ok = false; break; } }
      if (ok) n++;
    }
    return n;
  });
  def('AVERAGEIFS MOYENNE.SI.ENS', (args) => {
    const avgValues = args[0] && args[0].kind === 'range' ? args[0].values : null;
    if (!avgValues) return err(ERRORS.VALUE);
    const pairs = [];
    for (let i = 1; i + 1 < args.length; i += 2) {
      const r = args[i] && args[i].kind === 'range' ? args[i].values : null;
      if (!r) return err(ERRORS.VALUE);
      const c = args[i + 1];
      if (isErr(c)) return c;
      pairs.push([r, c]);
    }
    if (!pairs.length) return err(ERRORS.VALUE);
    let s = 0, n = 0;
    for (let i = 0; i < avgValues.length; i++) {
      let ok = true;
      for (const [r, c] of pairs) { if (!matchOne(r[i], c)) { ok = false; break; } }
      if (ok && typeof avgValues[i] === 'number') { s += avgValues[i]; n++; }
    }
    return n ? s / n : err(ERRORS.DIV0);
  });
  def('XLOOKUP RECHERCHEX', (args) => {
    const lookup = args[0];
    if (isErr(lookup)) return lookup;
    const lr = args[1], rr = args[2];
    if (!lr || lr.kind !== 'range' || !rr || rr.kind !== 'range') return err(ERRORS.VALUE);
    const notFound = args[3];
    const matchMode = args[4] === undefined || args[4] === null ? 0 : toNum(args[4]);
    const searchMode = args[5] === undefined || args[5] === null ? 1 : toNum(args[5]);
    if (isErr(matchMode)) return matchMode;
    const vals = lr.values;
    const ret = rr.values;
    const order = [];
    if (searchMode === -1) for (let i = vals.length - 1; i >= 0; i--) order.push(i);
    else for (let i = 0; i < vals.length; i++) order.push(i);
    let idx = -1;
    if (matchMode === 0) {
      for (const i of order) {
        const k = vals[i];
        if (compare(k, lookup) === 0) { idx = i; break; }
      }
    } else if (matchMode === 2) {
      const pat = toText(lookup);
      for (const i of order) {
        if (typeof vals[i] === 'string' && matchTextValue(vals[i], '*' + pat + '*')) { idx = i; break; }
      }
    } else {
      let best = -1, bestKey = null;
      for (const i of order) {
        const k = vals[i];
        if (k === null || k === undefined) continue;
        const c = compare(k, lookup);
        if (c === 0) { best = i; break; }
        if (matchMode === -1 && c < 0 && (bestKey === null || compare(k, bestKey) > 0)) { best = i; bestKey = k; }
        if (matchMode === 1 && c > 0 && (bestKey === null || compare(k, bestKey) < 0)) { best = i; bestKey = k; }
      }
      idx = best;
    }
    if (idx < 0) {
      if (notFound !== undefined) { if (isErr(notFound)) return notFound; return notFound === null ? '' : notFound; }
      return err(ERRORS.NA);
    }
    if (idx >= ret.length) return err(ERRORS.REF);
    const v = ret[idx];
    return v === null || v === undefined ? '' : v;
  });
  def('INDEX', (args) => {
    const range = args[0];
    if (!range || range.kind !== 'range') return err(ERRORS.VALUE);
    const rows = range.rows, cols = range.cols, vals = range.values;
    let rn = argN(args, 1, 0);
    if (isErr(rn)) return rn;
    let cn = args[2] === undefined || args[2] === null ? null : argN(args, 2, 0);
    if (cn !== null && isErr(cn)) return cn;
    rn = Math.trunc(rn);
    if (cn === null) {
      if (rows === 1) { cn = rn; rn = 1; }
      else if (cols === 1) cn = 1;
      else cn = 1;
    }
    cn = Math.trunc(cn);
    if (rn < 0 || cn < 0) return err(ERRORS.VALUE);
    if (rn === 0 && cn === 0) return range;
    if (rn === 0) {
      const out = [];
      for (let r = 0; r < rows; r++) out.push(vals[r * cols + (cn - 1)]);
      return { kind: 'range', values: out, rows, cols: 1 };
    }
    if (cn === 0) {
      const out = [];
      for (let c = 0; c < cols; c++) out.push(vals[(rn - 1) * cols + c]);
      return { kind: 'range', values: out, rows: 1, cols };
    }
    if (rn > rows || cn > cols) return err(ERRORS.REF);
    const v = vals[(rn - 1) * cols + (cn - 1)];
    return v === null || v === undefined ? 0 : v;
  });
  def('MATCH EQUIV', (args) => {
    const lookup = args[0];
    if (isErr(lookup)) return lookup;
    const range = args[1];
    if (!range || range.kind !== 'range') return err(ERRORS.VALUE);
    const typeArg = args[2] === undefined || args[2] === null ? 1 : toNum(args[2]);
    if (isErr(typeArg)) return typeArg;
    const t = Math.trunc(typeArg);
    const vals = range.values;
    if (t === 0) {
      for (let i = 0; i < vals.length; i++) if (compare(vals[i], lookup) === 0) return i + 1;
      return err(ERRORS.NA);
    }
    if (t > 0) {
      let best = -1;
      for (let i = 0; i < vals.length; i++) {
        const k = vals[i];
        if (k === null || k === undefined) continue;
        const c = compare(k, lookup);
        if (c <= 0) best = i; else break;
      }
      return best < 0 ? err(ERRORS.NA) : best + 1;
    }
    let best = -1;
    for (let i = 0; i < vals.length; i++) {
      const k = vals[i];
      if (k === null || k === undefined) continue;
      const c = compare(k, lookup);
      if (c >= 0) best = i; else break;
    }
    return best < 0 ? err(ERRORS.NA) : best + 1;
  });
  def('SUMPRODUCT SOMMEPROD', (args) => {
    const ranges = [];
    for (const a of args) {
      if (a && a.kind === 'range') ranges.push(a.values);
      else if (typeof a === 'number') ranges.push([a]);
      else if (a === undefined || a === null) ranges.push([0]);
      else if (isErr(a)) return a;
      else ranges.push([toNum(a)]);
    }
    if (!ranges.length) return err(ERRORS.VALUE);
    const len = ranges[0].length;
    for (const r of ranges) if (r.length !== len) return err(ERRORS.VALUE);
    let s = 0;
    for (let i = 0; i < len; i++) {
      let p = 1;
      for (const r of ranges) {
        const v = r[i];
        if (isErr(v)) return v;
        p *= typeof v === 'number' ? v : 0;
      }
      s += p;
    }
    return s;
  });
  function linearFit(ys, xs) {
    if (isErr(ys)) return ys;
    if (isErr(xs)) return xs;
    if (!ys || !xs || ys.kind !== 'range' || xs.kind !== 'range') return err(ERRORS.VALUE);
    if (ys.values.length !== xs.values.length) return err(ERRORS.NA);
    const pts = [];
    for (let i = 0; i < ys.values.length; i++) {
      const y = ys.values[i], x = xs.values[i];
      if (typeof y === 'number' && typeof x === 'number') pts.push([x, y]);
    }
    if (pts.length < 2) return err(ERRORS.DIV0);
    const n = pts.length;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (const [x, y] of pts) { sx += x; sy += y; sxy += x * y; sxx += x * x; }
    const den = n * sxx - sx * sx;
    if (den === 0) return err(ERRORS.DIV0);
    const slope = (n * sxy - sx * sy) / den;
    return { slope, intercept: (sy - slope * sx) / n };
  }
  def('FORECAST PREVISION', (args) => {
    const x = argN(args, 0);
    if (isErr(x)) return x;
    const fit = linearFit(args[1], args[2]);
    if (isErr(fit)) return fit;
    return fit.intercept + fit.slope * x;
  });
  def('SLOPE PENTE', (args) => {
    const fit = linearFit(args[0], args[1]);
    return isErr(fit) ? fit : fit.slope;
  });
  def('INTERCEPT ORDONNEE.ORIGINE', (args) => {
    const fit = linearFit(args[0], args[1]);
    return isErr(fit) ? fit : fit.intercept;
  });
  def('LARGE GRANDE.VALEUR', (args) => {
    const range = args[0];
    if (!range || range.kind !== 'range') return err(ERRORS.VALUE);
    const k = argN(args, 1);
    if (isErr(k)) return k;
    const ns = range.values.filter((v) => typeof v === 'number').sort((a, b) => b - a);
    const i = Math.trunc(k) - 1;
    return i < 0 || i >= ns.length ? err(ERRORS.NUM) : ns[i];
  });
  def('SMALL PETITE.VALEUR', (args) => {
    const range = args[0];
    if (!range || range.kind !== 'range') return err(ERRORS.VALUE);
    const k = argN(args, 1);
    if (isErr(k)) return k;
    const ns = range.values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
    const i = Math.trunc(k) - 1;
    return i < 0 || i >= ns.length ? err(ERRORS.NUM) : ns[i];
  });

  // ---------- Aide et explication des formules ----------
  const FUNC_HELP = {
    SUM: { sig: 'SOMME(plage)', desc: 'Additionne les nombres d’une plage.' },
    AVERAGE: { sig: 'MOYENNE(plage)', desc: 'Calcule la moyenne des nombres.' },
    MIN: { sig: 'MIN(plage)', desc: 'Renvoie la plus petite valeur numérique.' },
    MAX: { sig: 'MAX(plage)', desc: 'Renvoie la plus grande valeur numérique.' },
    COUNT: { sig: 'NB(plage)', desc: 'Compte les cellules qui contiennent un nombre.' },
    COUNTA: { sig: 'NBVAL(plage)', desc: 'Compte les cellules non vides.' },
    IF: { sig: 'SI(test; valeur_si_vrai; valeur_si_faux)', desc: 'Renvoie une valeur selon une condition.' },
    SUMIF: { sig: 'SOMME.SI(plage; critère; [plage_somme])', desc: 'Additionne les cellules qui respectent un critère.' },
    SUMIFS: { sig: 'SOMME.SI.ENS(plage_somme; plage1; critère1; …)', desc: 'Additionne selon plusieurs critères.' },
    COUNTIF: { sig: 'NB.SI(plage; critère)', desc: 'Compte les cellules qui respectent un critère.' },
    COUNTIFS: { sig: 'NB.SI.ENS(plage1; critère1; …)', desc: 'Compte selon plusieurs critères.' },
    VLOOKUP: { sig: 'RECHERCHEV(valeur; table; colonne; [exact])', desc: 'Cherche une valeur dans la première colonne d’une table.' },
    XLOOKUP: { sig: 'RECHERCHEX(valeur; plage_recherche; plage_résultat; [si_absent])', desc: 'Cherche une valeur et renvoie la valeur correspondante.' },
    INDEX: { sig: 'INDEX(plage; ligne; [colonne])', desc: 'Renvoie la valeur à une position dans une plage.' },
    MATCH: { sig: 'EQUIV(valeur; plage; [type])', desc: 'Renvoie la position d’une valeur dans une plage.' },
    FORECAST: { sig: 'PREVISION(x; y_connus; x_connus)', desc: 'Prévoit une valeur par régression linéaire.' },
    ROUND: { sig: 'ARRONDI(valeur; décimales)', desc: 'Arrondit un nombre.' },
    IFERROR: { sig: 'SI.ERREUR(valeur; valeur_si_erreur)', desc: 'Renvoie une autre valeur en cas d’erreur.' },
    TODAY: { sig: 'AUJOURDHUI()', desc: 'Renvoie la date du jour.' },
    CONCAT: { sig: 'CONCATENER(texte1; texte2; …)', desc: 'Assemble plusieurs textes.' }
  };
  function describeNode(node) {
    if (!node) return '';
    switch (node.t) {
      case 'num': return formatGeneral(node.v);
      case 'str': return '"' + node.v + '"';
      case 'bool': return node.v ? 'VRAI' : 'FAUX';
      case 'ref': return 'la cellule ' + node.ref;
      case 'range': return 'la plage ' + node.a + ':' + node.b;
      case 'pct': return '(' + describeNode(node.a) + ' divisé par 100)';
      case 'un': return (node.op === '-' ? 'l’opposé de ' : '') + describeNode(node.a);
      case 'bin': {
        const ops = { '+': 'plus', '-': 'moins', '*': 'multiplié par', '/': 'divisé par', '^': 'à la puissance', '&': 'concaténé avec', '=': 'égal à', '<>': 'différent de', '<': 'inférieur à', '>': 'supérieur à', '<=': 'inférieur ou égal à', '>=': 'supérieur ou égal à' };
        return describeNode(node.a) + ' ' + (ops[node.op] || node.op) + ' ' + describeNode(node.b);
      }
      case 'fn': {
        const info = FUNC_INFO[node.name];
        const help = info ? FUNC_HELP[info.canonical] : null;
        const args = node.args.map((a) => describeNode(a)).join(', ');
        if (help) return help.desc.replace(/\.$/, '') + ' (' + help.sig.split('(')[0] + ' de ' + args + ')';
        return node.name + '(' + args + ')';
      }
    }
    return '';
  }
  function explainFormula(src) {
    const s = String(src || '').trim();
    if (!s) return 'Cellule vide.';
    if (s[0] !== '=') return 'Cette cellule contient une valeur simple, pas une formule.';
    try {
      const ast = parse(s.slice(1));
      const first = ast.t === 'fn' ? ast : null;
      const target = first ? (FUNC_INFO[first.name] ? FUNC_INFO[first.name].canonical : first.name) : '';
      const help = target ? FUNC_HELP[target] : null;
      return (help ? help.desc + ' ' : '') + 'Lecture : ' + describeNode(ast) + '.';
    } catch (e) {
      return 'Formule invalide : ' + e.message;
    }
  }

  // ---------- Évaluation ----------
  const astCache = new Map();
  function cachedParse(src) {
    let ast = astCache.get(src);
    if (ast === undefined) {
      try { ast = parse(src); } catch (e) { ast = { err: e }; }
      if (astCache.size > 2000) astCache.clear();
      astCache.set(src, ast);
    }
    if (ast && ast.err) throw ast.err;
    return ast;
  }

  function createEvaluator(sheet) {
    const cells = sheet.cells || {};
    const memo = new Map();
    const stack = new Set();

    function getCell(ref) {
      const key = ref.toUpperCase();
      if (memo.has(key)) return memo.get(key);
      const cell = cells[key];
      if (!cell || cell.v === '' || cell.v == null) return null;
      const raw = String(cell.v);
      if (raw[0] !== '=') return parseLiteral(raw);
      if (stack.has(key)) return err(ERRORS.CIRC);
      stack.add(key);
      let val;
      try {
        const ast = cachedParse(raw.slice(1));
        val = evalNode(ast);
      } catch (e) {
        val = err(ERRORS.NAME);
      }
      stack.delete(key);
      if (val && val.kind === 'range') {
        const first = val.values[0];
        val = first === undefined ? null : first;
      }
      memo.set(key, val);
      return val;
    }

    function evalNode(node) {
      switch (node.t) {
        case 'num': case 'str': case 'bool': return node.v;
        case 'ref': {
          const rc = refToRC(node.ref);
          if (!rc) return err(ERRORS.REF);
          return getCell(rcToRef(rc.c, rc.r));
        }
        case 'range': {
          const a = refToRC(node.a), b = refToRC(node.b);
          if (!a || !b) return err(ERRORS.REF);
          const c1 = Math.min(a.c, b.c), c2 = Math.max(a.c, b.c);
          const r1 = Math.min(a.r, b.r), r2 = Math.max(a.r, b.r);
          const values = [];
          for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) values.push(getCell(rcToRef(c, r)));
          return { kind: 'range', values, rows: r2 - r1 + 1, cols: c2 - c1 + 1 };
        }
        case 'un': {
          const n = toNum(evalNode(node.a));
          if (isErr(n)) return n;
          return node.op === '-' ? -n : n;
        }
        case 'pct': {
          const n = toNum(evalNode(node.a));
          return isErr(n) ? n : n / 100;
        }
        case 'bin': return evalBin(node);
        case 'fn': return callFn(node.name, node.args);
      }
      return err(ERRORS.VALUE);
    }

    function evalBin(node) {
      const a = evalNode(node.a), b = evalNode(node.b);
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      const op = node.op;
      if (op === '&') return toText(a) + toText(b);
      if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
        const cmp = compare(a, b);
        switch (op) {
          case '=': return cmp === 0; case '<>': return cmp !== 0;
          case '<': return cmp < 0; case '>': return cmp > 0;
          case '<=': return cmp <= 0; case '>=': return cmp >= 0;
        }
      }
      const x = toNum(a), y = toNum(b);
      if (isErr(x)) return x;
      if (isErr(y)) return y;
      switch (op) {
        case '+': return x + y;
        case '-': return x - y;
        case '*': return x * y;
        case '/': return y === 0 ? err(ERRORS.DIV0) : x / y;
        case '^': { const r = Math.pow(x, y); return isFinite(r) ? r : err(ERRORS.NUM); }
      }
      return err(ERRORS.VALUE);
    }

    function callFn(name, argNodes) {
      const fn = FUNCS[name];
      if (!fn) return err(ERRORS.NAME);
      const args = [];
      for (const node of argNodes) {
        if (node === null) { args.push(undefined); continue; }
        const v = evalNode(node);
        args.push(v);
      }
      const res = fn(args);
      // les fonctions qui renvoient une plage ne sont pas utilisées ici
      return res;
    }

    return { get: getCell, invalidate: () => memo.clear() };
  }

  // ---------- Formatage d'affichage ----------
  const fmtCache = new Map();
  function nf(key, opts) {
    let f = fmtCache.get(key);
    if (!f) { f = new Intl.NumberFormat('fr-FR', opts); fmtCache.set(key, f); }
    return f;
  }
  function formatGeneral(v) {
    if (typeof v !== 'number') return String(v);
    if (!isFinite(v)) return '#NUM!';
    const r = Number(v.toPrecision(12));
    return String(r).replace('.', ',');
  }
  function formatCustom(v, pattern) {
    let p = String(pattern);
    const literals = [];
    p = p.replace(/"([^"]*)"/g, (m, s) => { literals.push(s); return '\u0001' + (literals.length - 1) + '\u0001'; });
    const isPct = /%/.test(p);
    let x = isPct ? v * 100 : v;
    const m = /[#0][#0,.]*/.exec(p);
    if (!m) return String(v);
    const prefix = p.slice(0, m.index);
    const numPat = m[0];
    const suffix = p.slice(m.index + numPat.length);
    const dot = numPat.indexOf('.');
    const intPart = dot >= 0 ? numPat.slice(0, dot) : numPat;
    const fracPart = dot >= 0 ? numPat.slice(dot + 1) : '';
    const grouping = intPart.includes(',');
    const minDec = (fracPart.match(/0/g) || []).length;
    const maxDec = (fracPart.match(/[0#]/g) || []).length;
    const neg = x < 0;
    const abs = Math.abs(x);
    const rounded = Number(abs.toFixed(maxDec));
    let [ip, fp = ''] = rounded.toFixed(maxDec).split('.');
    if (maxDec > minDec) fp = fp.replace(/0+$/, '');
    while (fp.length < minDec) fp += '0';
    const minInt = (intPart.match(/0/g) || []).length;
    while (ip.length < minInt) ip = '0' + ip;
    if (grouping) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
    let num = ip + (fp ? ',' + fp : '');
    if (intPart === '' && rounded < 1 && fp) num = num.replace(/^0,/, ',');
    let out = (neg ? '-' : '') + prefix + num + suffix;
    out = out.replace(/\u0001(\d+)\u0001/g, (mm, i) => literals[Number(i)] || '');
    if (isPct && out.includes('%')) out = out.replace(/\s*%/, ' %');
    return out;
  }
  function formatValue(v, style) {
    if (v === null || v === undefined) return '';
    if (isErr(v)) return v.err;
    const fmt = (style && style.fmt) || 'general';
    const dec = style && Number.isInteger(style.dec) ? style.dec : 2;
    if (typeof v === 'boolean') return v ? 'VRAI' : 'FAUX';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') {
      if (!isFinite(v)) return '#NUM!';
      if (fmt === 'custom' && style.pattern) return formatCustom(v, style.pattern);
      switch (fmt) {
        case 'number':
          return nf('n' + dec, { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: true }).format(v);
        case 'currency':
          return nf('c', { minimumFractionDigits: 0, maximumFractionDigits: 2, useGrouping: true }).format(v) + ' FCFA';
        case 'percent':
          return nf('p' + dec, { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: true }).format(v * 100) + ' %';
        case 'date': {
          const d = serialToDate(v);
          const p = (x) => String(x).padStart(2, '0');
          return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
        }
        default:
          return formatGeneral(v);
      }
    }
    return String(v);
  }

  global.ElenEngine = {
    ERRORS, err, isErr,
    colToIndex, indexToCol, refToRC, rcToRef,
    tokenize, parse, createEvaluator, toEnglishFormula,
    parseLiteral, parseNum, toNum, toText,
    formatValue, formatGeneral, formatCustom, dateToSerial, serialToDate,
    explainFormula, describeNode, FUNC_HELP, FUNCS, FUNC_INFO
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.ElenEngine;
})(typeof window !== 'undefined' ? window : globalThis);
