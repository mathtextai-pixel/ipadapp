/* BoardCam — run class from one screen: your slides, photos of student work,
 * and ink on top of both. Everything stays on this iPad. Nothing is uploaded.
 * (The optional "This week" button only downloads decks from a link you set.)
 *
 * A "page" (called cap in the code) is a slide from a PDF, a photo, or a blank page.
 */
(() => {
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const MAX_EDGE = 3200;           // longest side kept for a photo (px)
const SLIDE_EDGE = 2400;         // longest side a PDF slide is drawn at (px)
const TEACH_W = 1120;            // width a teacher-notes page is drawn at (px)
const SIZES = [3, 6, 11];        // pen width on screen (px)
const HL_FACTOR = 6;             // highlighter width = pen width × this
const HL_COLOR = '#ffe600';
const ERASER_R = 16;             // eraser radius on screen (px)
const LASER_FADE = 650;          // how long the laser trail lingers (ms)

const S = {
  captures: [],
  nextNum: 1,
  split: false,
  active: 0,
  tool: 'pen',                   // 'pen' | 'hl' | 'eraser' | 'laser'
  color: '#e53935',
  sizeIdx: 1,
  fingerDraws: localStorage.getItem('bc.fingerDraws') === '1',
  scribble: localStorage.getItem('bc.scribble') !== '0',   // scribble-to-erase, on by default
  trayAuto: localStorage.getItem('bc.trayAuto') !== '0',   // page strip hides itself, on by default
};

// Mission Control listens here: another page is showing (page), another deck was opened (deck).
const Hooks = { page: null, deck: null };

/* ----------------------------------------------------------- board link
 * The native iPad app shows a second copy of this page on the Apple TV / board
 * (opened with ?board=1). That copy has no controls: it just follows the main one.
 * Messages travel through the native app, or a BroadcastChannel between browser tabs.
 */
const IS_BOARD = new URLSearchParams(location.search).has('board');
const NATIVE = window.webkit && window.webkit.messageHandlers ? window.webkit.messageHandlers : null;
const Link = (() => {
  const native = NATIVE && NATIVE.boardLink;
  let bc = null;
  try { if (!native && 'BroadcastChannel' in window) bc = new BroadcastChannel('boardcam-link'); } catch (_) {}
  const handlers = [];
  const deliver = m => { for (const h of handlers) { try { h(m); } catch (e) { console.error(e); } } };
  window.__boardLink = json => { try { deliver(JSON.parse(json)); } catch (_) {} };   // called by the native app
  if (bc) bc.onmessage = e => deliver(e.data);
  return {
    post(m) { try { if (native) native.postMessage(JSON.stringify(m)); else if (bc) bc.postMessage(m); } catch (_) {} },
    on(h) { handlers.push(h); },
  };
})();

/* ---------------------------------------------------------------- utils */
let toastTimer;
function toast(msg, ms = 1800) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function canvasToBlob(c, type = 'image/jpeg', q = 0.92) {
  return new Promise((res, rej) =>
    c.toBlob(b => (b ? res(b) : rej(new Error('Could not encode image'))), type, q));
}

async function loadImg(blob) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  return { img, url };
}

function fitSize(w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

function freeCanvas(c) { c.width = c.height = 0; }

function makeThumb(img, w, h) {
  const [tw, th] = fitSize(w, h, 260);
  const c = document.createElement('canvas');
  c.width = tw; c.height = th;
  c.getContext('2d').drawImage(img, 0, 0, tw, th);
  const u = c.toDataURL('image/jpeg', 0.8);
  freeCanvas(c);
  return u;
}

/* --------------------------------------------------------------- storage
 * A copy of every photo and its markings is kept in this iPad's own browser
 * storage (IndexedDB), so nothing is lost if the iPad locks or you switch apps.
 * It never leaves the iPad. "New class" erases it.
 */
const DB = {
  p: null,
  warned: false,
  open() {
    if (!this.p) {
      this.p = new Promise((res, rej) => {
        const r = indexedDB.open('boardcam', 2);
        r.onupgradeneeded = () => {
          const d = r.result;
          // captures: one record per page (image + details). ink: that page's strokes, kept
          // apart so saving a pen stroke never rewrites the image. meta: what is on screen.
          if (!d.objectStoreNames.contains('captures')) d.createObjectStore('captures', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
          if (!d.objectStoreNames.contains('ink')) d.createObjectStore('ink');
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return this.p;
  },
  write(stores, fn) { return IS_BOARD ? Promise.resolve() : this.run(stores, fn); },
  async run(stores, fn) {
    try {
      const d = await this.open();
      return await new Promise((res, rej) => {
        const t = d.transaction(stores, 'readwrite');
        const out = fn(t);
        t.oncomplete = () => res(typeof out === 'function' ? out() : out && out.result);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error);
      });
    } catch (e) {
      if (!this.warned) { this.warned = true; toast('Could not keep a backup on this iPad. Save anything important.', 4000); }
      return undefined;
    }
  },
  putCap(cap) {
    return this.write('captures', t => t.objectStore('captures').put({
      id: cap.id, num: cap.num, order: cap.order, kind: cap.kind, page: cap.page,
      blob: cap.blob, w: cap.w, h: cap.h, thumb: cap.thumb, teacher: cap.teacher || null,
      answer: cap.answer || null, meta: cap.meta || null, deck: cap.deck || null,
    }));
  },
  putInk(cap) { return this.write('ink', t => t.objectStore('ink').put(cap.strokes, cap.id)); },
  delCap(id) {
    return this.write(['captures', 'ink'], t => {
      t.objectStore('captures').delete(id);
      t.objectStore('ink').delete(id);
    });
  },
  all() {
    return this.run(['captures', 'ink'], t => {
      const caps = t.objectStore('captures').getAll();
      const keys = t.objectStore('ink').getAllKeys();
      const inks = t.objectStore('ink').getAll();
      return () => ({ caps: caps.result, ink: new Map(keys.result.map((k, i) => [k, inks.result[i]])) });
    });
  },
  clearInk() { return this.write('ink', t => t.objectStore('ink').clear()); },
  putMeta(m) { return this.write('meta', t => t.objectStore('meta').put(m, 'state')); },
  getMeta() { return this.run('meta', t => t.objectStore('meta').get('state')); },
  clear() {
    return this.write(['captures', 'meta', 'ink'], t => {
      t.objectStore('captures').clear();
      t.objectStore('meta').clear();
      t.objectStore('ink').clear();
    });
  },
};

// stroke changes are saved shortly after you lift the pen (and right away if the app is hidden)
const pendingSaves = new Map();
function saveCapSoon(cap) {
  clearTimeout(pendingSaves.get(cap));
  pendingSaves.set(cap, setTimeout(() => { pendingSaves.delete(cap); DB.putInk(cap); }, 400));
}
function flushSaves() {
  for (const [cap, t] of pendingSaves) { clearTimeout(t); DB.putInk(cap); }
  pendingSaves.clear();
  saveMeta();
}
function saveMeta() {
  DB.putMeta({
    split: S.split,
    active: S.active,
    shown: panes.map(p => (p.cap ? p.cap.id : null)),
  });
}

async function restore() {
  const data = await DB.all();
  if (!data || !data.caps.length) return;
  const recs = data.caps;
  const pos = r => (r.order == null ? r.num : r.order);
  recs.sort((a, b) => pos(a) - pos(b));
  for (const r of recs) {
    let thumb = r.thumb;
    if (!thumb) {   // saved by an older version: make the small preview now
      try {
        const { img, url } = await loadImg(r.blob);
        thumb = makeThumb(img, r.w, r.h);
        URL.revokeObjectURL(url);
      } catch (_) { DB.delCap(r.id); continue; }
    }
    const cap = makeCap({
      id: r.id, num: r.num, order: pos(r), kind: r.kind || 'photo', page: r.page || null,
      blob: r.blob, w: r.w, h: r.h, thumb, teacher: r.teacher || null,
      answer: r.answer || null, meta: r.meta || null, deck: r.deck || null,
      strokes: data.ink.get(r.id) || r.strokes || [],
    });
    S.captures.push(cap);
    if (r.strokes || !r.thumb) { DB.putCap(cap); DB.putInk(cap); }   // move old records to the new layout
  }
  if (!S.captures.length) return;
  S.nextNum = Math.max(S.nextNum, ...S.captures.map(c => c.num + 1));
  const m = (await DB.getMeta()) || {};
  const byId = id => S.captures.find(c => c.id === id) || null;
  if (m.split) {
    S.split = true;
    $('#stage').classList.add('split');
    panes[0].show(byId(m.shown && m.shown[0]));
    panes[1].show(byId(m.shown && m.shown[1]));
    S.active = -1;
    setActive(m.active === 1 ? 1 : 0);
  } else {
    panes[0].show(byId(m.shown && m.shown[0]) || S.captures[0]);
  }
  updateToolUi();
  renderTray();
  updateButtons();
}

/* ---------------------------------------------------------------- pages */
function makeCap(f) {
  const cap = Object.assign({
    kind: 'photo', page: null, strokes: [], undo: [],
    img: null, url: null, loading: null, dead: false,
  }, f);
  cap.timg = new Image();        // small preview, shown until the full image is ready
  cap.timg.src = cap.thumb;
  return cap;
}

// Full-size images are only kept in memory for pages on screen and their neighbours,
// so a 40-slide deck does not exhaust the iPad.
function ensureImg(cap) {
  if (cap.img) return Promise.resolve(cap.img);
  if (!cap.loading) {
    // a slide can have a second picture with the answers showing
    cap.loading = loadImg(cap.showAns && cap.answer ? cap.answer : cap.blob).then(({ img, url }) => {
      cap.loading = null;
      if (cap.dead) { URL.revokeObjectURL(url); return null; }
      cap.img = img; cap.url = url;
      return img;
    }).catch(() => { cap.loading = null; return null; });
  }
  return cap.loading;
}
function releaseImg(cap) {
  if (cap.url) URL.revokeObjectURL(cap.url);
  cap.img = null; cap.url = null;
}
let trimTimer = 0;
function scheduleTrim() {
  clearTimeout(trimTimer);
  trimTimer = setTimeout(() => {
    const keep = new Set();
    for (const p of panes) {
      if (!p.cap) continue;
      keep.add(p.cap);
      for (const d of [-1, 1]) { const n = p.neighbor(d); if (n) keep.add(n); }
    }
    for (const cap of S.captures) if (!keep.has(cap) && !cap.loading) releaseImg(cap);
    for (const cap of keep) ensureImg(cap);
  }, 60);
}

// put a new page right after `after` (or at the end)
function insertCap(cap, after) {
  const i = after ? S.captures.indexOf(after) : -1;
  if (i < 0) {
    const last = S.captures[S.captures.length - 1];
    cap.order = last ? last.order + 1 : 1;
    S.captures.push(cap);
    return;
  }
  const next = S.captures[i + 1];
  cap.order = next ? (after.order + next.order) / 2 : after.order + 1;
  S.captures.splice(i + 1, 0, cap);
  if (next && (cap.order - after.order < 1e-9 || next.order - cap.order < 1e-9)) {
    S.captures.forEach((c, k) => { c.order = k + 1; if (c !== cap) DB.putCap(c); });
  }
}

// o: { kind, page, after, maxEdge }. `after` undefined = after the page on screen.
async function addPage(src, sw, sh, o = {}) {
  const [w, h] = fitSize(sw, sh, o.maxEdge || MAX_EDGE);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.fillStyle = '#fff';
  x.fillRect(0, 0, w, h);
  x.drawImage(src, 0, 0, w, h);
  const blob = await canvasToBlob(c);
  const thumb = makeThumb(c, w, h);
  freeCanvas(c);
  const cap = makeCap({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    num: S.nextNum++, kind: o.kind || 'photo', page: o.page || null, blob, w, h, thumb, meta: o.meta || null, deck: o.deck || null, strokes: o.strokes || [],
  });
  insertCap(cap, o.after === undefined ? activePane().cap : o.after);
  if (cap.strokes.length) DB.putInk(cap);
  DB.putCap(cap).then(pagesChanged);
  return cap;
}

async function importFiles(files) {
  let last = null, anchor = activePane().cap;
  for (const f of files) {
    try {
      const { img, url } = await loadImg(f);
      last = anchor = await addPage(img, img.naturalWidth, img.naturalHeight, { after: anchor });
      URL.revokeObjectURL(url);
    } catch (e) {
      toast('Could not open that image');
    }
  }
  if (last) showInActive(last);
}

async function addBlank() {
  const c = document.createElement('canvas');
  c.width = SLIDE_EDGE; c.height = Math.round(SLIDE_EDGE * 9 / 16);
  const cap = await addPage(c, c.width, c.height, { kind: 'blank', maxEdge: SLIDE_EDGE });
  freeCanvas(c);
  showInActive(cap);
}

/* ------------------------------------------------------------ PDF slides */
let pdfjsLoading = null;
function loadPdfjs() {
  if (!pdfjsLoading) {
    pdfjsLoading = import('./vendor/pdfjs/pdf.min.mjs').then(m => {
      m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
      return m;
    }).catch(e => { pdfjsLoading = null; throw e; });
  }
  return pdfjsLoading;
}

// `teacherFile`: an optional PDF with one page of teacher notes per slide, in the same order.
// pre: warm-up parts to put ahead of the slides: [{ title, blob, key }] where blob is a PDF
// or a picture and key (optional) is the same pages with answers, shown by Show answers.
// A plain slide drawn here: a coloured bar, then the text as large as fits. Used for the
// day's homework from the planner.
// Pi-y, the class mascot (mascot.js), in the outfit for the month of `iso` (yyyy-mm-dd; today
// if not given). Drawn in a 200 × 200 box whose top left corner is (ox, oy), scaled by k.
function drawMascot(x, ox, oy, k, iso) {
  if (!window.PIY) return;
  const month = iso ? Number(String(iso).slice(5, 7)) : new Date().getMonth() + 1;
  window.PIY.draw(x, ox, oy, k, month);
}

// opt: { mascot: true, date: 'yyyy-mm-dd', say: 'what Pi-y says', list: true }
function drawTextSlide(c, bar, sub, text, colour, opt) {
  opt = opt === true ? { mascot: true } : (opt || {});
  const mascot = !!opt.mascot;
  if (opt.list && /\n/.test(String(text).trim())) text = String(text).split(/\n/).filter(l => l.trim()).map(l => '•  ' + l.trim()).join('\n');
  const W = 2400, H = 1350, M = 110;
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.fillStyle = colour; x.fillRect(0, 0, W, 105);
  x.fillStyle = '#fff'; x.textBaseline = 'middle';
  x.font = '700 46px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  x.fillText(bar.toUpperCase(), 82, 55);
  x.font = '400 34px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  x.textAlign = 'right'; x.fillText(sub || '', W - 82, 55); x.textAlign = 'left';
  const wrap = size => {
    x.font = '600 ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const lines = [];
    for (const para of String(text).split(/\n/)) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const t = line ? line + ' ' + word : word;
        if (line && x.measureText(t).width > W - 2 * M) { lines.push(line); line = word; } else line = t;
      }
      lines.push(line);
    }
    return lines;
  };
  const room = H - 105 - (mascot ? 230 : 0);   // the mascot stands in the bottom right corner, under the text
  let size = 150, lines = wrap(size);
  while (size > 44 && (lines.length * size * 1.3 > room - 2 * M || lines.some(l => x.measureText(l).width > W - 2 * M))) { size -= 6; lines = wrap(size); }
  if (opt.list) {   // a list reads best with one line per item, when that still leaves the type big enough
    const paras = String(text).split(/\n/).length;
    let s2 = size, l2 = lines;
    while (s2 > 62 && l2.length > paras) { s2 -= 4; l2 = wrap(s2); }
    if (l2.length === paras) { size = s2; lines = l2; }
  }
  if (mascot) {
    drawMascot(x, W - 330, H - 300, 1.35, opt.date);
    if (opt.say) {   // a speech bubble to Pi-y's left
      x.font = '600 50px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      const tw = Math.min(W - 2 * M - 420, x.measureText(opt.say).width), bw = tw + 90, bx = W - 390 - bw, by = H - 215, bh = 120;
      x.fillStyle = '#fff'; x.strokeStyle = '#1f2937'; x.lineWidth = 6;
      x.beginPath(); x.roundRect(bx, by, bw, bh, 40); x.fill(); x.stroke();
      x.beginPath(); x.moveTo(bx + bw - 3, by + 38); x.lineTo(bx + bw + 40, by + 60); x.lineTo(bx + bw - 3, by + 82); x.fill(); x.stroke();
      x.fillStyle = '#16181d'; x.textBaseline = 'middle'; x.fillText(opt.say, bx + 45, by + bh / 2 + 2, tw);
    }
  }
  x.fillStyle = '#16181d'; x.textBaseline = 'top';
  x.font = '600 ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';   // the bubble changed the font
  const top = 105 + Math.max(M, (room - lines.length * size * 1.3) / 2);
  lines.forEach((l, i) => x.fillText(l, M, top + i * size * 1.3));
}

// The day's opening slide: weekday and date, the school's day letter, what to get out,
// anything on the school calendar, and one line just for fun.
// o: { date: 'yyyy-mm-dd', letter, notes: [], getout, fun, group }
function drawOpener(c, o) {
  const W = 2400, H = 1350, M = 120, F = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const d = new Date(o.date + 'T12:00:00');
  x.fillStyle = '#fffaf0'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#1f2937'; x.fillRect(0, 0, W, 105);
  x.fillStyle = '#fff'; x.textBaseline = 'middle';
  x.font = '700 46px ' + F; x.fillText('TODAY', 82, 55);
  x.font = '400 34px ' + F; x.textAlign = 'right'; x.fillText(o.group || '', W - 82, 55); x.textAlign = 'left';
  const fit = (text, size, weight, max) => {
    do { x.font = weight + ' ' + size + 'px ' + F; size -= 4; } while (size > 30 && x.measureText(text).width > max);
    return size + 4;
  };
  // weekday and date
  x.textBaseline = 'alphabetic'; x.fillStyle = '#16181d';
  const day = d.toLocaleDateString('en-US', { weekday: 'long' });
  const date = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  fit(day, 230, '800', W - 2 * M - 520); x.fillText(day, M, 380);
  x.fillStyle = '#4b5563'; x.font = '600 110px ' + F; x.fillText(date, M + 6, 520);
  // the day letter, in a badge
  if (o.letter) {
    const bx = W - M - 420, by = 190, bw = 420, bh = 330;
    x.fillStyle = '#b5610f'; x.beginPath(); x.roundRect(bx, by, bw, bh, 44); x.fill();
    x.fillStyle = '#fff'; x.textAlign = 'center';
    x.font = '700 54px ' + F; x.fillText('DAY', bx + bw / 2, by + 84);
    x.font = '800 190px ' + F; x.fillText(o.letter, bx + bw / 2, by + 270);
    x.textAlign = 'left';
  }
  // what to get out, then the school's notes for the day
  let y = 690;
  if (o.getout) {
    x.fillStyle = '#0f7b6c'; x.font = '700 50px ' + F; x.fillText('GET OUT', M + 6, y);
    x.fillStyle = '#16181d'; fit(o.getout, 96, '700', W - 2 * M); x.fillText(o.getout, M + 6, y + 110);
    y += 220;
  }
  const notes = (o.notes || []).slice(0, 3);
  if (notes.length) {
    const line = notes.join('   ·   ');
    x.fillStyle = '#6b7280'; fit(line, 54, '500', W - 2 * M); x.fillText(line, M + 6, y + 10);
  }
  // one line for fun, in a speech bubble along the bottom
  if (o.fun) {
    const bx = M, bw = W - 2 * M - 330, bh = 250, by = H - bh - 80, pad = 60;
    drawMascot(x, W - M - 300, H - 390, 1.6, o.date);   // Pi-y says it
    x.fillStyle = '#fff'; x.strokeStyle = '#1f2937'; x.lineWidth = 7;
    x.beginPath(); x.roundRect(bx, by, bw, bh, 50); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(bx + bw - 3, by + 90); x.lineTo(bx + bw + 46, by + 125); x.lineTo(bx + bw - 3, by + 160); x.fill();   // the bubble's tail
    x.beginPath(); x.moveTo(bx + bw - 3, by + 90); x.lineTo(bx + bw + 46, by + 125); x.lineTo(bx + bw - 3, by + 160); x.stroke();
    x.fillStyle = '#16181d'; x.textBaseline = 'middle';
    let size = 76, lines;
    for (;;) {
      x.font = '600 ' + size + 'px ' + F;
      lines = [];
      let cur = '';
      for (const w of o.fun.split(/\s+/)) {
        const t = cur ? cur + ' ' + w : w;
        if (cur && x.measureText(t).width > bw - 2 * pad) { lines.push(cur); cur = w; } else cur = t;
      }
      lines.push(cur);
      if (size <= 40 || (lines.length * size * 1.25 <= bh - 50 && lines.every(l => x.measureText(l).width <= bw - 2 * pad))) break;
      size -= 4;
    }
    const top = by + bh / 2 - (lines.length - 1) * size * 1.25 / 2;
    lines.forEach((l, i) => x.fillText(l, bx + pad, top + i * size * 1.25));
  }
}

// One line for the day from fun.json: a line tied to the date if there is one, else the
// next in the list, a new one each school day.
let funData = null;
async function funLine(iso) {
  try {
    if (!funData) funData = await (await fetch('./fun.json')).json();
    const fixed = (funData.dates || {})[iso.slice(5)];
    if (fixed) return fixed;
    const lines = funData.lines || [];
    if (!lines.length) return '';
    const days = Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse('2026-08-31T12:00:00Z')) / 864e5);   // a Monday
    const n = Math.floor(days / 7) * 5 + Math.min(4, ((days % 7) + 7) % 7);
    return lines[((n % lines.length) + lines.length) % lines.length];
  } catch (_) { return ''; }
}

// post: a text slide to put after the slides: { title, sub, text } (the day's homework).
// open: the day's opening slide, drawn first (see drawOpener).
// after: text slides to put after the lesson and before the homework: [{ title, text, ph }].
// A part in `pre` with `text` and no blob is a text slide too (test day, activity directions).
async function openPdf(file, teacherFile, pre, post, open, after) {
  const day = open && open.date || '';
  const sub = (open && open.group) || (post && post.sub) || '';
  const COL = { test: '#b42318', special: '#7b3fa0', done: '#0f7b6c', warm: '#a3325a' };
  if (S.captures.length) {
    const pick = await choose('Open these slides?', file ? file.name : 'Warm-up', [
      { label: 'Start a new class with these slides', note: 'Clears the pages, photos and ink that are open now', value: 'new', primary: true },
      { label: 'Add these slides after what is open now', value: 'add' },
    ]);
    if (!pick) return;
    if (pick === 'new') clearAll();
  }
  busy('Opening slides…');
  S.opening = true;   // Mission Control waits with its start slides until every page is in
  let count = 0, first = null, task = null;
  const added = [], warm = [];
  const deck = Date.now().toString(36);
  try {
    const pdfjs = await loadPdfjs();
    let pdf = { numPages: 0 };   // file is null for a warm-up on a day with no lesson
    if (file) {
      task = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        standardFontDataUrl: new URL('vendor/pdfjs/standard_fonts/', location.href).href,
      });
      pdf = await task.promise;
    }
    const c = document.createElement('canvas');
    let anchor = S.captures[S.captures.length - 1] || null;
    // warm-ups first: the day's visual puzzle and Problem of the Day
    const fonts = new URL('vendor/pdfjs/standard_fonts/', location.href).href;
    const pagesOf = async (blob, each) => {
      if (/^image\//.test(blob.type)) {
        const bmp = await createImageBitmap(blob);
        const k = Math.min(1, SLIDE_EDGE / Math.max(bmp.width, bmp.height));
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(bmp, 0, 0, c.width, c.height);
        if (bmp.close) bmp.close();
        await each(0);
        return;
      }
      const t = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), standardFontDataUrl: fonts });
      try {
        const doc = await t.promise;
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: SLIDE_EDGE / Math.max(base.width, base.height) });
          c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          const x = c.getContext('2d');
          x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: x, viewport: vp }).promise;
          page.cleanup();
          await each(n - 1);
        }
      } finally { t.destroy().catch(() => {}); }
    };
    if (open && open.date) {
      try {
        drawOpener(c, open);
        anchor = await addPage(c, c.width, c.height, { kind: 'slide', after: anchor, maxEdge: SLIDE_EDGE });
        anchor.meta = { ph: 'open', title: 'Today' };
        warm.push(anchor);
        first = first || anchor;
        count++;
      } catch (e) { console.error(e); }
    }
    for (const part of (pre || [])) {
      busy('Adding ' + part.title + '…');
      try {
        const mine = [];
        if (!part.blob) {
          drawTextSlide(c, part.title, sub, part.text, COL[part.ph] || COL.warm, { mascot: true, date: day, say: part.say, list: true });
          anchor = await addPage(c, c.width, c.height, { kind: 'slide', after: anchor, maxEdge: SLIDE_EDGE });
          anchor.meta = { ph: part.ph || 'warm', title: part.title };
          warm.push(anchor); first = first || anchor; count++;
          continue;
        }
        await pagesOf(part.blob, async () => {
          anchor = await addPage(c, c.width, c.height, { kind: 'slide', after: anchor, maxEdge: SLIDE_EDGE });
          anchor.meta = { ph: part.ph || 'warm', title: part.title };
          mine.push(anchor); warm.push(anchor);
          first = first || anchor;
          count++;
        });
        if (part.key) await pagesOf(part.key, async i => { if (mine[i]) mine[i].answer = await canvasToBlob(c, 'image/jpeg', 0.9); });
      } catch (e) { console.error(e); toast('Could not add ' + part.title + '.', 3000); }
    }
    for (let n = 1; n <= pdf.numPages; n++) {
      busy('Opening slides… ' + n + ' of ' + pdf.numPages);
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: SLIDE_EDGE / Math.max(base.width, base.height) });
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const x = c.getContext('2d');
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: x, viewport: vp }).promise;
      anchor = await addPage(c, c.width, c.height, { kind: 'slide', page: n, after: anchor, maxEdge: SLIDE_EDGE });
      first = first || anchor;
      added.push(anchor);
      count++;
      page.cleanup();
    }
    for (const part of (after || [])) {
      if (part.blob) {   // a file added to the day in the planner: it follows the lesson slides
        busy('Adding ' + (part.name || part.title) + '…');
        try {
          await pagesOf(part.blob, async () => {
            anchor = await addPage(c, c.width, c.height, { kind: 'slide', after: anchor, maxEdge: SLIDE_EDGE });
            anchor.meta = { ph: part.ph || 'extra', title: part.name || part.title };
            warm.push(anchor); first = first || anchor; count++;
          });
        } catch (e) { console.error(e); toast('Could not add ' + (part.name || part.title) + '.', 3000); }
        continue;
      }
      if (!part.text) continue;
      drawTextSlide(c, part.title, sub, part.text, COL[part.ph] || COL.done, { mascot: true, date: day, list: true });
      anchor = await addPage(c, c.width, c.height, { kind: 'slide', after: anchor, maxEdge: SLIDE_EDGE });
      anchor.meta = { ph: part.ph || 'done', title: part.title };
      warm.push(anchor); first = first || anchor; count++;
    }
    if (post && post.text) {
      drawTextSlide(c, post.title, post.sub, post.text, '#8a5a00', { mascot: true, date: day });
      anchor = await addPage(c, c.width, c.height, { kind: 'slide', after: anchor, maxEdge: SLIDE_EDGE });
      anchor.meta = { ph: 'hw', title: post.title };
      warm.push(anchor);
      first = first || anchor;
      count++;
    }
    if (teacherFile) {
      // The partner file has two pages for every slide: the slide with answers showing,
      // then the teacher's notes. Its title lists each slide's phase and name.
      try {
        const tt = pdfjs.getDocument({ data: new Uint8Array(await teacherFile.arrayBuffer()), standardFontDataUrl: new URL('vendor/pdfjs/standard_fonts/', location.href).href });
        const tp = await tt.promise;
        let info = null;
        try {
          const t = ((await tp.getMetadata()).info || {}).Title || '';
          if (t.startsWith('MC1')) info = JSON.parse(t.slice(3));
        } catch (_) {}
        const slides = (info && info.slides) || [];
        if (tp.numPages === added.length * 2) {
          const draw = async (n, edge, byWidth) => {
            const page = await tp.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const vp = page.getViewport({ scale: edge / (byWidth ? base.width : Math.max(base.width, base.height)) });
            c.width = Math.round(vp.width); c.height = Math.round(vp.height);
            const x = c.getContext('2d');
            x.fillStyle = '#fff';
            x.fillRect(0, 0, c.width, c.height);
            await page.render({ canvasContext: x, viewport: vp }).promise;
            page.cleanup();
            return canvasToBlob(c, 'image/jpeg', 0.9);
          };
          for (let i = 0; i < added.length; i++) {
            busy('Adding answers and teacher notes… ' + (i + 1) + ' of ' + added.length);
            const cap = added[i], sl = slides[i] || null;
            if (!sl || sl[2]) cap.answer = await draw(2 * i + 1, Math.max(cap.w, cap.h), false);
            cap.teacher = await draw(2 * i + 2, TEACH_W, true);
            cap.deck = deck;
            if (sl) cap.meta = { ph: sl[0], title: String(sl[1]).replace(/\$/g, '') };
            await DB.putCap(cap);
          }
          pagesChanged();
        } else console.warn('teacher file skipped: it does not match the deck');
        tt.destroy().catch(() => {});
      } catch (e) { console.error(e); }
    }
    if (warm.length) {
      for (const cap of warm) { cap.deck = deck; await DB.putCap(cap); }
      pagesChanged();
    }
    freeCanvas(c);
  } catch (e) {
    console.error(e);
    toast(count ? 'Stopped early: only ' + count + ' slides could be opened.' : 'Could not open that PDF.', 4000);
  } finally {
    if (task) task.destroy().catch(() => {});
    busy(null);
  }
  // Mission Control reads the lesson from the name, and finds these pages by the number
  if (first && file) { try { localStorage.setItem('bc.deckName', file.name); localStorage.setItem('bc.deckId', deck); } catch (_) {} }
  if (first) {
    if (S.split) toggleSplit();
    showInActive(first);
    toast(count + (count === 1 ? ' slide ready' : ' slides ready'));
    setTrayOpen(true);
  }
  renderTray();
  updateButtons();
  S.opening = false;
  if (first && Hooks.deck) Hooks.deck();
  return first;
}

