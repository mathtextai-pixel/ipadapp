/* Mission Control — the students' screens, from the teacher's iPad: five buttons (POD, Go over it,
 * Eyes up, CYU, Practice), who has finished, who needs help, and the groups.
 *
 * Off until it is switched on under More. It talks to the practice app's teacher service after a
 * sign-in. A topic can open with a pre-skills check, which has a row of its own under the five. A student is an animal here. Nothing about a student is written to this iPad or the
 * board: results are held in memory, and the board gets a problem and a percent, never who.
 *
 * It is drawn on the iPad only: the native app sends the board one page, never this screen. Plain
 * screen mirroring shows the whole iPad, this screen included.
 *
 * A lesson's own slides run the POD, the CYU and the pre-skills check too ("the deck", below): a start
 * slide with buttons on the iPad only, then a page for each problem and each answer. What the class
 * should see is in the slides; what it shouldn't is on this screen. Both press the same buttons.
 *
 * The slides keep working with no internet. A button that can't be sent waits, says so, and keeps
 * trying; pressing another one takes its place.
 */
(() => {
'use strict';
const B = window.BoardCam;
if (!B) return;   // the board copy
const { S, toast } = B;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TRY = /[?&]try\b/.test(location.search);   // ?try: a made-up class in the page itself, to click through (try.js). Nothing is sent or read.
const KEPT = TRY ? 'bc.try.' : 'bc.mc.';
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(KEPT + k)); return v == null ? d : v; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(KEPT + k, JSON.stringify(v)); } catch (_) {} } };

const I = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const MODES = {
  pod: { name: 'POD', sub: 'All start the 4 problems', dark: '#7b3fa0', light: '#c79be0', icon: I('<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 9l1.500 1.500L12 8M8 15l1.500 1.500L12 14M15 9.500h2M15 15.500h2"/>') },
  over: { name: 'Go over it', sub: 'Results on the board', dark: '#a4550b', light: '#f0a860', icon: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>') },
  eyes: { name: 'Eyes up', sub: 'Pauses their screens', dark: '#5b6474', light: '#d5dae3', icon: I('<path d="M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>') },
  cyu: { name: 'CYU', sub: 'All start the 4 problems', dark: '#1e63c4', light: '#86b6ee', icon: I('<circle cx="12" cy="12" r="9"/><path d="M8 12.500l2.800 2.800L16.500 9"/>') },
  practice: { name: 'Practice', sub: 'Each on their own', dark: '#0f7b6c', light: '#5fc9b8', icon: I('<path d="M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19z"/><path d="M14 7l3 3"/>') },
};
const TASKS = ['pod', 'cyu'], LABEL = { pod: 'POD', cyu: 'CYU' }, CHECK = 'pre-skills check';
// A topic's pre-skills check runs on the CYU's rails. What the class is doing, by the name the teacher knows.
const label = (v, start) => (v && v.ready && v.now && v.now.task === 'cyu' ? (start ? CHECK[0].toUpperCase() + CHECK.slice(1) : CHECK) : LABEL[v.now.task]);
const mmss = n => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)));

/* v: the class as the service last told it. want: a button that has not got through yet. */
const st = { on: store.get('on', false), open: false, list: null, cls: store.get('class', ''), lesson: '', v: null, at: 0, tab: 'help', who: null, up: false, want: null, err: '', login: '', undoAt: 0, met: '', back: null, tapped: 0 };