function capsShownIn(cap) { return panes.filter(p => p.cap === cap); }
function renderCap(cap) { capsShownIn(cap).forEach(p => p.render()); }

/* ---------------------------------------------------------------- drawing */
function drawStroke(c, st, live) {
  const p = st.pts;
  if (!p.length) return;
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = st.w;
  c.strokeStyle = st.color;
  if (st.hl) {
    c.globalAlpha = live ? 0.4 : 0.55;
    if (!live) c.globalCompositeOperation = 'multiply';
  }
  c.beginPath();
  c.moveTo(p[0], p[1]);
  if (p.length === 2) {
    c.lineTo(p[0] + 0.01, p[1]);
  } else {
    for (let i = 2; i < p.length - 2; i += 2) {
      c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    }
    c.lineTo(p[p.length - 2], p[p.length - 1]);
  }
  c.stroke();
  c.restore();
}

// A start slide (POD, CYU, pre-skills check) shows how many have finished, as it changes. See run.js.
function paintRun(c, cap) { if (cap.meta && cap.meta.run && window.RunSlide) window.RunSlide.paint(c, cap.w, cap.h, cap.meta.run); }

function drawStrokes(c, strokes) { for (const st of strokes) drawStroke(c, st, false); }

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const x = ax + t * dx - px, y = ay + t * dy - py;
  return Math.sqrt(x * x + y * y);
}

/* Scribble-to-erase detection.
 * A scribble goes back and forth many times over the same small span. We look
 * along the stroke's main direction (and across it, for a scribble that drifts
 * sideways over a word) and count full direction reversals.
 */
function reversals(pts, ux, uy) {
  const n = pts.length / 2;
  const proj = new Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = pts[2 * i] * ux + pts[2 * i + 1] * uy;
    proj[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const range = hi - lo;
  const hyst = range * 0.4;          // each leg must cover 40% of the span
  let dir = 0, ext = proj[0], a = proj[0], b = proj[0], rev = 0;
  for (const v of proj) {
    if (dir === 0) {
      a = Math.min(a, v); b = Math.max(b, v);
      if (v - a > hyst) { dir = 1; ext = v; } else if (b - v > hyst) { dir = -1; ext = v; }
    } else if (dir === 1) {
      if (v > ext) ext = v; else if (ext - v > hyst) { rev++; dir = -1; ext = v; }
    } else {
      if (v < ext) ext = v; else if (v - ext > hyst) { rev++; dir = 1; ext = v; }
    }
  }
  return { rev, range };
}

function isScribble(pts, scale) {
  const n = pts.length / 2;
  if (n < 10) return false;
  let mx = 0, my = 0;
  for (let i = 0; i < pts.length; i += 2) { mx += pts[i]; my += pts[i + 1]; }
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const dx = pts[i] - mx, dy = pts[i + 1] - my;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(th), uy = Math.sin(th);
  const main = reversals(pts, ux, uy);
  if (main.range * scale >= 14 && main.rev >= 4) return true;
  // sideways scribble over a word: many legs, packed tightly (not handwriting or a zigzag line)
  const cross = reversals(pts, -uy, ux);
  const advancePerLeg = main.range / (cross.rev + 1);
  return cross.range * scale >= 14 && cross.rev >= 6 && advancePerLeg < cross.range * 0.3;
}

function strokeHit(st, x, y, r) {
  const p = st.pts, rr = r + st.w / 2;
  if (p.length === 2) return Math.hypot(p[0] - x, p[1] - y) <= rr;
  for (let i = 0; i < p.length - 2; i += 2) {
    if (distToSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= rr) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ Pane */
class Pane {
  constructor(el, i) {
    this.el = el; this.i = i;
    this.base = $('.base', el); this.live = $('.live', el);
    this.bctx = this.base.getContext('2d');
    this.lctx = this.live.getContext('2d');
    this.cap = null;
    this.s = 1; this.tx = 0; this.ty = 0; this.fitted = true;
    this.w = 0; this.h = 0; this.dpr = 1;
    this.touches = new Map();   // pointerId -> [x, y] (finger gestures)
    this.ink = null;            // { id, stroke? , erased? }
    this.penDown = false;
    this.gest = null;
    this.tapStart = null;
    this.lastTap = null;
    this.eraserAt = null;
    this.raf = 0;
    this.rect = null;
    this.laserPts = [];         // [{x, y, t}] in screen px, never saved
    this.laserHead = null;
    this.laserRaf = 0;
    this.slideDx = 0;           // sideways offset while swiping between pages (screen px)
    this.swipe = null;
    this.anim = null;
    this.bind();
    new ResizeObserver(() => this.resize()).observe(el);
  }

  /* ----- geometry */
  resize() {
    const r = this.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ow = this.w, oh = this.h;
    this.w = r.width; this.h = r.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [this.base, this.live]) {
      c.width = Math.round(this.w * this.dpr);
      c.height = Math.round(this.h * this.dpr);
    }
    if (this.cap) {
      if (this.fitted || !ow) this.fit();
      else { this.tx += (this.w - ow) / 2; this.ty += (this.h - oh) / 2; }
    }
    if (IS_BOARD && this.remote) this.applyRemote(); else this.render();
  }
  fitScale() {
    const pad = IS_BOARD ? 0 : 8;
    return Math.min((this.w - pad * 2) / this.cap.w, (this.h - pad * 2) / this.cap.h);
  }
  fit() {
    if (!this.cap || !this.w) return;
    const s = this.fitScale();
    this.s = s;
    this.tx = (this.w - this.cap.w * s) / 2;
    this.ty = (this.h - this.cap.h * s) / 2;
    this.fitted = true;
  }
  zoomAt(x, y, ns) {
    const f = this.fitScale();
    ns = clamp(ns, f * 0.5, f * 12);
    const ix = (x - this.tx) / this.s, iy = (y - this.ty) / this.s;
    this.s = ns;
    this.tx = x - ix * ns;
    this.ty = y - iy * ns;
    this.fitted = false;
  }
  toImg(x, y) { return [(x - this.tx) / this.s, (y - this.ty) / this.s]; }
  local(e) {
    const r = this.rect || this.el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  /* ----- rendering */
  show(cap) {
    this.cancelInk();
    this.slideDx = 0;
    this.anim = null;           // drop any slide still gliding
    this.cap = cap;
    if (Hooks.page) setTimeout(Hooks.page, 0);
    this.el.classList.toggle('has', !!cap);
    this.fit();
    this.render();
    if (cap && !cap.img) ensureImg(cap).then(() => { if (this.cap === cap) this.render(); });
    scheduleTrim();
  }
  requestRender() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); });
  }
  render() {
    const c = this.bctx, d = this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.base.width, this.base.height);
    if (this.cap) {
      const dx = this.slideDx;
      this.drawPage(c, this.cap, this.s, this.tx + dx, this.ty);
      // while swiping, the next / previous page rides in beside this one
      const nb = dx ? this.neighbor(dx < 0 ? 1 : -1) : null;
      if (nb) {
        const s2 = Math.min((this.w - 16) / nb.w, (this.h - 16) / nb.h);
        const off = dx + (dx < 0 ? this.w : -this.w);
        this.drawPage(c, nb, s2, (this.w - nb.w * s2) / 2 + off, (this.h - nb.h * s2) / 2);
      }
    }
    this.renderLive();
    postState();
  }
  drawPage(c, cap, s, tx, ty) {
    const d = this.dpr;
    c.setTransform(d * s, 0, 0, d * s, d * tx, d * ty);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#fff';
    c.fillRect(0, 0, cap.w, cap.h);
    const t = cap.timg;
    const im = cap.img || (t.complete && t.naturalWidth ? t : null);
    if (im) c.drawImage(im, 0, 0, cap.w, cap.h);
    paintRun(c, cap);
    drawStrokes(c, cap.strokes);
  }
  renderLive() {
    const c = this.lctx, d = this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.live.width, this.live.height);
    if (this.ink && this.ink.stroke) {
      c.setTransform(d * this.s, 0, 0, d * this.s, d * this.tx, d * this.ty);
      drawStroke(c, this.ink.stroke, true);
    }
    if (this.eraserAt) {
      c.setTransform(d, 0, 0, d, 0, 0);
      c.beginPath();
      c.arc(this.eraserAt[0], this.eraserAt[1], ERASER_R, 0, Math.PI * 2);
      c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,.6)'; c.stroke();
      c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke();
    }
    if (this.laserHead) this.drawLaser(c, d);
    if (!IS_BOARD) this.postLive();
  }

  /* ----- board link: what this pane tells the board copy */
  remoteState() {
    const cap = this.cap;
    if (!cap || !this.w) return { id: null };
    const [cx, cy] = this.toImg(this.w / 2, this.h / 2);
    return {
      id: cap.id, fitted: this.fitted, z: this.s / this.fitScale(), cx, cy,
      slide: this.slideDx / this.w, live: !!(this.ink && this.ink.stroke),
      ans: !!(cap.showAns && cap.answer),
    };
  }
  postLive() {   // the stroke being drawn right now, a few points at a time
    const st = this.ink && this.ink.stroke;
    if (!st) return;
    const sent = this.ink.sent || 0;
    if (st.pts.length === sent) return;
    Link.post({ t: 'live', i: this.i, from: sent, meta: sent ? null : { color: st.color, w: st.w, hl: st.hl }, pts: st.pts.slice(sent) });
    this.ink.sent = st.pts.length;
  }
  postLaser(live) {
    const h = this.laserHead;
    if (IS_BOARD || !h || !this.cap) return;
    const [x, y] = this.toImg(h.x, h.y);
    Link.post({ t: 'laser', i: this.i, x, y, live });
    this.laserDirty = false;
    this.laserSentAt = performance.now();
  }
  /* ----- board link: how the board copy follows */
  applyRemote() {
    const r = this.remote;
    if (!this.cap || !this.w || !r) { this.render(); return; }
    if (r.fitted) this.fit();
    else {
      this.s = this.fitScale() * r.z;
      this.tx = this.w / 2 - r.cx * this.s;
      this.ty = this.h / 2 - r.cy * this.s;
      this.fitted = false;
    }
    this.slideDx = (r.slide || 0) * this.w;
    if (!r.live) this.ink = null;
    this.render();
  }
  remoteLiveStroke(m) {
    if (m.meta) this.ink = { stroke: Object.assign({ pts: [] }, m.meta) };
    const st = this.ink && this.ink.stroke;
    if (!st || st.pts.length !== m.from) return;   // joined mid-stroke: wait for the next one
    for (const v of m.pts) st.pts.push(v);
    this.renderLiveSoon();
  }
  remoteLaser(m) {
    if (!this.cap) return;
    const x = m.x * this.s + this.tx, y = m.y * this.s + this.ty, t = performance.now();
    this.remoteLive = m.live;
    this.laserHead = { x, y, t };
    const last = this.laserPts[this.laserPts.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= 2) this.laserPts.push({ x, y, t });
    this.laserLoop();
  }
  drawLaser(c, d) {
    const now = performance.now();
    c.setTransform(d, 0, 0, d, 0, 0);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const pts = this.laserPts;
    for (let i = 1; i < pts.length; i++) {
      const a = 1 - (now - pts[i].t) / LASER_FADE;
      if (a <= 0) continue;
      c.strokeStyle = 'rgba(255,45,45,' + (a * 0.85).toFixed(3) + ')';
      c.lineWidth = 2 + 6 * a;
      c.beginPath();
      c.moveTo(pts[i - 1].x, pts[i - 1].y);
      c.lineTo(pts[i].x, pts[i].y);
      c.stroke();
    }
    const h = this.laserHead;
    const a = this.laserLive ? 1 : 1 - (now - h.t) / LASER_FADE;
    if (a > 0) {
      const g = c.createRadialGradient(h.x, h.y, 0, h.x, h.y, 22);
      g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
      g.addColorStop(0.18, 'rgba(255,60,60,' + a + ')');
      g.addColorStop(0.45, 'rgba(255,0,0,' + (a * 0.45) + ')');
      g.addColorStop(1, 'rgba(255,0,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(h.x, h.y, 22, 0, Math.PI * 2);
      c.fill();
    }
  }
  laserAdd(e) {
    const [x, y] = this.local(e);
    const t = performance.now();
    this.laserHead = { x, y, t };
    const last = this.laserPts[this.laserPts.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= 2) this.laserPts.push({ x, y, t });
    this.laserDirty = true;
    this.laserLoop();
  }
  laserLoop() {
    if (this.laserRaf) return;
    const tick = () => {
      this.laserRaf = 0;
      const now = performance.now();
      this.laserPts = this.laserPts.filter(p => now - p.t < LASER_FADE);
      if (this.laserHead && !this.laserLive && now - this.laserHead.t >= LASER_FADE) this.laserHead = null;
      // keep the board's dot alive while the Pencil holds still
      if (this.laserDirty || (this.laserLive && now - (this.laserSentAt || 0) > 150)) this.postLaser(this.laserLive);
      this.renderLive();
      if (this.laserHead || this.laserPts.length) this.laserRaf = requestAnimationFrame(tick);
    };
    this.laserRaf = requestAnimationFrame(tick);
  }
  get laserLive() {
    if (this.ink && this.ink.laser) return true;
    return !!(this.remoteLive && this.laserHead && performance.now() - this.laserHead.t < 1000);
  }

  /* ----- input */
  bind() {
    if (IS_BOARD) return;   // the board copy takes no input
    const el = this.el;
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e, false));
    el.addEventListener('pointercancel', e => this.up(e, true));
    el.addEventListener('wheel', e => this.wheel(e), { passive: false });
    // stop iOS scroll, magnifier and callouts on the drawing surface
    el.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  down(e) {
    if (S.trayAuto) setTrayOpen(false);
    setActive(this.i);
    if (!this.cap) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this.rect = this.el.getBoundingClientRect();
    try { this.el.setPointerCapture(e.pointerId); } catch (_) {}

    if (e.pointerType === 'touch') {
      if (this.penDown) return;                       // palm rejection while Pencil is down
      this.touches.set(e.pointerId, this.local(e));
      if (S.fingerDraws && this.touches.size === 1 && !this.ink) {
        this.startInk(e, true);
        return;
      }
      if (this.ink && this.ink.touch) this.cancelInk(); // 2nd finger: it's a pinch, not a stroke
      this.tapStart = this.touches.size === 1
        ? { t: performance.now(), p: this.local(e) } : null;
      this.beginGesture();
      return;
    }

    // Pencil or mouse: always ink
    this.penDown = true;
    this.endAnim();
    if (this.swipe) { this.swipe = null; this.slideDx = 0; this.render(); }
    this.touches.clear(); this.gest = null; this.tapStart = null;
    this.startInk(e, false);
  }

  move(e) {
    if (this.ink && e.pointerId === this.ink.id) {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ev of (evs.length ? evs : [e])) this.addInk(ev);
      if (this.ink.erased !== undefined) { this.eraserAt = this.local(e); this.requestRender(); }
      else this.renderLiveSoon();
      return;
    }
    // Pencil hover (or a mouse) points the laser without touching the screen
    if (!this.ink && S.tool === 'laser' && this.cap && e.pointerType !== 'touch') {
      this.rect = this.el.getBoundingClientRect();
      this.laserAdd(e);
      return;
    }
    if (this.touches.has(e.pointerId)) {
      const p = this.local(e);
      this.touches.set(e.pointerId, p);
      if (this.tapStart && Math.hypot(p[0] - this.tapStart.p[0], p[1] - this.tapStart.p[1]) > 12) this.tapStart = null;
      this.updateGesture();
    }
  }

  up(e, cancelled) {
    if (this.ink && e.pointerId === this.ink.id) {
      if (cancelled) this.cancelInk(); else this.finishInk();
      this.touches.delete(e.pointerId);
      if (e.pointerType !== 'touch') this.penDown = false;
      return;
    }
    if (e.pointerType !== 'touch') this.penDown = false;
    if (!this.touches.has(e.pointerId)) return;
    this.touches.delete(e.pointerId);
    if (this.swipe && this.touches.size === 0) {
      const sw = this.swipe;
      this.swipe = null;
      this.finishSwipe(sw, cancelled);
    }
    if (!cancelled && this.tapStart && this.touches.size === 0 &&
        performance.now() - this.tapStart.t < 300) {
      this.tap(this.tapStart.p);
    }
    this.tapStart = null;
    this.beginGesture();
  }

  tap(p) {
    const now = performance.now();
    if (this.lastTap && now - this.lastTap.t < 350 &&
        Math.hypot(p[0] - this.lastTap.p[0], p[1] - this.lastTap.p[1]) < 40) {
      this.lastTap = null;
      if (this.fitted) this.zoomAt(p[0], p[1], this.s * 2.5);
      else this.fit();
      this.render();
      return;
    }
    this.lastTap = { t: now, p };
  }

  centroid() {
    let x = 0, y = 0;
    for (const [px, py] of this.touches.values()) { x += px; y += py; }
    const n = this.touches.size;
    return [x / n, y / n];
  }
  spread() {
    const pts = [...this.touches.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
  }
  beginGesture() {
    if (!this.touches.size) { this.gest = null; return; }
    this.endAnim();                              // a new touch finishes any slide in progress
    if (this.swipe && this.touches.size > 1) {   // a second finger turns a swipe into a pinch
      this.swipe = null;
      this.slideDx = 0;
    }
    if (!this.cap) return;
    const [cx, cy] = this.centroid();
    const one = this.touches.size === 1;
    // one finger on a page at normal size or zoomed out: swipe to the next / previous page
    if (one && !this.swipe && this.s <= this.fitScale() * 1.02) {
      this.swipe = { x0: cx, t0: performance.now(), dx: 0 };
      this.gest = null;
      return;
    }
    if (this.swipe) return;
    this.gest = { s: this.s, tx: this.tx, ty: this.ty, cx, cy, d: this.spread(), edge: one };
  }
  updateGesture() {
    if (this.swipe) {
      const [cx] = this.centroid();
      const sw = this.swipe;
      sw.dx = cx - sw.x0;
      const has = this.neighbor(sw.dx < 0 ? 1 : -1);
      this.slideDx = sw.dx * (has ? 1 : 0.3);    // resist at the first / last page
      this.requestRender();
      return;
    }
    const g = this.gest;
    if (!g) return;
    const [cx, cy] = this.centroid();
    // zoomed in: a sideways drag that starts with the page already at that edge turns the page
    if (g.edge && this.touches.size === 1) {
      const dx = cx - g.cx, dy = cy - g.cy;
      if (Math.hypot(dx, dy) > 12) {
        g.edge = false;
        const atEdge = dx < 0 ? g.tx + this.cap.w * g.s <= this.w + 2 : g.tx >= -2;
        if (Math.abs(dx) > Math.abs(dy) * 1.5 && atEdge && this.neighbor(dx < 0 ? 1 : -1)) {
          this.s = g.s; this.tx = g.tx; this.ty = g.ty;
          this.swipe = { x0: g.cx, t0: performance.now(), dx };
          this.gest = null;
          this.slideDx = dx;
          this.requestRender();
          return;
        }
      }
    }
    let ns = g.s;
    if (this.touches.size >= 2 && g.d > 10) {
      const f = this.fitScale();
      ns = clamp(g.s * (this.spread() / g.d), f * 0.5, f * 12);
    }
    const ix = (g.cx - g.tx) / g.s, iy = (g.cy - g.ty) / g.s;
    this.s = ns;
    this.tx = cx - ix * ns;
    this.ty = cy - iy * ns;
    this.fitted = false;
    this.requestRender();
  }

  neighbor(dir) {
    const other = S.split ? panes.find(q => q !== this).cap : null;
    const list = S.captures.filter(c => c !== other || c === this.cap);
    const i = list.indexOf(this.cap);
    return i < 0 ? null : list[i + dir] || null;
  }
  finishSwipe(sw, cancelled) {
    const dt = Math.max(1, performance.now() - sw.t0);
    const v = sw.dx / dt;   // px per ms
    const dir = sw.dx < 0 ? 1 : -1;
    const next = this.neighbor(dir);
    const go = !cancelled && next &&
      (Math.abs(sw.dx) > this.w * 0.18 || (Math.abs(sw.dx) > 40 && Math.abs(v) > 0.45));
    if (!go) {
      this.animateSlide(0, 220, () => { this.slideDx = 0; this.render(); });
      return;
    }
    this.lastTap = null;
    const to = -dir * this.w;
    const left = Math.abs(to - this.slideDx) / this.w;       // share of the way still to travel
    this.animateSlide(to, 280 + 220 * left, () => showInActive(next));
  }
  // glide slideDx to `to`, then run done(). endAnim() jumps straight to the end.
  animateSlide(to, ms, done) {
    this.endAnim();
    const from = this.slideDx, t0 = performance.now();
    const a = this.anim = { done };
    const step = () => {
      if (this.anim !== a) return;
      const k = Math.min(1, (performance.now() - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      this.slideDx = from + (to - from) * e;
      if (k < 1) { this.render(); requestAnimationFrame(step); }
      else this.endAnim();
    };
    step();
  }
  endAnim() {
    const a = this.anim;
    if (!a) return;
    this.anim = null;
    a.done();
  }

  wheel(e) {
    if (!this.cap) return;
    e.preventDefault();
    this.rect = this.el.getBoundingClientRect();
    const [x, y] = this.local(e);
    if (e.ctrlKey || e.metaKey) {
      this.zoomAt(x, y, this.s * Math.exp(-e.deltaY * 0.01));
    } else {
      this.tx -= e.deltaX; this.ty -= e.deltaY; this.fitted = false;
    }
    this.requestRender();
  }

  /* ----- ink */
  startInk(e, touch) {
    if (S.tool === 'laser') {
      this.ink = { id: e.pointerId, touch, laser: true };
      this.laserAdd(e);
      return;
    }
    const [x, y] = this.toImg(...this.local(e));
    if (S.tool === 'eraser') {
      this.ink = { id: e.pointerId, touch, erased: [] };
      this.eraserAt = this.local(e);
      this.eraseAt(x, y);
      this.requestRender();
      return;
    }
    const hl = S.tool === 'hl';
    const w = (SIZES[S.sizeIdx] * (hl ? HL_FACTOR : 1)) / this.s;
    this.ink = { id: e.pointerId, touch, stroke: { pts: [x, y], color: hl ? HL_COLOR : S.color, w, hl } };
    this.renderLiveSoon();
  }
  addInk(e) {
    if (this.ink.laser) { this.laserAdd(e); return; }
    const [x, y] = this.toImg(...this.local(e));
    if (this.ink.erased) { this.eraseAt(x, y); return; }
    const p = this.ink.stroke.pts;
    const lx = p[p.length - 2], ly = p[p.length - 1];
    if (Math.hypot(x - lx, y - ly) * this.s < 1) return;
    p.push(x, y);
  }
  scribbleErase(st) {
    if (!this.cap.strokes.length || !isScribble(st.pts, this.s)) return false;
    const p = st.pts, r = st.w / 2 + 3 / this.s;
    const step = 4;   // test every other point (points are ≥1px apart)
    const items = [];
    const strokes = this.cap.strokes;
    for (let i = strokes.length - 1; i >= 0; i--) {
      let hit = false;
      for (let k = 0; k < p.length && !hit; k += step) hit = strokeHit(strokes[i], p[k], p[k + 1], r);
      if (hit) { items.push({ stroke: strokes[i], index: i }); strokes.splice(i, 1); }
    }
    if (!items.length) return false;
    this.cap.undo.push({ t: 'erase', items });
    return true;
  }
  eraseAt(x, y) {
    const strokes = this.cap.strokes;
    const r = ERASER_R / this.s;
    let hit = false;
    for (let i = strokes.length - 1; i >= 0; i--) {
      if (strokeHit(strokes[i], x, y, r)) {
        this.ink.erased.push({ stroke: strokes[i], index: i });
        strokes.splice(i, 1);
        hit = true;
      }
    }
    if (hit) capsShownIn(this.cap).forEach(p => p !== this && p.requestRender());
  }
  finishInk() {
    const ink = this.ink;
    this.ink = null;
    this.eraserAt = null;
    if (ink && ink.laser) {
      if (this.laserHead) this.laserHead.t = performance.now();
      this.postLaser(false);
      this.laserLoop();             // let the trail fade out
      return;
    }
    if (!ink || !this.cap) { this.render(); return; }
    if (!ink.erased && S.scribble && !ink.stroke.hl && this.scribbleErase(ink.stroke)) {
      // handled: the scribble removed ink and is not kept itself
    } else if (ink.erased) {
      if (ink.erased.length) this.cap.undo.push({ t: 'erase', items: ink.erased });
    } else {
      this.cap.strokes.push(ink.stroke);
      this.cap.undo.push({ t: 'add', stroke: ink.stroke });
    }
    saveCapSoon(this.cap);
    renderCap(this.cap);
    this.render();
    updateButtons();
  }
  cancelInk() {
    if (!this.ink) return;
    const ink = this.ink;
    this.ink = null;
    this.eraserAt = null;
    if (ink.laser) { this.postLaser(false); this.laserLoop(); return; }
    if (ink.erased && ink.erased.length && this.cap) {
      // put erased strokes back
      ink.erased.slice().reverse().forEach(({ stroke, index }) => this.cap.strokes.splice(index, 0, stroke));
      renderCap(this.cap);
    }
    this.render();
  }
  renderLiveSoon() {
    if (this.liveRaf) return;
    this.liveRaf = requestAnimationFrame(() => { this.liveRaf = 0; this.renderLive(); });
  }
}

const panes = $$('.pane').map((el, i) => new Pane(el, i));
const activePane = () => panes[S.split ? S.active : 0];

/* ------------------------------------------------ board link: main side */
function inkSig(cap) {
  let n = 0;
  for (const st of cap.strokes) n += st.pts.length;
  return cap.strokes.length + ':' + n;
}
let lastStateJson = '';
// Called after every redraw. Sends what is on screen; ink rides along when it changed.
function postState() {
  if (IS_BOARD) return;
  Teach.update();
  const m = { t: 'state', split: S.split, panes: [] };
  for (const p of panes) {
    const ps = p.remoteState();
    if (ps.id) {
      const sig = inkSig(p.cap);
      if (!p.sentInk || p.sentInk.id !== ps.id || p.sentInk.sig !== sig) {
        ps.ink = p.cap.strokes;
        p.sentInk = { id: ps.id, sig };
      }
    }
    m.panes.push(ps);
  }
  const json = JSON.stringify(m);
  if (json === lastStateJson) return;
  lastStateJson = json;
  Link.post(m);
}
function postRun() { Link.post({ t: 'run', now: window.RunSlide.now }); }   // counts for the start slides, nothing else
function setRun(now) { window.RunSlide.now = now; panes.forEach(p => p.cap && p.cap.meta && p.cap.meta.run && p.requestRender()); postRun(); }
function pagesChanged() { if (!IS_BOARD) Link.post({ t: 'pages' }); }

/* ----------------------------------------------- board link: board side */
const Board = {
  state: null,
  ink: new Map(),      // newest strokes per page id, as sent by the main copy
  timer: 0,
  loading: null,
  again: false,

  onMessage(m) {
    if (m.t === 'state') this.apply(m);
    else if (m.t === 'pages') { clearTimeout(this.timer); this.timer = setTimeout(() => this.reload(), 120); }
    else if (m.t === 'live' && panes[m.i]) panes[m.i].remoteLiveStroke(m);
    else if (m.t === 'laser' && panes[m.i]) panes[m.i].remoteLaser(m);
    else if (m.t === 'run') { window.RunSlide.now = m.now || {}; panes.forEach(p => p.cap && p.cap.meta && p.cap.meta.run && p.requestRender()); }
    else if (m.t === 'timer') { Timer.end = m.end; Timer.held = m.held || 0; Timer.run(); }
  },

  apply(m) {
    this.state = m;
    if (S.split !== m.split) {
      S.split = m.split;
      $('#stage').classList.toggle('split', S.split);
    }
    let missing = false;
    m.panes.forEach((ps, i) => {
      const p = panes[i];
      if (ps.id && ps.ink) this.ink.set(ps.id, ps.ink);
      const cap = ps.id ? S.captures.find(c => c.id === ps.id) || null : null;
      if (ps.id && !cap) { missing = true; return; }
      if (cap && this.ink.has(cap.id)) cap.strokes = this.ink.get(cap.id);
      if (cap && cap.answer && !!cap.showAns !== !!ps.ans) {   // answers were shown or hidden
        cap.showAns = !!ps.ans;
        releaseImg(cap);
        ensureImg(cap).then(() => { if (p.cap === cap) p.render(); });
      }
      if (p.cap !== cap) {
        p.cap = cap;
        p.ink = null;
        p.el.classList.toggle('has', !!cap);
        if (cap && !cap.img) ensureImg(cap).then(() => { if (p.cap === cap) p.render(); });
        scheduleTrim();
      }
      p.remote = ps;
      p.applyRemote();
    });
    if (missing) this.reload();
  },

  // read the page list again from this iPad's storage (the main copy wrote it)
  reload() {
    if (this.loading) { this.again = true; return this.loading; }
    this.loading = (async () => {
      const data = await DB.all();
      if (data) {
        const pos = r => (r.order == null ? r.num : r.order);
        const old = new Map(S.captures.map(c => [c.id, c]));
        S.captures = data.caps.sort((a, b) => pos(a) - pos(b)).filter(r => r.thumb).map(r => {
          const o = old.get(r.id);
          if (o && o.w === r.w && o.h === r.h && o.blob.size === r.blob.size) {
            old.delete(r.id);
            o.order = pos(r);
            o.answer = r.answer || null;
            o.meta = r.meta || null;
            return o;
          }
          return makeCap({
            id: r.id, num: r.num, order: pos(r), kind: r.kind || 'photo', page: r.page || null,
            blob: r.blob, w: r.w, h: r.h, thumb: r.thumb, answer: r.answer || null, meta: r.meta || null,
            strokes: this.ink.get(r.id) || data.ink.get(r.id) || [],
          });
        });
        for (const c of old.values()) { c.dead = true; releaseImg(c); }
        for (const p of panes) if (p.cap && !S.captures.includes(p.cap)) { p.cap = null; p.el.classList.remove('has'); p.render(); }
      }
      this.loading = null;
      if (this.again) { this.again = false; return this.reload(); }
      if (this.state) {
        const st = this.state;
        const known = st.panes.every(ps => !ps.id || S.captures.some(c => c.id === ps.id));
        if (known) this.apply(st);
      }
    })();
    return this.loading;
  },
};

function setActive(i) {
  if (!S.split) i = 0;
  if (S.active === i) return;
  S.active = i;
  panes.forEach(p => p.el.classList.toggle('active', p.i === i));
  renderTray();
  updateButtons();
  saveMeta();
}

function showInActive(cap) {
  activePane().show(cap);
  renderTray();
  updateButtons();
  saveMeta();
}

/* ------------------------------------------------------------------ tray */
// ---- auto-hiding page strip
const TRAY_LINGER = 4000;   // ms the strip stays up after you last touched it
let trayTimer = 0;
function setTrayOpen(open) {
  clearTimeout(trayTimer);
  const was = document.body.classList.contains('tray-open');
  document.body.classList.toggle('tray-open', open);
  if (!open) return;
  if (!was) {   // just came up: make sure the current page is in view
    const cur = $('.thumb.current');
    if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  if (S.trayAuto) trayTimer = setTimeout(() => setTrayOpen(false), TRAY_LINGER);
}
function applyTrayMode() {
  document.body.classList.toggle('tray-auto', S.trayAuto);
  setTrayOpen(true);
}
function updateTrayTab() {
  const cur = activePane().cap;
  const i = S.captures.indexOf(cur);
  $('#trayPos').textContent = S.captures.length ? (i >= 0 ? i + 1 : '–') + ' / ' + S.captures.length : 'Pages';
}

function renderTray() {
  const box = $('#thumbs');
  box.textContent = '';
  if (!S.captures.length) {
    const d = document.createElement('div');
    d.className = 'tray-empty';
    d.textContent = 'Your slides and photos show up here.';
    box.append(d);
    return;
  }
  const cur = activePane().cap;
  for (const cap of S.captures) {
    const b = document.createElement('button');
    b.className = 'thumb';
    if (capsShownIn(cap).length) b.classList.add('shown');
    if (cap === cur) b.classList.add('current');
    const img = document.createElement('img');
    img.src = cap.thumb;
    const n = document.createElement('span');
    n.className = 'num';
    if (cap.kind === 'slide') n.textContent = cap.page;
    else { n.classList.add('photo'); n.textContent = cap.kind === 'blank' ? 'Blank' : 'Photo'; }
    const del = document.createElement('span');
    del.className = 'del'; del.textContent = '×'; del.setAttribute('role', 'button');
    b.append(img, n, del);
    b.addEventListener('click', e => {
      if (e.target === del) { deleteCapture(cap); return; }
      showInActive(cap);
    });
    box.append(b);
  }
  updateTrayTab();
  const curEl = $('.thumb.current', box);
  if (curEl) curEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function deleteCapture(cap, quiet) {   // quiet: a page Mission Control made, taken down again
  const what = cap.kind === 'slide' ? 'slide' : cap.kind === 'blank' ? 'page' : 'photo';
  if (!quiet && (cap.strokes.length || cap.kind === 'slide') && !confirm('Remove this ' + what + (cap.strokes.length ? ' and its markings?' : '?'))) return;
  const idx = S.captures.indexOf(cap);
  if (idx < 0) return;
  S.captures.splice(idx, 1);
  cap.dead = true;
  releaseImg(cap);
  clearTimeout(pendingSaves.get(cap));
  pendingSaves.delete(cap);
  DB.delCap(cap.id).then(pagesChanged);
  for (const p of capsShownIn(cap)) {
    const other = panes.find(q => q !== p).cap;
    // stay in place: show the page that took this one's spot, else the one before
    const next = [S.captures[idx], S.captures[idx - 1]].find(c => c && c !== other) || null;
    p.show(next);
  }
  renderTray();
  updateButtons();
  saveMeta();
}

/* ----------------------------------------------------------------- tools */
function updateToolUi() {
  $$('.swatch').forEach(b => b.classList.toggle('on', S.tool === 'pen' && b.dataset.color === S.color));
  $$('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === S.tool));
  const dot = $('#sizeDot');
  dot.style.setProperty('--d', (SIZES[S.sizeIdx] * 1.6 + 2) + 'px');
  dot.style.setProperty('--pen', S.tool === 'hl' ? HL_COLOR : S.tool === 'eraser' ? '#fff' : S.tool === 'laser' ? '#ff2d2d' : S.color);
  $('#fingerLabel').textContent = S.fingerDraws ? 'Finger: draw' : 'Finger: move';
  $('[data-act="finger"]').classList.toggle('on', S.fingerDraws);
  $('#scribbleLabel').textContent = S.scribble ? 'Scribble: on' : 'Scribble: off';
  $('#trayLabel').textContent = S.trayAuto ? 'Page strip: auto-hide' : 'Page strip: always shown';
  $('[data-act="trayAuto"]').classList.toggle('on', S.trayAuto);
  $('[data-act="scribble"]').classList.toggle('on', S.scribble);
  $('[data-act="split"]').classList.toggle('on', S.split);
}

function updateButtons() {
  Teach.update(true);
  const cap = activePane().cap;
  $('[data-act="undo"]').disabled = !(cap && cap.undo.length);
  $('[data-act="clearInk"]').disabled = !(cap && cap.strokes.length);
  $('[data-act="rotate"]').disabled = !cap;
  $('[data-act="fit"]').disabled = !cap;
  $('[data-act="save"]').disabled = !panes.some(p => p.cap && (S.split || p.i === 0));
}

function undo() {
  const cap = activePane().cap;
  if (!cap || !cap.undo.length) return;
  const a = cap.undo.pop();
  if (a.t === 'add') {
    const i = cap.strokes.lastIndexOf(a.stroke);
    if (i >= 0) cap.strokes.splice(i, 1);
  } else if (a.t === 'erase') {
    a.items.slice().reverse().forEach(({ stroke, index }) => cap.strokes.splice(index, 0, stroke));
  } else if (a.t === 'clear') {
    cap.strokes = a.strokes;
  }
  saveCapSoon(cap);
  renderCap(cap);
  updateButtons();
}

function clearInk() {
  const cap = activePane().cap;
  if (!cap || !cap.strokes.length) return;
  cap.undo.push({ t: 'clear', strokes: cap.strokes });
  cap.strokes = [];
  saveCapSoon(cap);
  renderCap(cap);
  updateButtons();
  toast('Ink cleared. Undo brings it back.');
}

async function rotate() {
  const cap = activePane().cap;
  if (!cap) return;
  const src = await ensureImg(cap);
  if (!src) return;
  const { w, h } = cap;
  const c = document.createElement('canvas');
  c.width = h; c.height = w;
  const x = c.getContext('2d');
  x.translate(h, 0);
  x.rotate(Math.PI / 2);
  x.drawImage(src, 0, 0, w, h);
  const blob = await canvasToBlob(c);
  const thumb = makeThumb(c, h, w);
  freeCanvas(c);
  // move every stroke (including ones only in undo history) to the rotated frame
  const all = new Set(cap.strokes);
  for (const a of cap.undo) {
    if (a.stroke) all.add(a.stroke);
    if (a.items) a.items.forEach(it => all.add(it.stroke));
    if (a.strokes) a.strokes.forEach(s => all.add(s));
  }
  for (const st of all) {
    const p = st.pts;
    for (let i = 0; i < p.length; i += 2) {
      const ox = p[i], oy = p[i + 1];
      p[i] = h - oy; p[i + 1] = ox;
    }
  }
  releaseImg(cap);
  Object.assign(cap, { blob, w: h, h: w, thumb });
  cap.timg.src = thumb;
  DB.putCap(cap);
  DB.putInk(cap).then(pagesChanged);
  await ensureImg(cap);
  panes.forEach(p => (p.sentInk = null));   // strokes moved: send them to the board again
  capsShownIn(cap).forEach(p => { p.fit(); p.render(); });
  renderTray();
}

function toggleSplit() {
  S.split = !S.split;
  $('#stage').classList.toggle('split', S.split);
  if (S.split) {
    const left = panes[0].cap;
    if (!panes[1].cap) {
      const other = [...S.captures].reverse().find(c => c !== left) || null;
      panes[1].show(other);
    }
    S.active = -1;
    setActive(other1Empty() ? 1 : 0);
  } else {
    if (S.active === 1 && panes[1].cap) panes[0].show(panes[1].cap);
    panes[1].show(null);
    S.active = -1;
    setActive(0);
  }
  updateToolUi();
  renderTray();
  updateButtons();
  saveMeta();
}
function other1Empty() { return !panes[1].cap; }

function clearAll() {
  pendingSaves.forEach(t => clearTimeout(t));
  pendingSaves.clear();
  DB.clear().then(pagesChanged);
  S.captures.forEach(c => { c.dead = true; releaseImg(c); });
  S.captures = [];
  S.nextNum = 1;
  panes.forEach(p => p.show(null));
  renderTray();
  updateButtons();
}

// next period, same deck: slides stay, photos, blank pages and all ink go
function keepSlidesOnly() {
  pendingSaves.forEach(t => clearTimeout(t));
  pendingSaves.clear();
  if (S.split) toggleSplit();
  const slides = [];
  for (const c of S.captures) {
    if (c.kind === 'slide' && !(c.meta && (c.meta.go || c.meta.mc))) {   // the last class's results go too
      c.strokes = []; c.undo = []; if (c.showAns) { c.showAns = false; releaseImg(c); } slides.push(c);
    } else { c.dead = true; releaseImg(c); DB.delCap(c.id); }
  }
  DB.clearInk().then(pagesChanged);
  S.captures = slides;
  panes[0].show(slides[0] || null);
  renderTray();
  updateButtons();
  saveMeta();
}

async function newClass() {
  if (!S.captures.length) { toast('Nothing to clear'); return; }
  const opts = [];
  if (S.captures.some(c => c.kind === 'slide')) {
    opts.push({ label: 'Keep the slides', note: 'Clears photos, blank pages and all ink', value: 'keep', primary: true });
  }
  opts.push({ label: 'Clear everything', value: 'all', danger: true });
  const pick = await choose('New class',
    'What you clear is erased from this iPad. Anything you have not saved to Photos or Files will be gone.', opts);
  if (pick === 'all') clearAll();
  else if (pick === 'keep') keepSlidesOnly();
}

/* ------------------------------------------------------- chooser / busy */
function choose(title, msg, opts) {
  return new Promise(res => {
    $('#chTitle').textContent = title;
    $('#chMsg').textContent = msg || '';
    const box = $('#chBtns');
    box.textContent = '';
    const done = v => { $('#chooser').hidden = true; res(v); };
    for (const o of [...opts, { label: 'Cancel', value: null }]) {
      const b = document.createElement('button');
      b.className = 'btn' + (o.primary ? ' primary' : '') + (o.danger ? ' danger' : '');
      b.textContent = o.label;
      if (o.note) { const n = document.createElement('small'); n.textContent = o.note; b.append(n); }
      b.onclick = () => done(o.value);
      box.append(b);
    }
    $('#chooser').hidden = false;
  });
}
function busy(msg) {
  $('#busy').hidden = !msg;
  if (msg) $('#busyMsg').textContent = msg;
}

function go(dir) {
  const n = activePane().neighbor(dir);
  if (n) showInActive(n);
}

function setUiHidden(hidden) {
  document.body.classList.toggle('ui-hidden', hidden);
}

/* ---------------------------------------------------------------- camera */
const Cam = {
  stream: null,
  stopTimer: 0,
  burstCount: 0,
  burstLast: null,

  async open() {
    clearTimeout(this.stopTimer);
    $('#camera').hidden = false;
    $('#camError').hidden = true;
    this.burstCount = 0; this.burstLast = null;
    this.updateLast();
    const v = $('#camVideo');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.fail('A live camera needs this page to be opened from its https:// web address.');
      return;
    }
    try {
      if (!this.stream || !this.stream.active) {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 } },
        });
      }
      if (v.srcObject !== this.stream) v.srcObject = this.stream;
      await v.play().catch(() => {});
    } catch (err) {
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      this.fail(denied
        ? 'Camera access was blocked. On the iPad go to Settings → Safari → Camera and choose Allow (or Ask), then try again.'
        : 'The camera could not start (' + (err && err.name || 'error') + ').');
    }
  },

  fail(msg) {
    $('#camErrorMsg').textContent = msg;
    $('#camError').hidden = false;
  },

  close(showLast = true) {
    $('#camera').hidden = true;
    if (showLast && this.burstLast) showInActive(this.burstLast);
    this.burstLast = null;
    // keep the camera warm for a minute so the next snap is instant
    clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => this.stop(), 60000);
  },

  stop() {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    $('#camVideo').srcObject = null;
  },

  async snap() {
    const v = $('#camVideo');
    if (!v.videoWidth) return;
    const f = $('#flash');
    f.classList.add('go');
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('go')));
    const cap = await addPage(v, v.videoWidth, v.videoHeight, { after: this.burstLast || activePane().cap });
    this.burstCount++;
    this.burstLast = cap;
    this.updateLast();
    renderTray();
  },

  updateLast() {
    const box = $('#camLast');
    box.hidden = !this.burstLast;
    $('#camClose').textContent = this.burstCount ? 'Done (' + this.burstCount + ')' : 'Done';
    if (this.burstLast) {
      $('img', box).src = this.burstLast.thumb;
      $('span', box).textContent = this.burstCount;
    }
  },
};