/* ------------------------------------------------------- the practice app's teacher service */
const App = {
  URL: 'https://gorvcvovtxykqzrscayg.supabase.co',
  KEY: 'sb_publishable_CFzz592giYGX2XLp2rryeg_ohUSmG4o',   // public by design, as on the student site
  tok: null,
  get known() { return TRY || !!store.get('teacher', null); },
  async post(path, headers, body) {   // a request that hangs is given up on, so it can be tried again
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
    try {
      const r = await fetch(this.URL + path, { method: 'POST', headers: Object.assign({ apikey: this.KEY, 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body), signal: stop.signal });
      return { status: r.status, ok: r.ok, j: await r.json().catch(() => ({})) };
    } catch (_) { throw new Error('down'); } finally { clearTimeout(t); }
  },
  async auth(grant, body) {
    const { ok, status, j } = await this.post('/auth/v1/token?grant_type=' + grant, {}, body);
    if (!ok || !j.access_token) throw new Error(status === 400 || status === 401 ? 'login' : 'down');
    this.tok = { a: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    store.set('teacher', j.refresh_token);
  },
  renewing: null,
  async ask(body) {
    if (TRY) return window.BoardTry.ask(body);
    if (!this.tok || this.tok.until < Date.now()) {
      const refresh = store.get('teacher', null);
      if (!refresh) throw new Error('login');
      // one renewal at a time: a second one would find the first one's ticket already used
      this.renewing = this.renewing || this.auth('refresh_token', { refresh_token: refresh }).finally(() => { this.renewing = null; });
      try { await this.renewing; } catch (e) { if (e.message === 'login') this.out(); throw e; }
    }
    const { ok, status, j } = await this.post('/functions/v1/teacher', { Authorization: 'Bearer ' + this.tok.a }, body);
    if (status === 401 || status === 403) { this.out(); throw new Error(status === 403 ? 'not_teacher' : 'login'); }
    if (!ok) throw new Error(status < 500 && j.error ? j.error : 'down');
    return j;
  },
  out() { this.tok = null; store.set('teacher', null); },
};

/* -------------------------------------------------------------------- math
 * The service writes math in LaTeX between \( \). A few commands are all it uses, so they are
 * read here once, then drawn as HTML on this screen and on a canvas for the board. */
const SYM = { cdot: '·', times: '×', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', lt: '<', gt: '>', ne: '≠', neq: '≠', approx: '≈', quad: '  ', '%': '%', $: '$', ' ': ' ', ',': ' ', ';': ' ', ':': ' ', '{': '{', '}': '}' };
function readTex(tex) {
  const s = String(tex).replace(/\\left|\\right|\\displaystyle|\\!/g, '');
  let i = 0;
  const group = () => { if (s[i] !== '{') return s[i] === '\\' ? [one()] : [{ t: s[i++] || '' }]; i++; const out = run('}'); i++; return out; };
  const one = () => {
    if (s[i] !== '\\') return { t: s[i++] };
    const cmd = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)) || ['\\', ''];
    i += cmd[0].length;
    const c = cmd[1];
    if (/^[dt]?frac$/.test(c)) return { frac: [group(), group()] };
    if (c === 'overline') return { over: group() };
    if (/^(text|mathrm|operatorname)$/.test(c)) { const g = group(); return { words: g.map(x => x.t || '').join('') }; }
    if (/[a-z]/i.test(c)) while (s[i] === ' ') i++;
    return { t: SYM[c] == null ? '' : SYM[c] };
  };
  const run = end => {
    const out = [];
    while (i < s.length && s[i] !== end) {
      if (s[i] === '^') { i++; out.push({ sup: group() }); } else if (s[i] === '{') out.push(...group()); else if (s[i] === '}') i++; else out.push(one());
    }
    return out;
  };
  // An operator between two things gets room around it; a minus in front of something does not.
  const space = list => {
    const out = []; let before = false;   // is there something to the left?
    for (const n of list) {
      for (const k of ['frac']) if (n[k]) n[k] = n[k].map(space);
      if (n.sup) n.sup = space(n.sup); if (n.over) n.over = space(n.over);
      if (n.t === ' ') { if (out.length && !/ $/.test(out[out.length - 1].t || '')) out.push({ t: ' ' }); continue; }
      if (n.t === '-') { out.push({ t: before ? ' − ' : '−' }); before = false; } else if (n.t && /^[+=<>≤≥≠·×÷≈]$/.test(n.t)) { out.push({ t: ' ' + n.t + ' ' }); before = false; } else { out.push(n); before = !(n.t && /^[(,]$/.test(n.t)); }
    }
    const flat = [];
    for (const n of out) { const p = flat[flat.length - 1]; if (n.t != null && p && p.t != null) p.t = (p.t + n.t).replace(/ {2,}/g, ' '); else flat.push(Object.assign({}, n)); }
    return flat;
  };
  return space(run());
}
const letters = t => t.split(/([a-z])/i);   // odd entries are variables, set in italics
const nodeHtml = n => n.frac ? `<span class="frac"><span>${n.frac[0].map(nodeHtml).join('')}</span><span>${n.frac[1].map(nodeHtml).join('')}</span></span>`
  : n.sup ? `<sup>${n.sup.map(nodeHtml).join('')}</sup>` : n.over ? `<span class="ovl">${n.over.map(nodeHtml).join('')}</span>` : n.words != null ? esc(n.words) : letters(n.t).map((p, k) => (k % 2 ? `<i class="m">${p}</i>` : esc(p))).join('');
const parts = text => String(text == null ? '' : text).split(/(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/).filter(Boolean).map(p => (/^\\[([]/.test(p) ? { tex: readTex(p.slice(2, -2)), block: p[1] === '[' } : { text: p }));
const html = text => parts(text).map(p => (p.tex ? `<span class="mth">${p.tex.map(nodeHtml).join('')}</span>${p.block ? ' ' : ''}` : esc(p.text))).join('');

/* ------------------------------------------------------------- the board page */
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', SERIF = '"Times New Roman", Georgia, serif';
function pen(x, weight) {
  const font = (size, italic) => { x.font = italic ? `italic ${weight} ${size}px ${SERIF}` : `${weight} ${size}px ${FONT}`; };
  // { w, up, down } of a node, and drawing it with its baseline at y
  const row = (list, size) => list.reduce((a, n) => { const m = box(n, size); return { w: a.w + m.w, up: Math.max(a.up, m.up), down: Math.max(a.down, m.down) }; }, { w: 0, up: size * 0.76, down: size * 0.24 });
  function box(n, size) {
    if (n.frac) { const s = size * 0.8, a = row(n.frac[0], s), b = row(n.frac[1], s); return { w: Math.max(a.w, b.w) + size * 0.36, up: size * 0.34 + a.up + a.down, down: b.up + b.down - size * 0.16, a, b, s }; }
    if (n.sup) { const a = row(n.sup, size * 0.62); return { w: a.w + size * 0.04, up: size * 0.42 + a.up, down: 0 }; }
    if (n.over) { const a = row(n.over, size); return { w: a.w, up: a.up + size * 0.12, down: a.down }; }
    let w = 0;
    (n.words != null ? [n.words] : letters(n.t)).forEach((p, k) => { if (!p) return; font(size, k % 2); w += x.measureText(p).width; });
    return { w, up: size * 0.76, down: size * 0.24 };
  }
  function put(n, left, y, size) {
    const m = box(n, size);
    if (n.frac) {
      const mid = y - size * 0.29;
      line(n.frac[0], left + (m.w - m.a.w) / 2, mid - size * 0.07 - m.a.down, m.s);
      line(n.frac[1], left + (m.w - m.b.w) / 2, mid + size * 0.07 + m.b.up, m.s);
      x.fillRect(left + size * 0.09, mid - size * 0.028, m.w - size * 0.18, size * 0.056);
    } else if (n.sup) line(n.sup, left + size * 0.04, y - size * 0.42, size * 0.62);
    else if (n.over) { line(n.over, left, y, size); x.fillRect(left, y - size * 0.86, m.w, size * 0.05); } else {
      let at = left;
      (n.words != null ? [n.words] : letters(n.t)).forEach((p, k) => { if (!p) return; font(size, k % 2); x.fillText(p, at, y); at += x.measureText(p).width; });
    }
    return m.w;
  }
  const line = (list, left, y, size) => list.reduce((at, n) => at + put(n, at, y, size), left);
  // Text with math in it, wrapped to a width. Math never breaks across lines unless it is wider than the box.
  function layout(text, size, width) {
    const lines = []; let now = [], w = 0;
    const end = center => { if (now.length) lines.push({ items: now, w, center, up: Math.max(...now.map(i => i.up)), down: Math.max(...now.map(i => i.down)) }); now = []; w = 0; };
    const add = it => { if (now.length && w + it.w > width) end(); if (!now.length && it.gap) return; now.push(it); w += it.w; };
    for (const p of parts(text)) {
      if (p.tex) {
        const s = p.block ? size * 1.35 : size, m = row(p.tex, s);
        if (p.block) end();
        add({ tex: p.tex, size: s, w: m.w, up: m.up, down: m.down });
        if (p.block) end(true);
      } else for (const word of p.text.split(/(\s+)/)) {
        if (!word) continue;
        if (/\n/.test(word)) { end(); continue; }
        font(size, false);
        const gap = /^\s+$/.test(word);
        add({ word: gap ? ' ' : word, gap, w: x.measureText(gap ? ' ' : word).width, up: size * 0.76, down: size * 0.24 });
      }
    }
    end();
    const lead = size * 0.34;
    return { lines, size, lead, h: lines.reduce((h, l) => h + l.up + l.down + lead, -lead), w: Math.max(0, ...lines.map(l => l.w)) };
  }
  function fit(text, width, height, big, small) {
    let size = big, l = layout(text, size, width);
    while (size > small && (l.h > height || l.w > width)) { size -= 4; l = layout(text, size, width); }
    return l;
  }
  function draw(l, left, top, width) {
    let y = top;
    for (const n of l.lines) {
      y += n.up;
      let at = n.center ? left + (width - n.w) / 2 : left;
      for (const i of n.items) { if (i.word) { font(l.size, false); x.fillText(i.word, at, y); } else line(i.tex, at, y, i.size); at += i.w; }
      y += n.down + l.lead;
    }
    return y - l.lead;
  }
  return { fit, draw };
}
// The problem, how the class did, the wrong answer most of them share, and the right one when it is time. Never who.
// pic: the table or graph that goes with the problem, already loaded as an image.
function drawOver(c, o, pic) {
  const W = 2400, H = 1350, M = 90;
  c.width = W; c.height = H;
  const x = c.getContext('2d'), say = pen(x, 400), bold = pen(x, 700);
  const text = (t, px, y, size, weight, colour, align) => { x.font = `${weight} ${size}px ${FONT}`; x.fillStyle = colour; x.textAlign = align || 'left'; x.fillText(t, px, y); x.textAlign = 'left'; };
  const panel = (px, y, w, h, fill, dash) => { x.beginPath(); x.roundRect(px, y, w, h, 34); if (fill) { x.fillStyle = fill; x.fill(); } if (dash) { x.strokeStyle = '#9aa3b2'; x.lineWidth = 6; x.setLineDash([22, 16]); x.stroke(); x.setLineDash([]); } };
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const hue = o.task === 'cyu' ? (o.ready ? '#0f7b6c' : '#1e63c4') : '#7b3fa0';
  x.fillStyle = hue; x.fillRect(0, 0, W, 130);
  text(`GO OVER THE ${o.label.toUpperCase()}`, M, 84, 54, 700, '#fff');
  text(`Problem ${o.item} of ${o.total}`, M + (o.label.length > 4 ? 1160 : 760), 84, 54, 400, '#fff');
  panel(W - M - 380, 28, 380, 76, '#fff'); text('Eyes up here', W - M - 190, 82, 44, 700, '#16181d', 'center');

  const low = 890, room = W - 2 * M;   // the bottom part keeps its place, so ink on the problem stays right
  x.fillStyle = '#16181d';
  const many = o.choices.length > 0, f = o.prompt.length > 110 ? say : bold;
  let wide = room;   // for the words and the choices
  // A graph is as tall as the page allows, on the right, so it can be read from the back of the room.
  const tall = pic && pic.width / pic.height < 2.2;
  if (tall) { const h = low - 40 - 160, w = pic.width * h / pic.height; x.drawImage(pic, W - M - w, 160, w, h); wide = room - w - 60; }
  x.fillStyle = '#16181d';
  const q = f.fit(o.prompt, wide, tall && many ? 330 : pic && !tall ? 250 : many ? 380 : 640, 96, 50);
  let y = f.draw(q, M, 200, wide);
  if (pic && !tall) {   // a number line or a table goes under the problem
    const top = y + 36, bh = low - 40 - top, k = Math.min(room / pic.width, bh / pic.height, 3.4), w = pic.width * k, h = pic.height * k;
    if (k > 0) x.drawImage(pic, M + (room - w) / 2, top + (bh - h) / 2, w, h);
    y = top + (bh + h) / 2;
  }
  if (many) {
    const two = o.choices.length > 2 && !tall ? 2 : 1, cw = tall ? wide : (room - 60) / 2, rows = Math.ceil(o.choices.length / two), h = Math.min(150, (low - 40 - y - 40) / rows);
    o.choices.forEach((t, k) => {
      const px = M + (k % two) * (cw + 60), py = y + 40 + Math.floor(k / two) * h, l = say.fit(t, cw - 120, h - 14, 70, 34);
      text('ABCDEF'[k], px, py + Math.max(l.lines[0].up, 50), 54, 700, hue);
      x.fillStyle = '#16181d'; say.draw(l, px + 90, py, cw - 120);
    });
  }
  const ph = H - low - 60, pw = 620;
  panel(M, low, pw, ph, hue);
  if (o.pct == null) { text('No', M + 48, low + 190, 150, 700, '#fff'); text('answers', M + 48, low + 320, 120, 700, '#fff'); } else {
    text(o.pct + '%', M + 48, low + 220, 210, 700, '#fff');
    text('got it on the', M + 52, low + 300, 52, 400, '#fff'); text('first try', M + 52, low + 362, 52, 400, '#fff');
  }
  const bw = (room - pw - 100) / 2, x1 = M + pw + 50, x2 = x1 + bw + 50;
  const card = (px, title, body, fill, dash) => {
    panel(px, low, bw, ph, fill, dash);
    x.fillStyle = dash ? '#525a67' : '#16181d';
    if (!body) { const l = say.fit(title, bw - 90, ph - 80, 58, 40); say.draw(l, px + 45, low + Math.max(40, (ph - l.h) / 2), bw - 90); return; }
    text(title, px + 45, low + 78, 44, 400, '#525a67');
    x.fillStyle = '#16181d';
    const l = say.fit(body, bw - 90, ph - 150, 100, 38);
    say.draw(l, px + 45, low + 110 + Math.max(0, (ph - 150 - l.h) / 2), bw - 90);
  };
  if (o.common) card(x1, 'The most common wrong answer', o.common, '#fdf0d5'); else card(x1, o.pct == null ? 'Nobody answered this one.' : o.pct === 100 ? 'Nobody missed this one.' : 'No wrong answer came up twice.', '', '#fdf0d5');
  if (o.shown) card(x2, 'Answer', o.answer, '#e3f4e6'); else card(x2, o.pct === 100 ? 'How do you know it is right?' : 'What went wrong? Fix it with your neighbor.', '', '', true);
}

/* ------------------------------------------------- what the board shows */
const own = () => S.captures.find(c => c.meta && c.meta.mc) || null;   // the page this screen put up
const lastSlide = () => { const c = B.current(); if (c && !(c.meta && c.meta.mc)) return c; const i = S.captures.indexOf(own()); return S.captures[i - 1] || S.captures[i + 1] || null; };
function takeDown() { st.up = false; const o = own(); if (!o) return; const back = lastSlide(); if (back && B.current() === o) B.showInActive(back); B.deleteCapture(o, true); }
const shared = p => (p.common && p.common.n > 1 ? p.common.text : '');   // one student's own answer never goes on the board
// The table or graph of a problem as an image, or null. A problem that is answered on a number line gets its
// empty line, and the finished graph once the answer shows.
async function picture(o) {
  const F = window.Figures;
  if (!F) return null;
  const svg = o.figure ? F.figureSvg(o.figure) : o.line ? F.lineSvg(o.line, o.shown && o.graph ? F.lineState(o.line, o.graph) : null, 'right') : '';
  if (!svg) return null;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  try { await img.decode(); } catch (_) { return null; }   // the problem still goes up, without its picture
  const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  img.width = +w; img.height = +h;
  return img;
}
// A graphed answer comes as words, "closed circle at \\(8\\), shaded to the right": back into what the number line is drawn from.
const graphOf = b => { const m = b.line && /^(open|closed) circle at \\\((.+?)\\\), shaded to the (left|right)/.exec(b.answer); return b.graph || (m ? [m[1], m[3], m[2].replace(/\\frac\{(\d+)\}\{(\d+)\}/, '$1/$2')].join('|') : null); };
const jobOf = (v, p, shown) => ({ task: v.now.task, ready: !!v.ready, label: label(v), item: p.item, total: v.total, prompt: p.board.prompt, choices: p.board.choices, figure: p.board.figure, line: p.board.line, graph: graphOf(p.board), answer: p.board.answer, pct: p.pct, common: shared(p), shown });
let putting = Promise.resolve();
// Swaps the page without the slide flashing up in between. Ink on the same problem stays.
function putUp(item, shown) {
  const v = st.v, p = v && v.problems[item - 1];
  if (!p) return;
  if (runOf(keyOf(v.now))) { showGo(keyOf(v.now), item, shown); return; }
  st.up = true;
  const job = jobOf(v, p, shown);
  putting = putting.then(async () => {
    if (!st.up) return;
    const was = own(), problem = v.id + ':' + job.task + ':' + v.now.lesson + ':' + item, key = problem + ':' + (shown ? 1 : 0) + ':' + job.pct;
    if (was && was.meta.mc === key) { if (B.current() !== was) B.showInActive(was); return; }
    const pic = await picture(job);
    if (!st.up || st.cls !== v.id) return;
    const c = document.createElement('canvas');
    drawOver(c, job, pic);
    const cap = await B.addPage(c, c.width, c.height, { kind: 'slide', maxEdge: B.SLIDE_EDGE, after: was || undefined, strokes: was && was.meta.problem === problem ? was.strokes.slice() : [],
      meta: { mc: key, problem, title: label(v, true) + ', problem ' + item } });
    c.width = c.height = 0;
    B.showInActive(cap);
    for (const o of S.captures.filter(k => k.meta && k.meta.mc && k !== cap)) B.deleteCapture(o, true);
  }).catch(e => { console.error(e); toast('Could not put that on the board. Try again.'); }).then(draw);
}

/* ------------------------------------------------------------------- names
 * A teacher's own list of which animal is which student, copied from their school Google Sheet and
 * pasted here once. It is kept in BoardCam's own storage on this iPad until it is erased or
 * replaced, and it is never sent, logged or drawn on a board page. Names show only after a tap,
 * and hide again by themselves.
 *
 * Every page on github.io under the same account shares one storage in a browser tab, so the list
 * is saved only where BoardCam has a storage of its own: the iPad app, or the Home Screen icon.
 * In a tab it is held in memory. Pages opened inside BoardCam are kept out by web(), below.
 * localStorage, not IndexedDB: it is the one WebKit leaves out of iPad backups. */
const Names = (() => {
  let map = null, on = false, timer = 0, at = 0;
  const keeps = B.isNative || navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  let saved = false;
  if (keeps) { const k = store.get('names', null); if (k && Array.isArray(k.list) && k.list.length) { map = new Map(k.list); at = k.at; saved = true; } }
  // Only the animal is kept, which is what the results show. An animal with its PIN in the same box loses the PIN here.
  const key = c => String(c).trim().toUpperCase().replace(/^([A-Z]{2,12})[\s-]*\d{3,4}$/, '$1').replace(/^0+(?=.)/, '');
  // One line of the sheet: the animal, then the name. A column of numbers, such as the PINs, is passed over and never kept.
  const pair = line => {
    const cells = (line.includes('\t') ? line.split('\t') : line.replace(/^([^,]*),\s*\d+\s*,/, '$1,').split(/,(.*)/)).map(x => (x || '').trim()).filter(Boolean);
    const words = cells.filter(x => !/^[\d\s-]+$/.test(x));
    return words.length > 1 ? words : words.length && /^\d{1,3}$/.test(cells[0]) ? cells : [];   // a class by number: 04, then the name
  };
  return {
    get have() { return map ? map.size : 0; }, get on() { return on; }, get saved() { return saved; }, get at() { return at; }, keeps,
    // the animal and name columns, as Google Sheets copies them. Answers what is wrong, or ''.
    read(text) {
      const m = new Map();
      let twice = 0;
      for (const line of String(text).split(/\r?\n/)) {
        const [c, n] = pair(line);   // more columns are ignored
        if (!c || !n || !/^[A-Z0-9-]{1,12}$/.test(key(c)) || /^(animal|code|id|pin)$/i.test(c)) continue;
        if (m.has(key(c)) && m.get(key(c)) !== n.slice(0, 40)) twice++;
        m.set(key(c), n.slice(0, 40));
      }
      if (!m.size) return 'No names found. Copy the animal and name columns together, then paste.';
      if (twice) return 'The same animal is on two different names. Fix that in your sheet, then copy it again.';
      map = m; at = Date.now(); saved = false;
      if (keeps) {
        store.set('names', { at, list: [...m] });
        saved = (store.get('names', null) || {}).at === at;   // storage can be full or refused
        if (!saved) localStorage.removeItem(KEPT + 'names');   // never leave an older list behind
        else try { navigator.storage.persist().catch(() => {}); } catch (_) {}
      }
      return '';
    },
    of(c) { return on && map ? map.get(key(c)) || '' : ''; },
    show() { on = true; clearTimeout(timer); timer = setTimeout(() => { Names.hide(); draw(); }, 60000); },
    hide() { on = false; clearTimeout(timer); },
    erase() { map = null; at = 0; saved = false; Names.hide(); localStorage.removeItem(KEPT + 'names'); return localStorage.getItem(KEPT + 'names') === null; },
  };
})();

/* ----------------------------------------------------- the class, and the five buttons */
const cls = () => (st.list || []).find(c => c.id === st.cls) || null;
// The lesson of the slides that are open, such as G7_L5-1_Deck.pdf. Otherwise the last one this class was on.
const fromDeck = () => { const m = /^G([67])_L(\d+-\d+)/.exec(B.deckName() || ''); return m && S.captures.length ? { course: m[1] === '7' ? 'accel' : 'math6', lesson: m[2] } : null; };
function chooseLesson() {
  const c = cls(), d = fromDeck();
  if (!c) return '';
  const has = l => c.lessons.some(x => x.id === l);
  const running = st.v && st.v.id === c.id && st.v.now && st.v.now.mode !== 'home' && st.v.now.lesson;
  const pre = running && (st.v.readies || []).find(r => r.id === running);   // a pre-skills check is running: the lesson it goes in front of
  return st.lesson && has(st.lesson) ? st.lesson : running && has(running) ? running : d && d.course === c.course && has(d.lesson) ? d.lesson : pre && has(pre.before) ? pre.before : c.lesson && has(c.lesson) ? c.lesson : (c.lessons.find(l => l.cyu) || c.lessons[0]).id;
}
const mode = () => (st.want ? st.want.mode : st.v && st.v.now ? st.v.now.mode : 'home');
const running = () => mode() !== 'home';
let timer = 0, asking = 0;
function beat(ms) {
  clearTimeout(timer);
  const near = onStart();   // a start slide is up: its counts are on the board
  if (!st.on || !App.known || !st.v && !st.open && !near) return;
  const live = st.v && st.v.now && st.v.now.mode !== 'home';
  timer = setTimeout(refresh, ms || (st.err ? 5000 : live ? (st.open || near || TASKS.includes(st.v.now.mode) ? 4000 : 15000) : near ? 5000 : st.open ? 15000 : 120000));
}
/* Two classes on one iPad: Math 6 and accelerated. Moving to the other one leaves the first where it was. A
 * button already on its way still goes to the class it was pressed for (send, below). */
function switchTo(id) {
  if (!id || id === st.cls) return;
  takeDown();   // the other class's results come off the board
  st.cls = id; store.set('class', id);
  st.lesson = ''; st.v = null; st.who = null; st.want = null; st.undoAt = 0; st.err = ''; st.tab = 'help'; st.met = B.deckName();
  kept = {}; build = null; broke = '';
  asking++;
  draw(); refresh();
}
// The classes that are on and take the course of the open slides, when this class doesn't.
const course = { accel: 'Accelerated', math6: 'Math 6' };
function others() {
  const c = cls(), d = fromDeck();
  return !st.list || !d || (c && c.on && c.course === d.course) ? [] : st.list.filter(x => x.on && x.course === d.course);
}
// Slides for the other class were opened: go there, also when End class was forgotten. With two sections to
// choose from, or with a POD or CYU still open, it asks (elsewhere, below). It happens once for each set of slides.
function meet() {
  const list = others(), n = st.v && st.v.now;
  if (list.length !== 1 || st.met === B.deckName() || st.want) return false;
  if (n && n.task && n.open && n.mode !== 'home') { if (!st.open) toast(`${cls().label} still has the ${label(st.v)} open. Open Mission Control to change class.`, 5000); return false; }
  const c = cls();
  switchTo(list[0].id);
  if (c && c.on) toast(`Mission Control is on ${list[0].label}, to match your slides.`, 3500);
  return true;
}
function take(v) { if (v.id !== st.cls) return; st.v = v; remember(v); st.at = Date.now(); st.err = ''; if (v.now && v.now.undo) st.undoAt = Date.now() + v.now.undo.seconds * 1000; else st.undoAt = 0; }
function trouble(e) {
  if (e.message === 'login' || e.message === 'not_teacher') { st.login = e.message; st.v = null; st.list = null; if (st.want) st.want = null; } else st.err = e.message;
}
async function load() {
  if (!App.known) { st.login = st.login || 'first'; draw(); return; }
  st.login = '';
  try {
    if (!st.list) {
      st.list = (await App.ask({ action: 'class_list' })).classes;
      const d = fromDeck();
      if (!cls()) { const c = st.list.find(x => x.on && d && x.course === d.course) || st.list.find(x => x.on) || st.list[0]; st.cls = c ? c.id : ''; store.set('class', st.cls); }
    }
    draw();
    if (!meet()) await refresh();
  } catch (e) { trouble(e); draw(); beat(); }
}
async function refresh() {
  if (document.hidden || !App.known) return;
  if (!st.list) return load();
  const c = cls();
  if (!c || !c.on) { st.v = null; draw(); return; }
  const n = ++asking, lesson = chooseLesson();
  try {
    // before class, this also gets today's POD ready for the lesson
    const v = await App.ask(Object.assign({ action: 'class_live', class_id: c.id }, st.v && st.v.id === c.id && running() ? {} : { lesson }));
    if (n === asking && !queue.some(q => q.cls === c.id)) take(v);
  } catch (e) { trouble(e); }
  draw(); beat();
}

/* One press at a time, in order. The same press can be sent twice and counts once, so a reply that
 * gets lost does no harm. */
let sending = false;
const queue = [];
function send(job) {
  job.cls = st.cls;
  if (job.mode) { for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].started && queue[i].cls === job.cls) queue.splice(i, 1); st.want = { mode: job.mode, ready: job.ready, key: job.key, since: Date.now(), tries: 0 }; }
  queue.push(job);
  draw();
  if (!sending) pump();
}
async function pump() {
  sending = true;
  while (queue.length) {
    const job = queue[0];
    job.started = true;
    try {
      const v = await App.ask(Object.assign({ class_id: job.cls }, job.body));
      queue.shift();
      asking++;   // anything asked for before this press is out of date
      const next = queue.filter(q => q.cls === job.cls && q.body.action === 'class_board').pop();
      if (next && v.now) { v.now.item = next.body.item; v.now.shown = next.body.shown; }   // tapped again since
      take(v);
      const here = job.cls === st.cls;
      if (here && !queue.some(q => q.mode && q.cls === job.cls)) st.want = null;
      if (here && job.then) job.then(v);
    } catch (e) {
      if (e.message === 'down') {
        st.err = 'down'; if (st.want && job.cls === st.cls) st.want.tries++;
        draw();
        await new Promise(r => setTimeout(r, 2500));
        if (queue.length > 1 && queue.slice(1).some(q => q.mode && q.cls === job.cls)) queue.shift();   // another button was pressed since
      } else {
        trouble(e);
        for (let i = queue.length - 1; i >= 0; i--) if (st.login || queue[i].cls === job.cls) queue.splice(i, 1);
        if (job.cls === st.cls) {
          st.want = null;
          if (e.message === 'no_check') toast('This lesson has no CYU in the student app.', 3500);
          else if (!st.login) toast('That did not work. Try again.', 3000);
        }
        st.err = '';
      }
    }
    draw();
  }
  sending = false;
  draw(); beat();
}
const worst = () => { const ps = st.v ? st.v.problems.filter(p => p.n) : []; return ps.length ? ps.reduce((a, b) => (b.pct < a.pct ? b : a)).item : 1; };
// `ready` is a pre-skills check, such as 5-0. It is sent as a CYU with that id.
// `o.slide`: pressed on a start slide, which says its own lesson and keeps its place on the board.
function go(m, ready, o = {}) {
  const now = mode(), n = st.v && st.v.now, lesson = ready || o.lesson || chooseLesson(), other = m === 'cyu' && now === 'cyu' && !st.want && n && n.lesson !== lesson;
  if (other && o.slide) { toast(`The ${label(st.v)} is still open. End it first.`, 3500); return; }
  if (other) { toast(`Tap Eyes up or Practice first, then start the ${ready ? CHECK : 'CYU'}.`, 3500); return; }
  if (!cls() || m === now || (m === 'over' && !(n && n.task))) return;
  st.who = null;
  const body = { action: 'class_press', mode: m, lesson, press: uuid() }, deck = n && n.task && !!runOf(keyOf(n));
  if (m === 'over') { body.item = o.slide ? 1 : worst(); if (deck) st.up = false; else putUp(body.item, false); } else takeDown();
  send({ mode: m, ready, key: m === 'pod' ? 'pod' : m === 'cyu' ? 'cyu:' + lesson : n && n.task ? keyOf(n) : '', body, then: v => {
    if (v.now.mode !== 'over') takeDown();
    else if (!runOf(keyOf(v.now))) { if (st.up) putUp(v.now.item, v.now.shown); } else if (!o.slide) putUp(v.now.item, v.now.shown);
  } });
}
const DO = {
  hide, shut, go(m) { go(m); }, ready(id) { go('cyu', id); }, cls: switchTo,
  end() { go('home'); },
  undo() { st.undoAt = 0; send({ body: { action: 'class_undo', press: uuid() }, then: v => { if (v.now.mode === 'over') putUp(v.now.item, v.now.shown); else takeDown(); } }); },
  tab(t) { st.tab = t; draw(); }, who(sid) { st.who = sid; draw(); }, unwho() { st.who = null; draw(); },
  item(k) { board(+k, false); }, answer() { const g = goPage(), n = g ? g.meta : st.v.now; board(n.item, !n.shown); },
  down() { if (goPage()) B.showInActive(S.captures.includes(st.back) ? st.back : runOf(goPage().meta.go) || S.captures[0]); takeDown(); draw(); }, back() { const n = st.v.now; putUp(n.item, n.shown); },
  names() { if (!Names.have) namesSheet(); else { Names.on ? Names.hide() : Names.show(); draw(); } }, addNames() { namesSheet(); },
  erase() { toast(Names.erase() ? 'Names erased from this iPad.' : 'Could not erase the names. Try again.', 2600); namesSheet(); draw(); },
  useNames() { const box = $('#mcPaste'), text = box.value; box.value = ''; takeNames(text); },
  points() { points(); }, week(d) { points(d); },
  out() { App.out(); st.v = st.list = null; st.login = 'first'; shut(); draw(); },
  again() { st.err = ''; st.list ? refresh() : load(); },
  async turnOn() { try { await App.ask({ action: 'class_set', class_id: st.cls, on: true }); st.list = null; await load(); } catch (e) { trouble(e); draw(); } },
};
function board(item, shown) {
  const n = st.v.now;
  n.item = item; n.shown = shown;   // on this screen at once; the students' screens follow
  putUp(item, shown);
  for (let i = queue.length - 1; i > 0; i--) if (queue[i].body.action === 'class_board') queue.splice(i, 1);
  send({ body: { action: 'class_board', item, shown } });
}

/* ------------------------------------------------------------------ the deck
 * The lesson's own slides run the POD, the CYU and the pre-skills check. Each has a start slide (run.js
 * draws it): how many are signed in, then how many have finished each problem. Counts only.
 * Its buttons sit in a bar over the slides on this iPad; the board never gets them.
 * When it ends, a page for each problem and one for each answer go in right behind it, and turning to
 * one tells the students' screens which problem is up. Going back to the start slide changes nothing.
 * Nothing here touches the slides that were opened: these pages go in between them.
 */
const DECK = !!(B.Hooks && B.setRun && window.RunSlide && $('#runBar'));   // an older copy of one of the files can be around for a few minutes after an update
const keyOf = n => (n.task === 'pod' ? 'pod' : 'cyu:' + n.lesson);
const meta = c => (c && c.meta) || {};
const runOf = key => { if (!DECK) return null; const c = B.current(), is = k => meta(k).run && k.meta.run.key === key && ours(k.meta.run); return is(c) ? c : S.captures.filter(is).pop() || null; };
const onStart = () => !!meta(B.current()).run;
const goPage = () => (meta(B.current()).go ? B.current() : null);
// The problem pages of this class. Another course's POD in the same slides is not this one's.
const ours = x => !x.course || !cls() || cls().course === x.course;
const goPages = key => S.captures.filter(c => meta(c).go === key && ours(c.meta));
const current = key => !!(st.v && st.v.now && st.v.now.task && st.v.now.mode !== 'home' && keyOf(st.v.now) === key);
const NAME = { pod: 'POD', cyu: 'CYU', ready: 'pre-skills check' }, big = t => t[0].toUpperCase() + t.slice(1);

// What this class can run, kept so the slides have their places even when the iPad is offline or signed out.
function remember(v) {
  const c = cls();
  if (!c || !c.on) return;
  const plans = store.get('plans', null) || {};   // one for each course: two classes share this iPad
  plans[c.course] = { cyu: c.lessons.filter(l => l.cyu).map(l => l.id), readies: (v.readies || []).map(r => ({ id: r.id, topic: r.topic, before: r.before, total: r.total })) };
  store.set('plans', plans);
}
// The start slides the open deck should have. Day 1 of a topic's first lesson opens with the pre-skills
// check where the POD would be. Day 2 has no CYU.
function wanted() {
  const d = fromDeck(), old = store.get('plan', null), p = d && ((store.get('plans', null) || {})[d.course] || (old && old.course === d.course ? old : null)), c = cls();
  if (!st.on || !d || !p || (st.list && c && c.course === d.course && !c.on)) return [];
  const day2 = /_Day2/i.test(B.deckName()), r = !day2 && p.readies.find(x => x.before === d.lesson), at = { course: d.course, lesson: d.lesson }, sub = 'Lesson ' + d.lesson;
  return [r ? { key: 'cyu:' + r.id, kind: 'ready', ...at, ready: r.id, total: r.total, sub: 'Topic ' + r.topic } : { key: 'pod', kind: 'pod', ...at, total: 4, sub },
    ...(!day2 && p.cyu.includes(d.lesson) ? [{ key: 'cyu:' + d.lesson, kind: 'cyu', ...at, total: 4, sub }] : [])];
}
function deckPages() {
  let id = ''; try { id = localStorage.getItem('bc.deckId') || ''; } catch (_) {}
  const mine = S.captures.filter(c => c.deck && c.deck === id && !meta(c).run && !meta(c).go);
  return mine.length ? mine : S.captures.filter(c => c.kind === 'slide' && c.page);
}
// The POD goes behind the warm-up; the CYU goes in front of the paper one.
function placeFor(run, pages) {
  if (run.kind !== 'cyu') return pages.filter(c => meta(c).ph === 'warm' && meta(c).title !== 'POD').pop() || pages.find(c => meta(c).ph === 'open') || pages[0];
  const next = pages.find(c => meta(c).ph === 'check') || pages.find(c => ['book', 'extra', 'done', 'hw'].includes(meta(c).ph));
  const i = next ? S.captures.indexOf(next) : -1;
  return i > 0 ? S.captures[i - 1] : pages[pages.length - 1];
}
let laying = false, noLay = '';
async function layOut() {   // once for each deck that is opened: a start slide that was deleted stays deleted
  if (laying || S.opening) return;
  const pages = deckPages(), list = pages.length ? wanted() : [];
  if (!list.length) return;
  const tag = pages[0].id, was = store.get('laid', null), done = was && was.tag === tag ? was.keys : [], todo = list.filter(r => !done.includes(r.key));
  if (!todo.length || noLay === tag) return;
  laying = true;
  try {
    for (const run of todo) {
      const now = deckPages();
      if (!now.length || now[0].id !== tag) break;   // another deck was opened meanwhile
      const c = document.createElement('canvas');
      window.RunSlide.base(c, run);
      await B.addPage(c, c.width, c.height, { kind: 'slide', maxEdge: B.SLIDE_EDGE, after: placeFor(run, now), deck: now[0].deck || null, meta: { ph: run.kind, title: big(NAME[run.kind]), run } });
      c.width = c.height = 0;
      done.push(run.key); store.set('laid', { tag, keys: done });
    }
  } catch (e) { console.error(e); noLay = tag; } finally { laying = false; }   // no second try: Mission Control still has every button
  B.refreshTray(); deckSync();
}

// How a start slide stands. A press that is on its way counts for the buttons, not for the board.
function stateOf(key) {
  const w = st.want;
  if (w && w.key) { if (w.key === key) return w.mode === 'eyes' ? 'paused' : TASKS.includes(w.mode) ? 'open' : 'closed'; if (TASKS.includes(w.mode) && current(key)) return 'closed'; }
  return current(key) ? (!st.v.now.open ? 'closed' : st.v.now.mode === 'eyes' ? 'paused' : 'open') : goPages(key).length ? 'closed' : 'ready';
}
let kept = {};   // the last counts of a task that is over
function counts(run) {
  const v = st.v, key = run.key;
  if (!v || !v.now || !cls() || cls().course !== run.course) return null;
  if (!current(key)) return goPages(key).length ? kept[key] || null : { state: 'ready', here: v.here.length, total: run.total };
  return (kept[key] = { state: !v.now.open ? 'closed' : v.now.mode === 'eyes' ? 'paused' : 'open', here: v.here.length, done: v.finished, total: v.total,
    items: v.problems.map((_, k) => v.students.filter(s => s.rows[k] && s.rows[k].level).length) });
}
let painted = '{}';
function deckSync() {
  if (!DECK || !B.Hooks.page) return;   // not started yet
  if (st.on) layOut();
  const runs = st.on ? S.captures.filter(c => meta(c).run) : [], now = {};
  for (const c of runs) { const k = counts(c.meta.run); if (k) now[c.meta.run.key] = k; }
  const text = JSON.stringify(now);
  if (text !== painted) { painted = text; B.setRun(now); }
  const v = st.v;
  if (v && v.now && v.now.task && v.now.mode !== 'home' && !st.want && !sending) {
    const key = keyOf(v.now);
    if (v.now.open) dropGo(key); else if (runOf(key)) buildGo(key);
  }
  bar();
}
function deckTick() {
  const t = $('#runTime'); if (t && st.v && st.v.now) t.textContent = mmss(seconds());
  const w = st.want;   // ended with the internet out: the problems still come, from what was last known
  if (w && w.mode === 'over' && Date.now() - w.since > 3500 && st.v && current(w.key) && runOf(w.key)) buildGo(w.key);
}

/* The pages behind a start slide: problem 1, its answer, problem 2, its answer, and so on. */
let build = null, broke = '';
function dropGo(key) {
  if (build && build.key === key) build = null;
  const list = goPages(key);
  if (!list.length) return;
  if (list.includes(B.current())) B.showInActive(runOf(key) || S.captures.find(c => !list.includes(c)) || null);
  for (const c of list) B.deleteCapture(c, true);
}
const sign = j => [j.item, +j.shown, j.pct, j.common, j.prompt, j.answer, j.figure || j.line ? 1 : 0, j.graph || ''].join('|');
function buildGo(key) {
  const v = st.v, jobs = v.problems.flatMap(p => [jobOf(v, p, false), jobOf(v, p, true)]), sig = jobs.map(sign).join('\n'), pages = goPages(key);
  if (!jobs.length || broke === sig || (build && build.key === key && build.sig === sig)) return;
  if (pages.length === jobs.length && pages.every((c, i) => c.meta.sig === sign(jobs[i]))) return;   // all there
  const run = runOf(key), me = (build = { key, sig });
  const going = () => build === me && S.captures.includes(run);
  putting = putting.then(async () => {
    let after = run;
    for (const job of jobs) {
      if (!going()) return;
      const was = goPages(key).find(c => c.meta.item === job.item && c.meta.shown === job.shown);
      if (was && was.meta.sig === sign(job)) { after = was; continue; }
      const pic = await picture(job), c = document.createElement('canvas');
      drawOver(c, job, pic);
      if (!going()) return;
      const cap = await B.addPage(c, c.width, c.height, { kind: 'slide', maxEdge: B.SLIDE_EDGE, after, deck: run.deck || null, strokes: was ? was.strokes.slice() : [],
        meta: { ph: run.meta.ph, title: `${big(label(v))}, ${job.shown ? 'answer' : 'problem'} ${job.item}`, go: key, course: run.meta.run.course, item: job.item, shown: job.shown, last: job.item === v.total && job.shown, sig: sign(job) } });
      c.width = c.height = 0;
      if (!going()) { B.deleteCapture(cap, true); return; }
      if (was) { if (B.current() === was) B.showInActive(cap); B.deleteCapture(was, true); }
      after = cap;
      if (job.item === 1) { B.refreshTray(); bar(); }
    }
    if (build === me) build = null;
  }).catch(e => { console.error(e); if (build === me) build = null; broke = sig; toast('Could not make the problem slides. Go over it in Mission Control still works.', 4000); }).then(() => { B.refreshTray(); draw(); });
}
// Mission Control asked for a problem: the deck turns to it, once it is there.
function showGo(key, item, shown) {
  if (!goPage()) st.back = B.current();
  const find = () => goPages(key).find(c => c.meta.item === item && c.meta.shown === shown);
  if (find()) { B.showInActive(find()); return; }
  deckSync();
  const t0 = Date.now(), look = () => { if (find()) { B.showInActive(find()); draw(); } else if (Date.now() - t0 < 6000 && st.v && keyOf(st.v.now) === key && mode() === 'over') setTimeout(look, 150); };
  look();
}

/* Another page is up. */
let telling = 0, lastPage = null;
function turned() {
  const c = B.current();
  if (c === lastPage) return;
  lastPage = c;
  const g = meta(c);
  if (g.go) {
    if (g.shown) carryInk(c);
    clearTimeout(telling);   // going quickly through the pages sends only where it stops
    telling = setTimeout(() => {
      if (B.current() !== c || !current(g.go) || mode() !== 'over') return;
      const n = st.v.now;
      if (n.item === g.item && !!n.shown === !!g.shown && !queue.some(q => q.body.action === 'class_board')) return;
      n.item = g.item; n.shown = g.shown;
      for (let i = queue.length - 1; i > 0; i--) if (queue[i].body.action === 'class_board') queue.splice(i, 1);
      send({ body: { action: 'class_board', item: g.item, shown: g.shown } });
    }, 300);
  }
  if (st.on && g.run && App.known && !sending) beat(Date.now() - st.at > 3000 ? 50 : 0);
  if (st.open) draw(); else bar();
}
// What was written on the problem is on its answer too, the first time it is turned to and whenever there is more.
const carried = new WeakSet();
function carryInk(c) {
  const q = goPages(c.meta.go).find(k => k.meta.item === c.meta.item && !k.meta.shown);
  if (!q || (c.strokes.length && !c.strokes.some(s => carried.has(s)))) return;
  const more = q.strokes.filter(s => !carried.has(s) && !c.strokes.includes(s));
  if (!more.length) return;
  more.forEach(s => carried.add(s));
  B.addInk(c, more);
}

/* The bar over the slides, on this iPad only. */
let barHeld = 0;
function bar() {
  if (barHeld) return;   // a press is under way: a count that changes now must not swap the button out from under the finger
  const el = $('#runBar'), c = B.current(), run = st.on && meta(c).run, go_ = st.on && meta(c).go;
  const h = run ? startBar(run) : go_ ? goBar(c.meta) : '';
  el.hidden = !h;
  const k = h.replace(/(id="runTime">)[^<]*/, '$1');   // the clock ticks by itself: only a real change draws the buttons again
  if (el.dataset.h !== k) { el.innerHTML = h; el.dataset.h = k; }
}
const btn = (act, text, kind) => `<button data-m="${act}"${kind ? ` class="${kind}"` : ''}>${text}</button>`;
const offline = () => (st.want && st.want.tries ? "No internet. Their screens haven't changed yet, and I'm still trying." : '');
const undoBtn = () => (undoLive() ? btn('undo', 'Undo') : '');
function startBar(run) {
  const name = NAME[run.kind], c = cls(), v = st.v;
  if (!App.known || st.login) return `<span>Sign in once to start the ${name} here.</span>${btn('open', 'Sign in', 'go')}`;
  if (!st.list || !v) return st.list && (!c || !c.on) ? `<span>Class mode is off.</span>${btn('open', 'Open Mission Control')}` : st.err ? `<span>Can't reach the practice app. Your slides still work.</span>${btn('again', 'Try now')}` : '<span>Getting your class…</span>';
  if (c.course !== run.course) return `<span>Mission Control is on ${esc(c.label)}.</span>${btn('open', 'Change class')}`;
  const s = stateOf(run.key), busy = st.want ? (offline() || 'Sending…') : '', note = t => `<span${offline() ? ' class="warn"' : ''}>${busy || t}</span>`;
  if (s === 'ready') return `${note(`${esc(c.label)}: <b>${v.here.length}</b> signed in`)}${undoBtn()}${btn('start', `Start the ${name}`, 'go')}`;
  if (s === 'open') return `${undoBtn()}${btn('finish', `End the ${name}`, 'stop')}${btn('pause', 'Pause')}${note(`<b>${v.finished}</b> of ${v.here.length} finished, <b id="runTime">${mmss(seconds())}</b>`)}`;
  if (s === 'paused') return `${btn('finish', `End the ${name}`, 'stop')}${btn('start', 'Go on', 'go')}${note('Their screens are paused.')}`;
  const first = goPages(run.key)[0];
  return `${note(undoLive() ? esc(v.now.undo.text) : `The ${name} is closed.`)}${undoBtn()}${btn('start', 'Reopen')}${practice()}${first ? btn('first', 'Problem 1 →', 'go') : '<span>Getting the problems…</span>'}`;
}
const practice = () => (['over', 'eyes'].includes(mode()) ? btn('toPractice', 'Practice') : mode() === 'practice' ? '<span>They are in practice.</span>' : '');
function goBar(g) {
  const live_ = st.v && current(g.go), paper = g.last && /^cyu:/.test(g.go) && paperEnd(), text = offline() || (live_ && mode() === 'over' ? g.shown ? `Their screens show the answer to problem ${g.item}.` : `Their screens show what they wrote for problem ${g.item}.` : '');
  const h = `${text ? `<span${offline() ? ' class="warn"' : ''}>${text}</span>` : ''}${live_ ? undoBtn() + practice() : ''}${paper ? btn('skipPaper', 'Skip the paper CYU →') : ''}`;
  return h;
}
// The paper CYU's slides come right after; this is the first slide behind them.
function paperEnd() {
  const i = S.captures.indexOf(B.current()), next = S.captures[i + 1];
  return next && meta(next).ph === 'check' ? S.captures.slice(i + 1).find(c => meta(c).ph !== 'check') || null : null;
}
const press = m => { const run = meta(B.current()).run; if (run) go(m === 'start' ? (run.kind === 'pod' ? 'pod' : 'cyu') : m, m === 'start' && run.ready ? run.ready : undefined, { slide: true, lesson: run.lesson }); };
Object.assign(DO, {
  open: show, start() { press('start'); }, finish() { press('over'); }, pause() { press('eyes'); },
  toPractice() { const k = meta(B.current()); go('practice', undefined, { slide: true, lesson: k.run && k.run.lesson }); },
  first() { const c = goPages(meta(B.current()).run.key)[0]; if (c) B.showInActive(c); }, skipPaper() { const c = paperEnd(); if (c) B.showInActive(c); },
});

/* ------------------------------------------------------------------ sheets */
const layer = h => { $('#mcLayer').innerHTML = `<div class="msheet" data-m="shut"><div class="mcard" role="dialog" aria-modal="true">${h}</div></div>`; };
function shut() { $('#mcLayer').textContent = ''; }
function namesSheet(msg) {
  Names.hide();
  const n = Names.have, count = n + (n === 1 ? ' name' : ' names');
  layer(`<h3>${n ? 'Names on this iPad' : 'Names from your sheet'}</h3>
    ${n ? `<p><strong>${count} ${Names.saved ? 'saved on this iPad' : 'in memory'}</strong>, pasted ${new Date(Names.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. When your sheet changes, copy the animal and name columns again and paste them here. The new list replaces this one.</p>` : '<p>In your school Google Sheet, select the animal and name columns and copy them. Then paste them here. If a PIN column is between them, it is left out.</p>'}
    <p>${Names.keeps ? 'You paste once. The names are saved on this iPad, in BoardCam only, until you erase them. They are never sent anywhere. New class does not erase them. Keep a passcode on this iPad.' : 'In a browser tab the names are not saved, so they are gone when you close it. In the BoardCam app you paste them once.'}</p>
    ${msg ? `<p class="samp" role="alert">${esc(msg)}</p>` : ''}
    <textarea id="mcPaste" rows="${n ? 3 : 6}" placeholder="Paste here" aria-label="Animals and names" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></textarea>
    <div class="mtwo"><button class="btn primary" data-m="useNames">Use these names</button>${n ? '<button class="btn" data-m="erase">Erase names</button>' : ''}<button class="btn" data-m="shut">Close</button></div>`);
}
function takeNames(text) {
  const bad = Names.read(text);
  if (bad) { namesSheet(bad); return; }
  try { navigator.clipboard.writeText('').catch(() => {}); } catch (_) {}   // do not leave the list on the clipboard
  toast(Names.have + (Names.have === 1 ? ' name' : ' names') + (Names.saved ? ' saved on this iPad.' : Names.keeps ? ' ready, but this iPad could not save them.' : ' ready.') + ' They stay hidden until you tap.', 3500);
  shut(); draw();
}
// The week's POD points, to enter by hand.
async function points(day) {
  layer('<h3>POD points</h3><p>Getting the week…</p>');
  let r;
  try { r = await App.ask(Object.assign({ action: 'class_scores', class_id: st.cls }, day ? { day } : {})); } catch (e) { layer(`<h3>POD points</h3><p>Could not reach the practice app. Check the Wi-Fi and try again.</p><div class="mtwo"><button class="btn" data-m="shut">Close</button></div>`); return; }
  const at = d => new Date(d + 'T12:00:00Z'), say = (d, o) => at(d).toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, o)), move = (d, n) => new Date(+at(d) + n * 86400000).toISOString().slice(0, 10);
  layer(`<h3>POD points, week of ${say(r.from, { month: 'long', day: 'numeric' })}</h3><div class="mtwo"><button class="btn" data-m="week:${move(r.from, -7)}">‹ Week before</button>${move(r.from, 7) <= r.now ? `<button class="btn" data-m="week:${move(r.from, 7)}">Next week ›</button>` : ''}<button class="btn" data-m="shut">Close</button></div>
    ${r.days.length ? `<table class="pts"><tr><th>Animal</th>${r.days.map(d => `<th>${say(d.day, { weekday: 'short' })}</th>`).join('')}<th>Week</th></tr>${r.students.map(s => `<tr><th>${esc(who(s.sid))}</th>${r.days.map(d => { const k = s.days.find(q => q.day === d.day); return `<td>${k && k.had ? k.right : '<small>not here</small>'}</td>`; }).join('')}<td><b>${s.of ? s.right + ' of ' + s.of : 'none'}</b></td></tr>`).join('')}</table><p>One point for each problem right on the first answer. A blank earns nothing.</p>` : '<p>No POD was given this week.</p>'}`);
}

/* ------------------------------------------------------------------ drawing */
const who = sid => Names.of(sid) || sid;
const MARK = { got: '✓', nearly: '2', notyet: '✗' };
const marks = s => `<span class="mk${s.rows.length > 4 ? ' eight' : ''}">${s.rows.map((r, k) => `<i class="${r && r.level || ''}">${r && r.level ? (r.level === 'nearly' && r.guess && r.first ? '?' : MARK[r.level]) : k + 1}</i>`).join('')}</span>`;
const by = sid => st.v.students.find(s => s.sid === sid);
const chip = (sid, small) => `<button class="chip" data-m="who:${esc(sid)}">${esc(who(sid))}${small ? `<small>${small}</small>` : ''}</button>`;
const seconds = () => { const n = st.v.now; return n.seconds + (n.mode === n.task && n.open ? (Date.now() - st.at) / 1000 : 0); };
const undoLive = () => !st.want && st.undoAt > Date.now() && st.v && st.v.now.undo && st.v.now.undo.text;
function five() {
  const v = st.v, m = mode(), n = v && v.now, c = cls(), lesson = chooseLesson(), hasCyu = c && (c.lessons.find(l => l.id === lesson) || {}).cyu;
  return `<div class="five">${Object.entries(MODES).map(([k, b]) => {
    const pre = k === 'cyu' && v && (st.want ? st.want.ready : v.ready), on = m === k && !pre, off = !n || (k === 'over' && !n.task) || (k === 'cyu' && !hasCyu), closed = v && v.closed[k] && !pre && n.mode !== 'home';
    const sub = off && k === 'cyu' && n ? 'None for this lesson' : on ? (st.want ? 'Sending…' : TASKS.includes(k) ? 'Open now' : b.sub) : closed ? 'Closed. Tap to reopen' : k === 'over' && n && n.task ? (v.ready && n.task === 'cyu' ? 'Pre-skills on the board' : LABEL[n.task] + ' results on the board') : b.sub;
    return `<button data-m="go:${k}" class="${on ? 'on' : ''}" aria-pressed="${on}" style="--c:${b.dark};--t:${b.light}"${off ? ' disabled' : ''}><span>${b.icon}${on && !st.want ? `<em${TASKS.includes(k) ? ' id="mcTime"' : ''}>${TASKS.includes(k) ? mmss(seconds()) : 'On now'}</em>` : ''}</span><b>${b.name}</b><small>${sub}</small></button>`;
  }).join('')}</div>${readyRow()}`;
}
// The pre-skills check of this lesson's topic: there until the topic's first lesson is over, and while it is what the class is on.
function readyRow() {
  const v = st.v, n = v && v.now, lesson = chooseLesson();
  if (!n || !v.readies) return '';
  const r = v.readies.find(x => (v.ready && v.ready.id === x.id && n.mode !== 'home') || x.before === lesson);
  if (!r) return '';
  const mine = (st.want && st.want.mode === 'cyu' ? st.want.ready : v.ready && v.ready.id) === r.id, on = mine && mode() === 'cyu';
  const sub = on ? (st.want ? 'Sending…' : 'Open now') : mine && n.open ? 'Paused. Tap to go on' : r.state === 'new' ? `${r.total} problems on what Topic ${esc(r.topic)} builds on. Not graded.` : 'Given. Tap to open it again';
  return `<div class="pre"><button data-m="ready:${esc(r.id)}" class="${on ? 'on' : ''}" aria-pressed="${on}"><b>Topic ${esc(r.topic)} pre-skills check</b><small>${sub}</small>${on && !st.want ? `<em id="mcTime">${mmss(seconds())}</em>` : ''}</button></div>`;
}
// The open slides are the other class's: one tap to go there.
function elsewhere() {
  const list = others(), c = cls(), d = fromDeck();
  if (!list.length || !c || !c.on) return '';
  return `<div class="undo other" role="status">Your slides are for ${esc(course[d.course])}, and this is ${esc(c.label)}.${list.map(x => `<button data-m="cls:${esc(x.id)}">Go to ${esc(x.label)}</button>`).join('')}</div>`;
}
function nowRow() {
  const v = st.v, n = v.now, t = n.task, away = v.away, here = v.here.length;
  const line = st.want && st.want.tries ? `<div class="undo warn" role="status">No internet. Their screens haven't changed yet, and I'm still trying.</div>`
    : undoLive() ? `<div class="undo" role="status">${esc(v.now.undo.text)}<button data-m="undo">Undo</button></div>`
    : st.err ? `<div class="undo warn" role="status">No internet, so this may be behind.</div>` : '';
  const notHere = away.length ? `Not signed in: <b>${away.length > 5 ? away.length + ' students' : away.map(a => esc(who(a))).join(', ')}</b>` : 'Everyone is signed in.';
  if (!t || n.mode === 'home') return `<div class="now"><div class="n"><b>${here}</b> signed in</div><div class="bar" aria-hidden="true">${'<i class="d"></i>'.repeat(here)}${'<i></i>'.repeat(away.length)}</div>${line || `<div class="miss">${notHere}</div>`}</div>`;
  const group = v.students.filter(s => s.here), none = group.filter(s => !s.rows.some(Boolean)), some = group.length - v.finished - none.length;
  const say = !n.open ? `${label(v, true)} is closed.` : n.mode === 'eyes' ? `${label(v, true)} is paused.` : none.length ? `No answers yet: <b>${none.length > 4 ? none.length + ' students' : none.map(s => esc(who(s.sid))).join(', ')}</b>` : 'Everyone has started.';
  return `<div class="now"><div class="n"><b>${v.finished}</b> of ${group.length} finished${n.mode === t || v.ready ? '' : ` the ${label(v)}`}</div><div class="bar" aria-hidden="true">${'<i class="d"></i>'.repeat(v.finished)}${'<i class="w"></i>'.repeat(Math.max(0, some))}${'<i></i>'.repeat(none.length)}</div>${line || `<div class="miss">${say}<br>${notHere}</div>`}</div>`;
}
function live() {
  const v = st.v, h = v.help;
  const inner = st.tab === 'all'
    ? `<div class="every">${v.students.map(s => (s.here ? `<button class="chip" data-m="who:${esc(s.sid)}">${esc(who(s.sid))}${marks(s)}</button>` : `<span class="chip off">${esc(who(s.sid))}<small>not here</small></span>`)).join('')}</div>`
    : h.length ? `<div class="hlp">${h.map(x => `<button class="hc${x.hot ? ' hot' : ''}" data-m="who:${esc(x.sid)}"><b>${esc(who(x.sid))}${marks(by(x.sid))}</b><span class="w">${esc(x.why)}</span></button>`).join('')}</div>` : `<p class="quiet">Nobody is stuck. Students show up here when they stop for two minutes, or miss ${v.total > 4 ? 'three' : 'two'} problems.</p>`;
  return `<div class="low two"><div class="box"><h4><span class="seg"><button data-m="tab:help" class="${st.tab === 'help' ? 'on' : ''}" aria-pressed="${st.tab === 'help'}">Needs help${h.length ? ` (${h.length})` : ''}</button><button data-m="tab:all" class="${st.tab === 'all' ? 'on' : ''}" aria-pressed="${st.tab === 'all'}">Everyone</button></span><span>Tap a student</span></h4><div class="scr">${inner}</div></div>
    <div class="box"><h4>Each problem</h4><div class="scr prs${v.total > 4 ? ' eight' : ''}">${v.problems.map(p => `<div class="pr"><span>${p.item}. ${esc(p.name)}</span><b>${p.n ? p.pct + '%' : ''}</b><span class="tr${p.pct < 60 ? ' lo' : ''}"><i style="width:${p.pct || 0}%"></i></span>${p.common && p.common.n > 1 ? `<small>${p.common.n} ${v.now.task === 'cyu' ? 'made the same mistake, like' : 'wrote'} ${html(p.common.text)}</small>` : ''}</div>`).join('')}</div><p class="quiet foot">Percent right on the first try, so far</p></div></div>`;
}
function over() {
  const v = st.v, n = v.now, g = goPage(), deck = g && g.meta.go === keyOf(n), up = deck || (!!own() && B.current() === own()), item = deck ? g.meta.item : n.item, shown = deck ? g.meta.shown : n.shown;
  return `<div class="low over"><div class="ov${v.problems.length > 4 ? ' eight' : ''}">${v.problems.map(p => { const on = up && item === p.item; return `<button class="oc${on ? ' on' : ''}" data-m="item:${p.item}"><span>${p.item}. ${esc(p.name)}</span><b>${p.n ? p.pct + '%' : 'None'}</b><div class="c">${shared(p) ? `Common wrong answer<strong>${html(shared(p))}</strong>` : p.n ? (p.pct === 100 ? 'Nobody missed it' : 'No shared mistake') : 'Nobody answered it'}</div><em>${on ? 'On the board' : p.n && p.pct >= 90 ? 'You could skip this' : 'Tap to show'}</em></button>`; }).join('')}</div>
    <div class="acts"><button class="act go" data-m="answer"${up ? '' : ' disabled'}>${shown ? 'Hide the answer' : 'Show the answer'}</button>${up ? '<button class="act" data-m="down">Put my slide back up</button>' : '<button class="act" data-m="back">Put the results back up</button>'}</div></div>`;
}
function three() {
  const v = st.v, g = v.groups, t = label(v), fix = v.problems.map(p => [p, g.fix.filter(x => x.item === p.item)]).filter(([, l]) => l.length).sort((a, b) => b[1].length - a[1].length);
  return `<div class="low three"><div class="box"><h4>Start with you<span>${g.you.length}</span></h4><div class="scr"><div class="chips${g.you.length > 7 ? '' : ' wide'}">${g.you.map(x => chip(x.sid, g.you.length > 7 ? (x.done < v.total ? 'did ' + x.done : '') : esc(x.why))).join('') || '<p class="quiet">Nobody</p>'}</div></div></div>
    <div class="box"><h4>${v.ready ? 'Practicing these' : 'One thing to fix'}<span>${new Set(g.fix.map(x => x.sid)).size}</span></h4><div class="scr">${fix.map(([p, l]) => `<p class="grpn">${p.item}. ${esc(p.name)}</p><div class="chips">${l.map(x => chip(x.sid)).join('')}</div>`).join('') || '<p class="quiet">Nobody</p>'}</div></div>
    <div class="box"><h4>${v.ready ? 'Ready for Topic ' + esc(v.ready.topic) : 'Ready to go further'}<span>${g.further.length}</span></h4><div class="scr"><div class="chips">${g.further.map(x => chip(x.sid)).join('') || '<p class="quiet">Nobody yet</p>'}</div></div><p class="quiet foot">From the ${t}. Tap a student to see their answers.</p></div></div>`;
}
function before() {
  const v = st.v, c = cls(), lesson = chooseLesson();
  const topics = [...new Set(c.lessons.map(l => l.id.split('-')[0]))];
  return `<div class="low two"><div class="box"><h4>${v.now.mode === 'home' && v.now.task && v.today && v.today.opened ? 'Class is over' : "Class hasn't started"}<span>${v.here.length} signed in</span></h4><div class="scr"><div class="chips">${v.students.map(s => (s.here ? `<span class="chip">${esc(who(s.sid))}</span>` : `<span class="chip off">${esc(who(s.sid))}</span>`)).join('')}</div></div>
      <p class="quiet foot">Tap POD when your warm-up is done. If you want their screens quiet during the warm-up, tap Eyes up first.</p></div>
    <div class="box"><h4><label for="mcLesson">Lesson</label><select id="mcLesson">${topics.map(t => `<optgroup label="Topic ${t}">${c.lessons.filter(l => l.id.split('-')[0] === t).map(l => `<option value="${l.id}"${l.id === lesson ? ' selected' : ''}>${l.id} ${esc(l.title)}</option>`).join('')}</optgroup>`).join('')}</select></h4>
      <div class="scr today">${v.today && (v.today.lesson === lesson || v.today.opened) ? `<p class="grpn">${v.today.opened ? "Today's POD, already given" : "Today's POD"}</p>${v.today.items.map(i => `<div class="it"><strong>${i.item}. ${esc(i.name)}</strong><span class="l">${html(i.prompt)}</span>${i.figure && window.Figures ? `<span class="fig">${window.Figures.figureSvg(i.figure)}</span>` : ''}<span class="l">Answer <b>${html(i.answer)}</b></span></div>`).join('')}` : '<p class="quiet">Getting the POD ready…</p>'}</div></div></div>`;
}
function side() {
  const s = st.who && st.v && by(st.who), v = st.v;
  if (!s || !v.now.task) return '';
  const t = v.now.task, m = v.now.mode;
  const where = m === 'home' ? '' : m === 'eyes' || m === 'over' ? 'Paused.' : m === 'practice' || s.done >= v.total ? `In practice now, ${s.practiced} done.` : `Working on ${label(v)} problem ${s.done + 1}.`;
  return `<button class="veil" data-m="unwho" aria-label="Close"></button><div class="side" role="dialog" aria-label="${esc(s.sid)}"><header><b>${esc(who(s.sid))}</b><button data-m="unwho">Done</button></header><p>${s.done < v.total && !v.now.open ? `Didn't finish the ${label(v)}. ` : ''}${where}</p><div class="scr">${v.problems.map((p, k) => {
    const r = s.rows[k], l = r && r.level;
    return `<div class="it"><strong><span class="mk"><i class="${l || ''}">${MARK[l] || k + 1}</i></span> ${esc(p.name)}</strong>${r && r.wrote ? `<span class="l">Wrote <b>${html(r.wrote)}</b>${r.then ? `, then <b>${html(r.then)}</b>` : ''}${r.guess ? ' <small>said it was a guess</small>' : ''}</span>${r.first ? '' : `<span class="l">Answer <b>${html(r.answer)}</b></span>`}` : '<span class="l">Not answered</span>'}</div>`;
  }).join('')}</div></div>`;
}
function signIn() {
  return `<div class="low"><div class="box in"><h4>Sign in to run your students' screens</h4><p class="quiet">Use your practice app teacher login. BoardCam does not keep the password.</p>${st.login === 'login' ? '<p class="quiet samp">That email and password did not work, or the sign-in ran out.</p>' : st.login === 'not_teacher' ? '<p class="quiet samp">That login is not set up as a teacher yet.</p>' : st.login === 'down' ? '<p class="quiet samp">Could not reach the practice app. Check the Wi-Fi and try again.</p>' : ''}
    <form id="mcLogin"><input id="mcMail" type="email" autocomplete="username" placeholder="Email" aria-label="Email"><input id="mcPass" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password"><button class="btn primary">Sign in</button></form></div></div>`;
}
function lower() {
  const c = cls(), v = st.v;
  if (st.login) return signIn();
  if (!st.list || (c && c.on && !v)) return `<div class="low"><div class="box"><h4>${st.err ? 'Could not reach the practice app' : 'Getting your class…'}</h4>${st.err ? '<p class="quiet">Your slides still work. Check the Wi-Fi, and I\'ll keep trying.</p><div class="mtwo"><button class="btn" data-m="again">Try now</button></div>' : ''}</div></div>`;
  if (!c) return '<div class="low"><div class="box"><h4>No class yet</h4><p class="quiet">Make a class on the teacher page of the practice app, then come back.</p></div></div>';
  if (!c.on) return `<div class="low"><div class="box"><h4>Class mode is off for ${esc(c.label)}</h4><p class="quiet">When it is on, every student in this class follows the five buttons here. Until then, students use the app on their own.</p><div class="mtwo"><button class="btn primary" data-m="turnOn">Turn on class mode</button></div></div></div>`;
  const n = v.now, m = n.mode;
  if (m === 'home') return nowRow() + before();
  if (!n.task) return nowRow() + '<div class="low"><div class="box"><h4>Screens are paused</h4><p class="quiet">Tap POD when you\'re ready for them to start.</p></div></div>';
  return nowRow() + (m === 'over' ? over() : m === n.task || (m === 'eyes' && n.open) ? live() : three());
}
const mission = $('#mission');
let held = 0, lastHtml = '';
function draw() {
  badge(); deckSync();
  if (!st.open) return;
  if (held) return;   // a press is under way: don't swap the button out from under it
  const picking = document.activeElement;   // a list that is open would close if it were drawn again
  if (picking && picking.tagName === 'SELECT' && mission.contains(picking) && Date.now() - st.picking < 20000) return;
  if (st.login && $('#mcLogin') && lastHtml === 'login:' + st.login) return;   // keep what is being typed
  const c = cls(), cur = B.current(), on = !st.login && st.list, name = cur ? (cur.meta && cur.meta.title) || (cur.kind === 'photo' ? 'a photo' : cur.kind === 'blank' ? 'a blank page' : 'slide ' + (cur.page || '')) : 'nothing yet';
  const m = st.v && st.v.now ? mode() : 'home';
  const h = `<div class="mcs"><div class="mtop"><button class="back" data-m="hide">${cur ? `<img src="${esc(cur.thumb)}" alt="">` : ''}‹ Back to the slide</button>
      <h3>${on && c ? `${st.list.filter(x => x.on).length > 1 ? `<select id="mcClass" aria-label="Class">${st.list.filter(x => x.on).map(x => `<option value="${esc(x.id)}"${x.id === c.id ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>` : esc(c.label)}${st.v ? (m !== 'home' && st.v.ready ? ', Topic ' + esc(st.v.ready.topic) + ' pre-skills' : ', Lesson ' + esc(m === 'home' ? chooseLesson() : st.v.now.lesson || chooseLesson())) : ''}` : 'Mission Control'}<small>On the board: ${esc(name)}. ${Names.on ? '<b class="samp">Names are showing.</b> ' : ''}${B.isNative ? "The class can't see this screen." : 'If you mirror your iPad, the class sees this screen.'}</small></h3>
      ${st.v ? `<button class="end" data-m="names">${Names.on ? 'Hide names' : 'Names'}</button>${m === 'home' ? '<button class="end" data-m="points">POD points</button><button class="end" data-m="out">Sign out</button>' : '<button class="end" data-m="end">End class</button>'}` : ''}</div>
    ${on ? elsewhere() : ''}${on && c && c.on ? five() : ''}${lower()}</div>${side()}`;
  if (h !== lastHtml) {
    const keep = [...document.querySelectorAll('#mission .scr')].map(e => e.scrollTop);
    $('#mission').innerHTML = h;
    document.querySelectorAll('#mission .scr').forEach((e, i) => { if (keep[i]) e.scrollTop = keep[i]; });
  }
  lastHtml = st.login ? 'login:' + st.login : h;
}
// On the slides, the button says how the class is doing.
function badge() {
  const v = st.v, b = $('#mcCount'), m = v && v.now ? mode() : 'home';
  b.hidden = !st.on || m === 'home';
  if (!b.hidden) b.textContent = st.want && st.want.tries ? 'No internet' : TASKS.includes(m) ? `${m === 'cyu' && v.ready ? 'Pre-skills' : LABEL[m]} ${st.want ? '' : v.finished + ' of ' + v.here.length}` : MODES[m].name;
}
setInterval(() => {
  const t = $('#mcTime'); if (t && st.v) t.textContent = mmss(seconds());
  if (st.undoAt && st.undoAt < Date.now()) { st.undoAt = 0; draw(); }
  deckTick();
}, 500);

function show() { if (!st.on) return; st.open = true; $('#mission').hidden = false; lastHtml = ''; draw(); if (!st.list) load(); else if (!meet()) refresh(); }
function hide() { st.open = false; st.who = null; Names.hide(); $('#mission').hidden = true; $('#mission').textContent = ''; lastHtml = ''; shut(); beat(); }
function setOn(on) {
  st.on = on; store.set('on', on);
  document.body.classList.toggle('mc-on', on);
  $('#mcBtn').hidden = !on;
  $('#mcLabel').textContent = 'Mission Control: ' + (on ? 'on' : 'off');
  $('#mcSwitch').classList.toggle('on', on);
  badge(); deckSync();
}

/* ------------------------------------------------------------------ presses */
// A finger can be down for a moment before the click comes. The screen holds still until then.
mission.addEventListener('pointerdown', () => { clearTimeout(held); held = setTimeout(() => { held = 0; draw(); }, 1500); }, true);
for (const e of ['pointerup', 'pointercancel']) mission.addEventListener(e, () => { if (held) { clearTimeout(held); held = setTimeout(() => { held = 0; draw(); }, 400); } }, true);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-m]');
  if (!b || b.disabled || (b.classList.contains('msheet') && e.target !== b)) return;
  clearTimeout(held); held = 0; st.picking = 0;
  const i = b.dataset.m.indexOf(':');
  DO[i < 0 ? b.dataset.m : b.dataset.m.slice(0, i)](i < 0 ? undefined : b.dataset.m.slice(i + 1));
});
mission.addEventListener('focusin', e => { if (e.target.tagName === 'SELECT') st.picking = Date.now(); });
mission.addEventListener('change', e => {
  e.target.blur();
  if (e.target.id === 'mcLesson') { st.lesson = e.target.value; draw(); refresh(); }
  if (e.target.id === 'mcClass') switchTo(e.target.value);
});
mission.addEventListener('submit', async e => {
  e.preventDefault();
  const mail = $('#mcMail').value.trim(), password = $('#mcPass').value;
  $('#mcPass').value = '';
  try { await App.auth('password', { email: mail, password }); st.login = ''; st.list = null; load(); } catch (x) { st.login = x.message; lastHtml = ''; draw(); }
});
// a paste is read straight from the clipboard, so the names never show in the box
$('#mcLayer').addEventListener('paste', e => {
  if (e.target.id !== 'mcPaste') return;
  e.preventDefault();
  takeNames(e.clipboardData ? e.clipboardData.getData('text/plain') : '');
});
// The buttons over the slides change under the finger: a second tap in a hurry is not a press of the next one.
if (DECK) {
  const el = $('#runBar'), hold = ms => { clearTimeout(barHeld); barHeld = setTimeout(() => { barHeld = 0; bar(); }, ms); };
  el.addEventListener('pointerdown', () => hold(1500), true);
  for (const e of ['pointerup', 'pointercancel']) window.addEventListener(e, () => { if (barHeld) hold(400); }, true);
  el.addEventListener('click', e => {
    clearTimeout(barHeld); barHeld = 0;
    if (Date.now() - st.tapped < 700) { e.stopPropagation(); bar(); return; }
    if (e.target.closest('button')) st.tapped = Date.now();
  }, true);
}
$('#mcBtn').addEventListener('click', show);
$('#mcSwitch').addEventListener('click', () => {
  B.closeMenus(); setOn(!st.on);
  if (st.on) show(); else { hide(); takeDown(); toast('Mission Control is off. BoardCam is back to how it was.', 2600); }
});
document.addEventListener('visibilitychange', () => {   // away: no names left showing. Back: how is the class doing now?
  if (document.hidden) { Names.hide(); const box = $('#mcPaste'); if (box) box.value = ''; draw(); } else if (st.on && (st.v || st.open)) refresh();
});
window.addEventListener('online', () => { if (st.on && st.v) refresh(); });

const begin = () => {
setOn(TRY || st.on);
if (DECK) {
  B.Hooks.page = turned;
  B.Hooks.deck = () => {
    st.lesson = ''; st.back = null;
    if (!st.on) return;
    if (App.known && !st.login) { const d = fromDeck(); if (st.list && d && !st.list.some(c => c.on && c.course === d.course)) st.list = null;   // a class made since
      if (!st.list) load(); else if (!meet()) refresh(); } else if (fromDeck()) toast('Sign in to Mission Control to use the POD and CYU slides.', 4500);
    deckSync();
  };
}
// BoardCam opens on the slides. If a class is going, the button says so within a few seconds.
B.ready.then(async () => { if (TRY) await window.BoardTry.deck(B); if (st.on && App.known) load(); if (DECK) turned(); });
};
if (TRY) { const s = document.createElement('script'); s.src = 'try.js'; s.onload = begin; document.head.append(s); } else begin();
})();