/* ------------------------------------------------------------------ save */
function capCanvas(cap, scale = 1) {
  const c = document.createElement('canvas');
  c.width = Math.round(cap.w * scale); c.height = Math.round(cap.h * scale);
  const x = c.getContext('2d');
  x.scale(scale, scale);
  x.fillStyle = '#fff'; x.fillRect(0, 0, cap.w, cap.h);
  x.drawImage(cap.img, 0, 0, cap.w, cap.h);
  paintRun(x, cap);
  drawStrokes(x, cap.strokes);
  return c;
}

function sideBySideCanvas(a, b) {
  let H = Math.min(Math.max(a.h, b.h), 2400);
  let wa = a.w * H / a.h, wb = b.w * H / b.h;
  let gap = Math.round(H * 0.02);
  // stay under iOS canvas size limits
  const area = (wa + wb + gap) * H;
  if (area > 16e6) {
    const k = Math.sqrt(16e6 / area);
    H *= k; wa *= k; wb *= k; gap *= k;
  }
  const c = document.createElement('canvas');
  c.width = Math.round(wa + wb + gap); c.height = Math.round(H);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  for (const [cap, ox] of [[a, 0], [b, wa + gap]]) {
    x.save();
    x.translate(ox, 0);
    x.scale(H / cap.h, H / cap.h);
    x.drawImage(cap.img, 0, 0, cap.w, cap.h);
    paintRun(x, cap);
    drawStrokes(x, cap.strokes);
    x.restore();
  }
  return c;
}

const Save = {
  file: null,
  previewUrl: null,

  open() {
    const vis = panes.filter(p => p.cap && (S.split || p.i === 0));
    if (!vis.length) { toast('Nothing to save yet'); return; }
    this.reset();
    $('#saveSheet').hidden = false;
    const choices = $('#saveChoices');
    choices.textContent = '';
    if (S.split && vis.length === 2) {
      const opts = [
        ['Left side', () => capCanvas(panes[0].cap)],
        ['Right side', () => capCanvas(panes[1].cap)],
        ['Both, side by side', () => sideBySideCanvas(panes[0].cap, panes[1].cap)],
      ];
      for (const [label, make] of opts) {
        const b = document.createElement('button');
        b.className = 'btn'; b.textContent = label;
        b.onclick = () => this.prepare(make);
        choices.append(b);
      }
    } else {
      this.prepare(() => capCanvas(vis[0].cap));
    }
  },

  async prepare(make) {
    $$('#saveChoices .btn').forEach(b => (b.disabled = true));
    try {
      await Promise.all(panes.filter(p => p.cap).map(p => ensureImg(p.cap)));
      const c = make();
      const blob = await canvasToBlob(c, 'image/jpeg', 0.92);
      freeCanvas(c);
      const d = new Date();
      const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + '.' +
        String(d.getMinutes()).padStart(2, '0') + '.' + String(d.getSeconds()).padStart(2, '0');
      this.file = new File([blob], 'BoardCam ' + stamp + '.jpg', { type: 'image/jpeg' });
      if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = URL.createObjectURL(blob);
      $('#savePreview').src = this.previewUrl;
      $('#saveChoices').hidden = true;
      $('#saveReady').hidden = false;
    } catch (e) {
      toast('Could not make the image');
      $$('#saveChoices .btn').forEach(b => (b.disabled = false));
    }
  },

  async share() {
    if (!this.file) return;
    if (NATIVE && NATIVE.saveImage) {   // inside the native iPad app: use its share sheet
      const file = this.file;
      const data = await new Promise(res => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(',')[1]);
        r.readAsDataURL(file);
      });
      NATIVE.saveImage.postMessage({ name: file.name, data });
      this.close();
      return;
    }
    const files = [this.file];
    if (navigator.canShare && navigator.canShare({ files })) {
      try {
        await navigator.share({ files });
        this.close();
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = this.previewUrl;
    a.download = this.file.name;
    document.body.append(a);
    a.click();
    a.remove();
    this.close();
  },

  reset() {
    this.file = null;
    $('#saveChoices').hidden = false;
    $('#saveReady').hidden = true;
    $('#savePreview').removeAttribute('src');
  },

  close() {
    $('#saveSheet').hidden = true;
    this.reset();
    if (this.previewUrl) { URL.revokeObjectURL(this.previewUrl); this.previewUrl = null; }
  },
};

/* --------------------------------------------------------- teacher notes
 * Some decks come with a page of teacher notes for each slide (answers, hints,
 * talking points). They show in a column on the iPad and are never sent to the board:
 * the board copy has no such column, and the notes are not part of the page picture.
 * Careful: plain screen mirroring shows the whole iPad screen, notes included.
 */
const PHASES = [['open', 'Today', '#1f2937'], ['warm', 'Warm-up', '#a3325a'], ['ready', 'Pre-skills', '#0f7b6c'], ['pod', 'POD', '#7b3fa0'], ['test', 'Test', '#b42318'], ['special', 'Activity', '#7b3fa0'], ['launch', 'Launch', '#7b3fa0'], ['boards', 'Boards', '#0f7b6c'], ['notes', 'Notes', '#b5610f'], ['cyu', 'CYU', '#1e63c4'], ['check', 'Check', '#1e5fa8'], ['book', 'Book', '#475569'], ['extra', 'Activity', '#7b3fa0'], ['done', 'Finished', '#0f7b6c'], ['hw', 'Homework', '#8a5a00']];
const Teach = {
  on: localStorage.getItem('bc.teach') !== '0',
  url: null, shown: undefined, sig: '',
  any() { return S.captures.some(c => c.teacher || c.answer || c.meta); },
  toggle() {
    this.on = !this.on;
    localStorage.setItem('bc.teach', this.on ? '1' : '0');
    this.update(true);
  },
  deckOf(cap) { return cap && cap.deck ? S.captures.filter(c => c.deck === cap.deck) : []; },
  // show or hide the answers on the slide itself (the class sees this)
  answers(cap) {
    if (!cap || !cap.answer) return;
    cap.showAns = !cap.showAns;
    releaseImg(cap);
    ensureImg(cap).then(() => renderCap(cap));
    renderCap(cap);
    this.update(true);
  },
  update(force) {
    if (IS_BOARD) return;
    const any = this.any();
    const btn = $('[data-act="teach"]');
    btn.hidden = !any;
    btn.classList.toggle('on', any && this.on);
    const box = $('#teach');
    const show = any && this.on;
    if (box.hidden === show) box.hidden = !show;
    if (!show) return;
    const cap = activePane().cap || null;
    const sig = cap ? cap.id + (cap.showAns ? 'a' : '') + S.captures.length : '';
    if (!force && cap === this.shown && sig === this.sig) return;
    const newCap = cap !== this.shown;
    this.shown = cap; this.sig = sig;

    // phase strip, slide numbers, title, buttons
    const deck = this.deckOf(cap);
    const ph = cap && cap.meta ? cap.meta.ph : null;
    const strip = $('#tcStrip');
    strip.textContent = '';
    if (deck.length) for (const [k, name, colour] of PHASES) {
      const first = deck.find(c => c.meta && c.meta.ph === k);
      if (!first) continue;
      const b = document.createElement('button');
      b.textContent = name;
      b.style.background = colour;
      b.className = k === ph ? 'cur' : '';
      b.onclick = () => showInActive(first);
      strip.append(b);
    }
    const dots = $('#tcDots');
    dots.textContent = '';
    const same = ph ? deck.filter(c => c.meta && c.meta.ph === ph) : [];
    if (same.length > 1) same.forEach((c, n) => {
      const b = document.createElement('button');
      b.textContent = n + 1;
      if (c === cap) { b.className = 'cur'; b.style.background = (PHASES.find(p => p[0] === ph) || [])[2] || '#444'; }
      b.onclick = () => showInActive(c);
      dots.append(b);
    });
    $('#tcNow').textContent = cap && cap.meta ? cap.meta.title : '';
    const pane = activePane();
    $('#tcBack').disabled = !pane.neighbor(-1);
    $('#tcNext').disabled = !pane.neighbor(1);
    const ans = $('#tcAns');
    ans.hidden = !(cap && cap.answer);
    ans.textContent = cap && cap.showAns ? 'Hide answers' : 'Show answers';
    ans.classList.toggle('on', !!(cap && cap.showAns));

    if (!newCap && !force) return;
    if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
    const img = $('#teachImg');
    const has = !!(cap && cap.teacher);
    img.hidden = !has;
    $('#teachNone').hidden = has;
    if (has) { this.url = URL.createObjectURL(cap.teacher); img.src = this.url; if (newCap) $('#teachScroll').scrollTop = 0; }
    else img.removeAttribute('src');
  },
};
/* A countdown in the corner of the page, on the iPad and on the board, over slides, photos and the
   camera pages alike. Started from the Timer button in the toolbar (or the presenter panel); the board
   copy is told when it ends, or how much is left while paused, and both count down on their own. */
const Timer = {
  end: 0, held: 0, mins: 0, tick: 0, rang: true, audio: null,
  post() { Link.post({ t: 'timer', end: this.end, held: this.held }); },
  set(mins) {
    this.mins = mins; this.held = 0; this.rang = !mins;
    this.end = mins ? Date.now() + mins * 60000 : 0;
    if (mins) this.wake();
    this.post(); this.run();
  },
  add(mins) {   // more or less time, running or paused; after "Time!" adding starts a fresh count
    const ms = mins * 60000;
    const left = this.held || (this.end > Date.now() ? this.end - Date.now() : 0);
    if (ms < 0 && left + ms < 1000) return;   // taking a minute off never ends the timer; Stop does that
    if (this.held) this.held += ms;
    else if (left) this.end += ms;
    else return this.set(mins);
    this.post(); this.run();
  },
  pause() {
    if (this.held) { this.end = Date.now() + this.held; this.held = 0; }
    else if (this.end > Date.now()) { this.held = this.end - Date.now(); this.end = 0; }
    else return;
    this.post(); this.run();
  },
  /* iPad only plays sound started by a tap, so the sound is set up when the timer is started */
  wake() {
    if (IS_BOARD) return;
    try { this.audio = this.audio || new (window.AudioContext || window.webkitAudioContext)(); this.audio.resume(); } catch (_) {}
  },
  ring() {
    const a = this.audio;
    if (IS_BOARD || !a) return;
    try {
      [0, 0.35, 0.7].forEach(t => {
        const o = a.createOscillator(), g = a.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(a.destination);
        g.gain.setValueAtTime(0.0001, a.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.5, a.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t + 0.28);
        o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.3);
      });
    } catch (_) {}
  },
  run() {
    clearInterval(this.tick);
    this.draw();
    if (this.end) this.tick = setInterval(() => this.draw(), 250);
  },
  draw() {
    const el = $('#timer');
    const left = this.held ? this.held : (this.end ? this.end - Date.now() : null);
    if (left === null || left < -15000) {   // "Time!" stays up for 15 seconds
      if (this.end) { this.end = 0; this.mins = 0; clearInterval(this.tick); }
      el.hidden = true;
    } else {
      const secs = Math.max(0, Math.ceil(left / 1000));
      el.hidden = false;
      el.textContent = left <= 0 ? 'Time!' : Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
      el.className = left <= 0 ? 'done' : (this.held ? 'held' : (secs <= 10 ? 'low' : ''));
      if (left <= 0 && !this.rang) { this.rang = true; this.ring(); }
    }
    const on = !!(this.end || this.held);
    for (const b of document.querySelectorAll('#tcTimer button')) b.classList.toggle('cur', on && +b.dataset.min === this.mins && this.mins > 0);
    const tb = document.querySelector('[data-menu="menuTimer"]');
    if (tb) {
      tb.classList.toggle('on', on);
      $('#tmPause').textContent = this.held ? 'Resume' : 'Pause';
      for (const id of ['#tmPause', '#tmStop']) $(id).disabled = !on;
    }
  },
};
$('#tcTimer').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.add) Timer.add(+b.dataset.add); else Timer.set(+b.dataset.min);
});
$('#menuTimer').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const k = b.dataset.timer;
  if (k === 'pause') { Timer.pause(); return; }          // stays open, to resume with one more tap
  closeMenus();
  if (k === 'stop') Timer.set(0);
  else if (k === 'add') Timer.add(1);
  else if (k === 'other') {   // typed in the menu: a pop-up question does not work in the native app
    const v = parseFloat($('#tmMin').value);
    if (v > 0 && v <= 180) Timer.set(v); else toast('Type the minutes first, then Start.');
  } else Timer.set(+k);
});
$('#tmMin').addEventListener('keydown', e => { if (e.key === 'Enter') { e.target.blur(); $('[data-timer="other"]').click(); } });
$('#teachImg').addEventListener('click', () => $('#teach').classList.toggle('wide'));   // tap the notes to read them bigger
$('#tcBack').onclick = () => go(-1);
$('#tcNext').onclick = () => go(1);
$('#tcAns').onclick = () => Teach.answers(activePane().cap);

/* ------------------------------------------------------------- This week
 * Lists the PDFs in your "This Week" Google Drive folder and opens one as slides.
 * The list comes from a small Google Apps Script you deploy yourself (the "courier");
 * its link, which includes a key, is pasted in once and kept on this iPad.
 * BoardCam only downloads from that link. It never uploads anything.
 * Decks you have opened are kept on the iPad so they still open without Wi-Fi.
 */
const Week = {
  LINK: 'bc.weekLink', LIST: 'bc.weekList', CACHE: 'boardcam-week',
  link() { return localStorage.getItem(this.LINK) || ''; },
  saved() { try { return JSON.parse(localStorage.getItem(this.LIST) || 'null'); } catch (_) { return null; } },
  url(extra) {
    const u = new URL(this.link());
    for (const k in extra) u.searchParams.set(k, extra[k]);
    return u.href;
  },
  isTeacher(it) { return /_Teacher\.pdf$/i.test(it.name); },
  // the teacher-notes file that goes with a deck: same folder, same name plus _Teacher
  partner(it) {
    if (it.mate) return it.mate;   // Mission Control names it for a week the courier is not listing
    const want = it.name.replace(/\.pdf$/i, '_Teacher.pdf').toLowerCase();
    const all = (this.saved() || {}).items || [];
    return all.find(x => (x.group || '') === (it.group || '') && x.name.toLowerCase() === want) || null;
  },
  cacheKey(it) { return new URL('week-cache/' + encodeURIComponent(it.id) + '?m=' + encodeURIComponent(it.modified || ''), location.href).href; },
  async cache() { try { return await caches.open(this.CACHE); } catch (_) { return null; } },
  async getJson(extra) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const res = await fetch(this.url(extra), { redirect: 'follow', signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (!j || !j.ok) throw new Error((j && j.error) || 'bad answer');
      return j;
    } finally { clearTimeout(timer); }
  },

  open() {
    $('#weekSheet').hidden = false;
    if (!this.link()) return this.askLink();
    this.show(this.saved(), 'Checking your folder…');
    this.refresh();
  },
  close() { $('#weekSheet').hidden = true; },
  askLink() {
    $('#weekSheet').hidden = false;
    $('#wkTitle').textContent = 'This week link';
    $('#wkMsg').textContent = 'Paste the link from your courier script. You only do this once on each iPad.';
    $('#wkLinkBox').hidden = false;
    $('#wkList').hidden = true;
    $('#wkRefresh').hidden = true;
    $('#wkLink').value = this.link();
  },
  saveLink() {
    const v = $('#wkLink').value.trim();
    if (!v) { localStorage.removeItem(this.LINK); localStorage.removeItem(this.LIST); this.close(); toast('This week link removed.'); return; }
    let ok = false;
    try { ok = new URL(v).protocol === 'https:'; } catch (_) {}
    if (!ok) { $('#wkMsg').textContent = 'That does not look like a link. It should start with https://'; return; }
    localStorage.setItem(this.LINK, v);
    localStorage.removeItem(this.LIST);
    this.open();
  },
  async refresh() {
    try {
      const j = await this.getJson({});
      const list = { title: j.title || 'This week', items: j.items || [], warn: j.warn || '', at: Date.now() };
      localStorage.setItem(this.LIST, JSON.stringify(list));
      if (!$('#weekSheet').hidden && $('#wkLinkBox').hidden) this.show(list, '');
    } catch (e) {
      console.error(e);
      if (!$('#weekSheet').hidden && $('#wkLinkBox').hidden) {
        const old = this.saved();
        this.show(old, old ? 'Could not reach your folder. Showing the last list; decks already opened on this iPad still work.'
                           : 'Could not reach your folder. Check the Wi-Fi, or check the link under More → This week link.', false);
      }
    }
  },
  async show(list, msg, reachable = true) {
    const turn = this.turn = (this.turn || 0) + 1;   // a newer call wins
    $('#wkTitle').textContent = (list && list.title) || 'This week';
    $('#wkLinkBox').hidden = true;
    $('#wkRefresh').hidden = false;
    $('#wkList').hidden = false;
    const box = document.createDocumentFragment();
    const items = ((list && list.items) || []).filter(it => !this.isTeacher(it));
    // the courier's own warning (a file it cannot open, slides it could not find) is shown with the list
    $('#wkMsg').textContent = msg || (list && list.warn) || (list && !items.length ? 'Nothing is planned for this week yet.' : '');
    const cache = await this.cache();
    const online = reachable && navigator.onLine !== false;
    let group = null;
    for (const it of items) {
      if ((it.group || '') !== group) {
        group = it.group || '';
        if (group) { const h = document.createElement('h4'); h.textContent = group; box.append(h); }
      }
      // a day with no lesson needs only its files; one that is all text slides needs no download at all
      const need = it.id === 'none' ? (it.pre || []).filter(p => p.id && p.id !== 'text') : [it];
      let have = !!cache || !need.length;
      for (const p of need) have = have && !!(await cache.match(this.cacheKey(p)));
      const extra = (it.pre || []).map(p => p.title).filter(Boolean).concat((it.after || []).some(p => p.id && p.id !== 'text') ? ['Activity'] : [], it.hw ? ['Homework'] : []);
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = it.label || it.name.replace(/\.pdf$/i, '').replace(/_/g, ' ');   // the planner sends a label: day and lesson title
      const n = document.createElement('small');
      n.textContent = have ? 'On this iPad' : (it.size ? (it.size / 1048576).toFixed(1) + ' MB' : '');
      if (extra.length) n.textContent = 'with ' + extra.join(' and ') + (n.textContent ? ' · ' + n.textContent : '');
      b.append(n);
      b.disabled = !have && !online;
      b.onclick = () => this.pick(it);
      box.append(b);
    }
    if (turn === this.turn) $('#wkList').replaceChildren(box);
  },
  // the PDF as a Blob: from this iPad if it was opened before, else downloaded and kept
  async get(it) {
    const cache = await this.cache();
    const key = this.cacheKey(it);
    try {
      const hit = cache && await cache.match(key);
      if (hit) return await hit.blob();
    } catch (_) {}
    const j = await this.getJson({ id: it.id });
    const bin = atob(j.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const type = /^image\/(png|jpeg)$/.test(j.type || '') ? j.type : 'application/pdf';
    const blob = new Blob([bytes], { type });
    if (cache) {
      try {
        const prefix = key.split('?')[0];
        for (const req of await cache.keys()) if (req.url.split('?')[0] === prefix) await cache.delete(req);   // older copy of the same file
        await cache.put(key, new Response(blob, { headers: { 'content-type': type } }));
      } catch (e) { console.error(e); }
    }
    return blob;
  },
  async pick(it) {
    this.close();
    busy('Getting ' + (it.label || it.name) + '…');
    let blob = null, notes = null;
    const only = it.id === 'none';   // a warm-up on a day with no lesson
    if (!only) try { blob = await this.get(it); } catch (e) { console.error(e); }
    if (!blob && !only) { busy(null); toast('Could not get that deck. Check the Wi-Fi and try again.', 4000); return; }
    const pre = [];
    for (const p of (it.pre || [])) {
      try {
        if (p.id === 'text') { pre.push({ title: p.title || 'Today', text: p.text || '', ph: p.ph, say: p.say }); continue; }
        const part = { title: p.title || 'Warm-up', ph: p.ph, blob: await this.get(p) };
        if (p.key) { try { part.key = await this.get(p.key); } catch (e) { console.error(e); } }
        pre.push(part);
      } catch (e) { console.error(e); toast('Could not get the ' + (p.title || 'warm-up') + '.', 3000); }
    }
    const after = [];
    for (const p of (it.after || [])) {
      if (!p.id || p.id === 'text') { after.push(p); continue; }
      try { after.push({ title: p.title || 'Activity', name: p.name, ph: p.ph, blob: await this.get(p) }); }
      catch (e) { console.error(e); toast('Could not get ' + (p.name || 'a file') + '.', 3000); }
    }
    const mate = only ? null : this.partner(it);
    if (mate) { try { notes = await this.get(mate); } catch (e) { console.error(e); toast('Opened without teacher notes: could not get them.', 3500); } }
    busy(null);
    const post = it.hw ? { title: 'Homework', sub: [it.day, it.group].filter(Boolean).join(' · '), text: it.hw } : null;
    const open = it.open && it.open.date ? Object.assign({}, it.open, { group: it.group || '', fun: await funLine(it.open.date) }) : null;
    // an activity day with nothing attached still opens, with its Today slide
    if (only && !pre.length && !post && !open) { toast('Could not get the warm-up. Check the Wi-Fi and try again.', 4000); return; }
    return openPdf(blob ? new File([blob], it.name, { type: 'application/pdf' }) : null, notes ? new File([notes], mate.name, { type: 'application/pdf' }) : null, pre, post, open, after);
  },
};
$('#wkClose').onclick = () => Week.close();
$('#wkRefresh').onclick = () => { $('#wkMsg').textContent = 'Checking your folder…'; Week.refresh(); };
$('#wkSave').onclick = () => Week.saveLink();

/* ----------------------------------------------------------------- wiring */
function doAct(name) {
  switch (name) {
    case 'camera': Cam.open(); break;
    case 'openPdf': $('#filePdf').click(); break;
    case 'thisWeek': Week.open(); break;
    case 'teach': Teach.toggle(); break;
    case 'weekLink': Week.askLink(); break;
    case 'import': $('#fileImport').click(); break;
    case 'blank': addBlank(); break;
    case 'size': S.sizeIdx = (S.sizeIdx + 1) % SIZES.length; updateToolUi(); break;
    case 'undo': undo(); break;
    case 'clearInk': clearInk(); break;
    case 'rotate': rotate(); break;
    case 'fit': { const p = activePane(); p.fit(); p.render(); break; }
    case 'split': toggleSplit(); break;
    case 'trayAuto':
      S.trayAuto = !S.trayAuto;
      localStorage.setItem('bc.trayAuto', S.trayAuto ? '1' : '0');
      applyTrayMode();
      updateToolUi();
      toast(S.trayAuto ? 'The page strip now hides itself. Tap the tab in the bottom-left corner to bring it back.' : 'The page strip now stays on screen.', 3200);
      break;
    case 'scribble':
      S.scribble = !S.scribble;
      localStorage.setItem('bc.scribble', S.scribble ? '1' : '0');
      updateToolUi();
      toast(S.scribble ? 'Scribble over ink to erase it. Undo brings it back.' : 'Scribble to erase is off.', 2600);
      break;
    case 'finger':
      S.fingerDraws = !S.fingerDraws;
      localStorage.setItem('bc.fingerDraws', S.fingerDraws ? '1' : '0');
      updateToolUi();
      toast(S.fingerDraws ? 'Finger now draws. Use two fingers to move and zoom.' : 'Finger now moves, zooms and swipes. Draw with Apple Pencil.', 2600);
      break;
    case 'save': Save.open(); break;
    case 'hideUi': setUiHidden(true); break;
    case 'newClass': newClass(); break;
  }
}

function closeMenus() { $$('.menu').forEach(m => (m.hidden = true)); }
function openMenu(id, btn) {
  const m = $('#' + id);
  const wasOpen = !m.hidden;
  closeMenus();
  if (wasOpen) return;
  m.hidden = false;
  const r = btn.getBoundingClientRect();
  m.style.top = (r.bottom + 8) + 'px';
  m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)) + 'px';
}

$('#toolbar').addEventListener('click', e => {
  const sw = e.target.closest('.swatch');
  if (sw) { S.tool = 'pen'; S.color = sw.dataset.color; updateToolUi(); return; }
  const tool = e.target.closest('[data-tool]');
  if (tool) {
    S.tool = S.tool === tool.dataset.tool ? 'pen' : tool.dataset.tool;
    updateToolUi();
    return;
  }
  const menu = e.target.closest('[data-menu]');
  if (menu) { openMenu(menu.dataset.menu, menu); return; }
  const act = e.target.closest('[data-act]');
  if (act && !act.disabled) doAct(act.dataset.act);
});
$$('.menu').forEach(m => m.addEventListener('click', e => {
  const act = e.target.closest('[data-act]');
  if (!act || act.disabled) return;
  closeMenus();
  doAct(act.dataset.act);
}));
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.menu') && !e.target.closest('[data-menu]')) closeMenus();
}, true);

$('#filePdf').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) await openPdf(f);
});

$('#showUi').addEventListener('click', () => setUiHidden(false));

$('#fileImport').addEventListener('change', async e => {
  const files = [...e.target.files];
  e.target.value = '';
  await importFiles(files);
});
$('#fileCapture').addEventListener('change', async e => {
  const files = [...e.target.files];
  e.target.value = '';
  Cam.close(false);
  await importFiles(files);
});

$('#shutter').addEventListener('click', () => Cam.snap());
$('#camClose').addEventListener('click', () => Cam.close(true));
$('#camImport').addEventListener('click', () => { Cam.close(true); $('#fileImport').click(); });
$('#camFallback').addEventListener('click', () => $('#fileCapture').click());

$('#saveShare').addEventListener('click', () => Save.share());
$('#saveCancel').addEventListener('click', () => Save.close());

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' && e.target.closest && e.target.closest('input')) return;   // typing in a box, not turning pages
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.key === 'Escape') {
    if (!$('#saveSheet').hidden) Save.close();
    else if (!$('#camera').hidden) Cam.close(true);
    else setUiHidden(false);
  }
  if (e.key === ' ' && !$('#camera').hidden) { e.preventDefault(); Cam.snap(); return; }
  // arrow keys, and the Page Up / Page Down that presentation clickers send
  if (!$('#camera').hidden || !$('#saveSheet').hidden || !$('#chooser').hidden || !$('#busy').hidden) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
});

// no page-level pinch zoom or double-tap zoom on iOS
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

// keep the screen awake while presenting
let wakeLock = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (_) {}
}
document.addEventListener('visibilitychange', () => {
  keepAwake();
  if (document.visibilityState === 'hidden') {
    Cam.stop();
    if (!$('#camera').hidden) Cam.close(true);
    flushSaves();
  }
});
window.addEventListener('pagehide', flushSaves);

// ask iOS not to clear our storage to free up space
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
document.addEventListener('pointerdown', keepAwake, { once: true });

// offline support (only from a real web address)
if (!IS_BOARD && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

$('#trayTab').addEventListener('click', () => setTrayOpen(true));
// using the strip (tapping, scrolling) keeps it up
for (const ev of ['pointerdown', 'pointermove']) {
  $('#tray').addEventListener(ev, () => { if (S.trayAuto) setTrayOpen(true); }, { capture: true, passive: true });
}

if (IS_BOARD) {
  document.body.classList.add('board');
  Link.on(m => Board.onMessage(m));
  Board.reload().then(() => Link.post({ t: 'hello' }));
} else {
  // a board copy just started: tell it everything again
  Link.on(m => {
    if (m.t !== 'hello') return;
    if (Timer.end || Timer.held) Timer.post();
    postRun();
    panes.forEach(p => (p.sentInk = null));
    lastStateJson = '';
    pagesChanged();
    postState();
  });
  applyTrayMode();
  updateToolUi();
  updateButtons();
  renderTray();
  const ready = restore();
  // what Mission Control (mission.js) uses; it stays off until it is switched on under More
  window.BoardCam = { S, Hooks, setRun, addInk(cap, strokes) { cap.strokes.push(...strokes); saveCapSoon(cap); renderCap(cap); updateButtons(); }, refreshTray() { renderTray(); updateButtons(); }, Week, Teach, Timer, toast, openMenu, closeMenus, doAct, addPage, deleteCapture, showInActive, drawTextSlide,
    ready, isNative: !!NATIVE, SLIDE_EDGE, current: () => activePane().cap || null, deckName: () => { try { return localStorage.getItem('bc.deckName') || ''; } catch (_) { return ''; } } };
}
})();
