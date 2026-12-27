/* Mission Control — the day at a glance: each class's lesson, the links for students,
 * who needs help, and what the class can see right now.
 *
 * Off until it is switched on under More. It reads the same courier link as "This week" and
 * uploads nothing. It is drawn on the iPad only: the native app sends the board one page, never
 * this screen. Plain screen mirroring shows the whole iPad, this screen included.
 */
(() => {
'use strict';
const B = window.BoardCam;
if (!B) return;   // the board copy
const { S, Week, Teach, toast } = B;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('bc.mc.' + k)); return v == null ? d : v; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem('bc.mc.' + k, JSON.stringify(v)); } catch (_) {} } };

const CLASSES = ['Math 6', 'Accelerated'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const PH = { launch: ['Launch', '#7b3fa0'], boards: ['Boards', '#0f7b6c'], extra: ['Activity', '#7b3fa0'], special: ['Activity', '#7b3fa0'], test: ['Test', '#b42318'], notes: ['Notes', '#b5610f'], check: ['Check', '#1e5fa8'], book: ['Book', '#475569'], done: ['Finished', '#0f7b6c'] };
const KIND = { review: 'Review', class: 'Jeopardy', game: 'Game' };   // Review and Game are the students' Today page's own words; it leaves out Jeopardy, which the teacher runs
const PEOPLE = '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.2 3.2 0 0 1 0 6M18 14.5c2 .8 3.2 2.7 3.5 5.5"/></svg>';

/* ---- dates: all of them are the iPad's own calendar days, yyyy-mm-dd */
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const at = s => new Date(s + 'T12:00:00');
const plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
// this week's Monday; on Saturday and Sunday, next week's, as the courier does it
const thisWeek = () => { const d = new Date(), n = (d.getDay() + 6) % 7; return plus(iso(d), n > 4 ? 7 - n : -n); };
const say = (s, o) => at(s).toLocaleDateString('en-US', o);

/* ---- a week to look at before the planner has one: real lessons, not the real plan */
const SAMPLE = { week: '2027-01-04', plan: { 'Math 6': ['G6_L4-6', 'G6_L4-6', 'G6_L4-7', 'G6_L4-6', 'G6_L4-8'], 'Accelerated': ['G7_L5-2', 'G7_L5-2_Day2', 'G7_L5-3', 'G7_L5-3_Day2', 'G7_L5-4'] },
  note: { 'Math 6|4': 'Review' },
  // names only, for before the courier link is pasted; the links come with the lesson list
  lessons: {
    "G6_L4-6": { n: "4-6", t: "Understand and Write Inequalities", links: [] },
    "G6_L4-7": { n: "4-7", t: "Solve Inequalities", links: [] },
    "G6_L4-8": { n: "4-8", t: "Understand Dependent and Independent Variables", links: [] },
    "G7_L5-2": { n: "5-2", t: "Solve Two-Step Equations", links: [] },
    "G7_L5-2_Day2": { n: "5-2", t: "Day 2: Digit Hunt", links: [] },
    "G7_L5-3": { n: "5-3", t: "Solve Equations Using the Distributive Property", links: [] },
    "G7_L5-3_Day2": { n: "5-3", t: "Day 2: What Do the Bags Really Cost?", links: [] },
    "G7_L5-4": { n: "5-4", t: "Solve Inequalities Using Addition or Subtraction", links: [] } } };

const st = { on: store.get('on', false), open: false, week: thisWeek(), day: 0, view: store.get('view', 'both'), sample: false, busy: false, err: '', plan: null };

/* ------------------------------------------------------------- the planner
 * do=load gives a week's plan and the lesson list with its student links; the plain request
 * gives this week's decks with their puzzle, POD and files. Both are kept for when Wi-Fi drops. */
const slim = d => ({ week: d.week, cells: d.cells, at: Date.now(),
  lessons: Object.fromEntries((d.lessons || []).map(l => [l.id, { n: l.lesson, t: l.title, links: (l.links || []).filter(x => KIND[x.kind] && /^https:\/\//.test(x.url)) }])) });
async function load() {
  const week = st.week;
  const kept = store.get('plan', null);
  st.plan = kept && kept.week === week ? kept : null;
  st.err = '';
  if (!Week.link()) { draw(); return; }
  st.busy = true; draw();
  const jobs = [Week.getJson({ do: 'load', week }).then(j => {
    const p = slim(j.data);
    if (st.week !== week) return;
    st.plan = p;
    if (week === thisWeek()) store.set('plan', p);
    store.set('lessons', p.lessons);
  })];
  if (week === thisWeek()) jobs.push(Week.refresh());
  try { await Promise.all(jobs); } catch (e) { console.error('planner', e && e.message); if (st.week === week) st.err = 'x'; }
  if (st.week === week) { st.busy = false; draw(); }
}
const lessons = () => (st.plan && st.plan.lessons) || store.get('lessons', {});

/* one class on one day: { title, sub, links, item (what Week.pick opens), day2 } or null */
function dayOf(cls, d) {
  const date = plus(st.week, d - 1), ls = lessons();
  const cell = st.sample ? { lesson: SAMPLE.plan[cls][d - 1], note: SAMPLE.note[cls + '|' + d] || '' } : ((st.plan && st.plan.cells) || {})[cls + '|' + d];
  const live = !st.sample && st.week === thisWeek() ? ((Week.saved() || {}).items || []).find(x => x.group === cls && x.open && x.open.date === date) : null;
  if (!cell && !live) return null;
  const c = cell || {}, set = c.type === 'test' || c.type === 'special';
  const l = !set && c.lesson ? ls[c.lesson] || (st.sample && SAMPLE.lessons[c.lesson]) || { n: c.lesson.replace(/^G\d_L|_.*$/g, ''), t: '', links: [] } : null;
  if (!l && !live && !c.note && !c.type) return null;
  const with_ = live ? (live.pre || []).filter(p => p.id !== 'text').map(p => p.title) : [];
  const note = String(c.note || '').split('\n')[0].slice(0, 80);
  let item = live || null;
  if (!item && l) item = { id: 'gh:' + c.lesson + '_Deck.pdf', name: c.lesson + '_Deck.pdf', modified: '', group: cls, label: DAYS[d - 1] + ' · ' + l.n + ' ' + l.t,
    mate: { id: 'gh:' + c.lesson + '_Deck_Teacher.pdf', name: c.lesson + '_Deck_Teacher.pdf', modified: '' }, open: { date, letter: '', notes: [], getout: 'your math packet and a pencil' } };
  return { date, cls, id: l ? c.lesson : '', title: l ? (l.n + ' ' + l.t).trim() : note || (c.type === 'test' ? 'Test' : c.type === 'special' ? 'Special activity' : 'Warm-up'),
    sub: [l ? note : '', with_.length ? 'With ' + with_.join(' and ').toLowerCase().replace(/problem of the day|\bpod\b/, 'POD') : ''].filter(Boolean).join('. '),
    links: l ? l.links : [], item, plain: l && !/_Day2/.test(c.lesson) };
}

/* ------------------------------------------------- what is open, and what the board shows */
const rec = () => store.get('deck', null);
const deckCaps = () => { const r = rec(); return r ? S.captures.filter(c => c.deck === r.deck) : []; };
const isOpen = x => { const r = rec(); return !!(r && x && r.date === x.date && r.cls === x.cls && r.id === (x.id || '') && deckCaps().length); };
const own = () => S.captures.find(c => c.meta && c.meta.mc) || null;   // the page this screen put up
const lastSlide = () => { const c = B.current(); if (c && !(c.meta && c.meta.mc)) return c; const o = own(), i = S.captures.indexOf(o); return S.captures[i - 1] || S.captures[i + 1] || null; };
function takeDown() { const o = own(); if (!o) return; const back = lastSlide(); if (back && B.current() === o) B.showInActive(back); B.deleteCapture(o, true); }
let putting = false;
async function putUp(key, title, bar, sub, text, colour) {
  if (putting) return;
  putting = true;
  try {
    const was = own();
    if (was && was.meta.mc === key) { takeDown(); return; }
    takeDown();
    const c = document.createElement('canvas');
    B.drawTextSlide(c, bar, sub, text, colour, { mascot: true });
    const cap = await B.addPage(c, c.width, c.height, { kind: 'slide', maxEdge: B.SLIDE_EDGE, meta: { mc: key, title } });
    c.width = c.height = 0;
    B.showInActive(cap);
  } finally { putting = false; }
}

/* ------------------------------------------------------------ opening a lesson */
async function openLesson(x, phase) {
  if (!x || !x.item) return;
  if (!isOpen(x)) {
    if (!Week.link()) { Week.askLink(); toast('Paste your courier link first. It is the same one This week uses.', 3500); return; }
    takeDown();
    const first = await Week.pick(x.item);
    if (!first) { draw(); return; }
    store.set('deck', { deck: first.deck, date: x.date, cls: x.cls, id: x.id || '' });
  } else takeDown();
  let to = null;
  if (phase) to = deckCaps().find(c => (phase === 'teacher' ? c.teacher : c.meta && c.meta.ph === phase));
  if (phase === 'teacher') { const cur = B.current(); if (cur && cur.teacher) to = null; if (!Teach.on) Teach.toggle(); }
  if (to) B.showInActive(to);
  else if (phase && phase !== 'teacher') toast('This lesson has no ' + PH[phase][0] + ' slides.');
  hide();
}

/* ------------------------------------------------------------- who needs help
 * Groups come from the practice app's own teacher service, by student code, after a sign-in. The
 * made-up class is one tap away on the sign-in card. Results are held in memory only: nothing
 * about a student is written to this iPad, the board or a page. */
const Help = {
  URL: 'https://gorvcvovtxykqzrscayg.supabase.co',
  KEY: 'sb_publishable_CFzz592giYGX2XLp2rryeg_ohUSmG4o',   // public by design, as on the student site
  COURSE: 'Accelerated',   // the practice app covers Grade 7 so far
  SAMPLE: { lesson: '5-1', title: 'Write Two-Step Equations', finished: 11, students: { length: 13 }, waiting: ['15', '19'],
    focus: { item: 3, name: 'Parentheses' },
    groups: [{ key: 'with_you', what: 'Start with you', book: 'mild', ids: ['04', '11', '17'] }, { key: 'practice', what: 'Practice, then check in', book: 'medium', ids: ['08', '22', '03'] }, { key: 'stretch', what: 'Go further', book: 'spicy', ids: ['02', '06', '09', '13', '20'] }],
    common: [
      { item: 3, count: 4, ids: ['04', '11', '17', '08'], example: { prompt: 'On each of 4 days, Sam ran the same loop and then 1 more mile. Sam ran 20 miles in all. Write an equation for the loop, m.', wrong: '4m + 1 = 20', right: '4(m + 1) = 20', message: 'This counts the 1 mile only once. Every day has the extra mile.' } },
      { item: 1, count: 2, ids: ['04', '22'], example: { prompt: 'A pool charges $5 to enter plus $2 for each slide ride. Mia paid $13. Write an equation for the rides, r.', wrong: '5r + 2 = 13', right: '2r + 5 = 13', message: 'This multiplies the entry fee by the rides. The $5 is paid once.' } }] },
  tok: null, data: null, list: null, err: '',
  // the service writes math in LaTeX; the board page and the list need plain text
  plain(t) {
    let s = String(t == null ? '' : t).replace(/\\\(|\\\)|\$(?=\\)/g, '').replace(/\\left|\\right|\\displaystyle/g, '');
    for (let i = 0; i < 4; i++) s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b) => (/^[\w.]+$/.test(a) ? a : '(' + a + ')') + '/' + (/^[\w.]+$/.test(b) ? b : '(' + b + ')'));
    const W = { cdot: '·', times: '×', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', lt: '<', gt: '>', ne: '≠', neq: '≠', quad: ' ' };
    return s.replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, '$1').replace(/\\([a-z]+) ?/gi, (m, w) => (W[w] ? W[w] + (/[<>≤≥≠]/.test(W[w]) ? ' ' : '') : '')).replace(/\\([$%,; ])/g, (m, c) => (/[$%]/.test(c) ? c : ' ')).replace(/[{}]/g, '').replace(/ {2,}/g, ' ').trim();
  },
  async auth(grant, body) {
    const r = await fetch(this.URL + '/auth/v1/token?grant_type=' + grant, { method: 'POST', headers: { apikey: this.KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(r.status === 400 || r.status === 401 ? 'login' : 'down');
    this.tok = { a: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    store.set('teacher', j.refresh_token);
  },
  async ask(body) {
    if (!this.tok || this.tok.until < Date.now()) {
      const refresh = store.get('teacher', null);
      if (!refresh) throw new Error('login');
      await this.auth('refresh_token', { refresh_token: refresh });
    }
    const r = await fetch(this.URL + '/functions/v1/teacher', { method: 'POST', headers: { apikey: this.KEY, Authorization: 'Bearer ' + this.tok.a, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 401 || r.status === 403) { this.out(); throw new Error(r.status === 403 ? 'not_teacher' : 'login'); }
    if (!r.ok) throw new Error('down');
    return r.json();
  },
  out() { this.tok = this.data = this.list = null; store.set('teacher', null); },
  async fetch(cls, lesson) {
    const o = await this.ask({ action: 'overview' });
    this.list = o.classes.filter(c => Object.keys(c.checks || {}).length);
    const c = this.list.find(x => x.id === (cls || store.get('helpClass', ''))) || this.list[0];
    if (!c) { this.data = null; return; }
    store.set('helpClass', c.id);
    const had = o.lessons.map(l => l.id).filter(id => c.checks[id]);
    const r = await this.ask({ action: 'results', class_id: c.id, lesson: had.includes(lesson) ? lesson : had[had.length - 1] });
    this.data = Object.assign(r, { cls: c.id, had });
  },
};
async function helpSheet(cls, lesson, form) {
  if (form) Help.err = '';
  layer('<h3>Who needs help</h3><p>Getting the last check…</p>');
  try { await Help.fetch(cls, lesson); Help.data ? drawHelp(Help.data, false) : layer('<h3>Who needs help</h3><p>No class has had a practice check yet. When you open a check on the teacher page, the groups show up here.</p>' + CLOSE); } catch (e) {
    if (e.message === 'login') layer(`<h3>Sign in to see who needs help</h3><p>Use your practice app teacher login. BoardCam does not keep the password.</p>${Help.err ? '<p class="samp">' + esc(Help.err) + '</p>' : ''}
      <form id="mcLogin"><input id="mcMail" type="email" autocomplete="username" placeholder="Email" aria-label="Email"><input id="mcPass" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password">
      <div class="mtwo"><button class="btn primary">Sign in</button><button class="btn" type="button" data-m="shut">Cancel</button></div></form>
      <div class="mtwo"><button class="btn" type="button" data-m="madeUp">Look at a made-up class</button></div>`);
    else layer('<h3>Who needs help</h3><p>' + (e.message === 'not_teacher' ? 'That login is not set up as a teacher yet.' : 'Could not reach the practice app. Check the Wi-Fi and try again.') + '</p>' + CLOSE);
  }
}
/* ------------------------------------------------------------------- names
 * A teacher's own list of which code is which student, copied from their school Google Sheet and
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
  // Sheets can drop the zero from 04. A whole code such as OTTER-241 is kept as its animal, which is what the results show.
  const key = c => String(c).trim().toUpperCase().replace(/^([A-Z]{2,12})-?\d{3}$/, '$1').replace(/^0+(?=.)/, '');
  return {
    get have() { return map ? map.size : 0; }, get on() { return on; }, get saved() { return saved; }, get at() { return at; }, keeps,
    // two columns, code then name, as Google Sheets copies them. Answers what is wrong, or ''.
    read(text) {
      const m = new Map();
      let twice = 0;
      for (const line of String(text).split(/\r?\n/)) {
        const [c, n] = (line.includes('\t') ? line.split('\t') : line.split(/,(.*)/)).map(x => (x || '').trim());   // more columns are ignored
        if (!c || !n || !/^[a-z0-9-]{1,12}$/i.test(c) || /^(code|id)$/i.test(c)) continue;
        if (m.has(key(c)) && m.get(key(c)) !== n.slice(0, 40)) twice++;
        m.set(key(c), n.slice(0, 40));
      }
      if (!m.size) return 'No codes and names found. Copy the Code and Name columns together, then paste.';
      if (twice) return 'The same code is on two different names. Fix that in your sheet, then copy it again.';
      map = m; at = Date.now(); saved = false;
      if (keeps) {
        store.set('names', { at, list: [...m] });
        saved = (store.get('names', null) || {}).at === at;   // storage can be full or refused
        if (!saved) localStorage.removeItem('bc.mc.names');   // never leave an older list behind
        else try { navigator.storage.persist().catch(() => {}); } catch (_) {}
      }
      return '';
    },
    of(c) { return on && map ? map.get(key(c)) || '' : ''; },
    show() { on = true; clearTimeout(timer); timer = setTimeout(() => { Names.hide(); if (shown) drawHelp(shown, shownMade); }, 60000); },
    hide() { on = false; clearTimeout(timer); },
    erase() { map = null; at = 0; saved = false; Names.hide(); localStorage.removeItem('bc.mc.names'); return localStorage.getItem('bc.mc.names') === null; },
  };
})();
function namesSheet(msg) {
  Names.hide(); shown = null;
  const n = Names.have, count = n + (n === 1 ? ' name' : ' names');
  layer(`<h3>${n ? 'Names on this iPad' : 'Names from your sheet'}</h3>
    ${n ? `<p><strong>${count} ${Names.saved ? 'saved on this iPad' : 'in memory'}</strong>, pasted ${new Date(Names.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. When your sheet changes, copy the Code and Name columns again and paste them here. The new list replaces this one.</p>` : '<p>In your school Google Sheet, select the Code and Name columns and copy them. Then paste them here.</p>'}
    <p>${Names.keeps ? 'You paste once. The names are saved on this iPad, in BoardCam only, until you erase them. They are never sent anywhere. New class does not erase them. Keep a passcode on this iPad.' : 'In a browser tab the names are not saved, so they are gone when you close it. In the BoardCam app you paste them once.'}</p>
    ${shownMade ? '<p class="samp">You were looking at a made-up class, so try it with the made-up sheet first.</p>' : ''}${msg ? `<p class="samp" role="alert">${esc(msg)}</p>` : ''}
    <textarea id="mcPaste" rows="${n ? 3 : 6}" placeholder="Paste here" aria-label="Codes and names" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></textarea>
    <div class="mtwo"><button class="btn primary" data-m="useNames">Use these names</button>${n ? '<button class="btn" data-m="erase">Erase names</button>' : ''}<button class="btn" data-m="help">Back</button></div>`);
}
const CLOSE = '<div class="mtwo"><button class="btn" data-m="shut">Close</button></div>';
const mirror = () => (Names.on ? '<strong>Names are showing.</strong> ' : '') + (B.isNative ? 'The board never gets this list. If you turn on plain screen mirroring, the class would see it.' : 'If you are mirroring your iPad screen, the class can see this list.');
function drawHelp(r, made) {
  shown = r; shownMade = made;
  const ids = a => `<div class="mids">${a.map(i => `<b>${esc(Names.of(i) || i)}</b>`).join('')}</div>`, o = own();
  const many = !made && Help.list && Help.list.length > 1, had = !made && r.had && r.had.length > 1;
  layer(`<h3>Who needs help</h3><p>From the ${esc(r.lesson)} ${esc(r.title)} check. ${r.finished} of ${r.students.length} finished.${made ? ' <span class="samp">Made-up class, to show how it works.</span>' : ''}</p><p>${mirror()}</p>
    <div class="mtwo">${Names.have ? `<button class="btn" data-m="names">${Names.on ? 'Hide names' : 'Show names for a minute'}</button><button class="btn" data-m="addNames">${Names.saved ? 'Names on this iPad' : 'Change names'}</button>` : '<button class="btn" data-m="addNames">Add names from your sheet</button>'}</div>
    ${many ? `<select id="mcPick" aria-label="Class">${Help.list.map(c => `<option value="${esc(c.id)}"${c.id === r.cls ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select>` : ''}
    ${had ? `<div class="mseg">${r.had.map(l => `<button data-m="hl:${esc(l)}" class="${l === r.lesson ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>` : ''}
    ${r.groups.filter(g => g.ids.length).map(g => `<div class="mgrp"><h4>${esc(g.what)}<span>${esc(g.book)} book row</span></h4>${ids(g.ids)}${g.key === 'with_you' && r.focus ? `<p>Most missed: problem ${r.focus.item}, ${esc(r.focus.name)}</p>` : ''}</div>`).join('')}
    ${r.waiting.length ? `<div class="mgrp"><h4>Not finished</h4>${ids(r.waiting)}</div>` : ''}
    ${r.common.map((m, i) => m.example ? `<div class="mgrp"><h4>Shared mistake<span>${m.count} students</span></h4><p>${esc(Help.plain(m.example.prompt))}</p><p>They wrote <strong>${esc(Help.plain(m.example.wrong))}</strong>. It should be <strong>${esc(Help.plain(m.example.right))}</strong>.</p>${ids(m.ids)}
      <button class="btn ${o && o.meta.mc === 'help:' + r.lesson + ':' + i ? 'on' : ''}" data-m="hb:${i}">${o && o.meta.mc === 'help:' + r.lesson + ':' + i ? 'On the board. Take it down' : 'Put this mistake on the board'}</button></div>` : '').join('')}
    <p>The board gets the problem and the mistake, with no names or codes.</p>
    <div class="mtwo"><button class="btn" data-m="shut">Hide this list</button>${made ? '' : '<button class="btn" data-m="out">Sign out</button>'}</div>`);
}
async function helpBoard(i) {
  Names.hide();   // no names on screen while something goes to the board
  const r = shown, e = r.common[i].example;
  await putUp('help:' + r.lesson + ':' + i, 'A mistake to fix', 'Fix the mistake', Help.COURSE, Help.plain(e.prompt) + '\nSomeone wrote: ' + Help.plain(e.wrong) + '\nWhat would you tell them?', '#7b3fa0');
  if (shown) drawHelp(r, shownMade);
  draw();
}

/* ------------------------------------------------------------------ drawing */
const layer = h => { $('#mcLayer').innerHTML = `<div class="msheet" data-m="shut"><div class="mcard" role="dialog" aria-modal="true">${h}</div></div>`; };
const shut = () => { Names.hide(); $('#mcLayer').textContent = ''; shown = null; shownMade = false; };
const seg = (name, label, list, cur) => `<div class="mseg" role="group" aria-label="${label}">${list.map(([v, t, x]) => `<button data-m="${name}:${v}" class="${String(v) === String(cur) ? 'on' : ''} ${x || ''}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;
let cards = [], shown = null, shownMade = false;   // shown: the help list on screen now; shownMade: it is the made-up class
function card(cls, i) {
  const x = cards[i] = dayOf(cls, st.day + 1), date = plus(st.week, st.day);
  if (!x) return `<article class="mcls"><h2>${cls}</h2><p style="margin:0;color:#a8a8a8">${st.busy ? 'Looking at your planner…' : 'Nothing planned for this day.'}</p></article>`;
  const open = isOpen(x), caps = open ? deckCaps() : [], cur = open ? lastSlide() : null, n = caps.indexOf(cur);
  const ph = open ? [...new Set(caps.map(c => c.meta && c.meta.ph).filter(p => PH[p]))] : x.plain && x.item ? ['launch', 'boards', 'notes', 'check'] : [];
  const o = own(), up = k => o && o.meta.mc === 'link:' + x.date + ':' + cls + ':' + k;
  const sub = open && n >= 0 ? 'On slide ' + (n + 1) + ' of ' + caps.length + (cur.meta && cur.meta.title ? ': ' + cur.meta.title : '') : x.sub;
  return `<article class="mcls"><h2>${cls}</h2>
    <div class="mles"><button class="mpic" data-m="open:${i}" ${x.item ? '' : 'disabled'} aria-label="Open the slides">${open && cur ? `<img src="${esc(cur.thumb)}" alt="">` : `<div class="mcov"><b>${say(date, { weekday: 'long' })}</b><i>${say(date, { month: 'long', day: 'numeric' })}</i><span>${esc(x.title)}</span>${window.PIY ? window.PIY.svg(+date.slice(5, 7)) : ''}</div>`}</button>
      <div><h3>${esc(x.title)}</h3><p>${esc(sub)}</p><div class="mtwo"><button class="btn primary" data-m="open:${i}" ${x.item ? '' : 'disabled'}>${open ? (n >= 0 ? 'Back to slide ' + (n + 1) : 'Back to slides') : x.item && x.item.id === 'none' ? 'Open the day' : 'Open slides'}</button>${x.id ? `<button class="btn" data-m="notes:${i}">Teacher notes</button>` : ''}</div>${x.item ? '' : '<p style="margin:8px 0 0">Opens once it is that week.</p>'}</div></div>
    ${ph.length ? `<div class="mjump" role="group" aria-label="Open the slides at">${ph.map(p => `<button data-m="ph:${i}:${p}" style="background:${PH[p][1]}">${PH[p][0]}</button>`).join('')}</div>` : ''}
    ${x.links.length ? `<h4>For students</h4><div class="mlk">${x.links.map((l, k) => `<div><span class="n">${esc(l.name === 'Jeopardy' ? 'Jeopardy game' : /^level /.test(l.name) ? 'Math World ' + l.name : l.name)}<small>${l.kind === 'class' ? 'You run this one' : KIND[l.kind]}</small></span><button class="plain" data-m="web:${i}:${k}">Open</button>${l.kind === 'class' ? '' : `<button data-m="link:${i}:${k}" class="${up(k) ? 'on' : ''}" aria-pressed="${!!up(k)}">${up(k) ? 'On the board' : 'Show on board'}</button>`}</div>`).join('')}</div>` : ''}
    ${cls === Help.COURSE ? `<button class="mhelp" data-m="help">${PEOPLE}<span><strong>Who needs help</strong><small>From the last practice check, by student code</small></span><em>Tap to show</em></button>` : ''}</article>`;
}
function draw() {
  if (!st.open) return;
  const list = st.view === 'both' ? CLASSES : [st.view], keep = $('#mcCols') ? $('#mcCols').scrollTop : 0;
  const now = thisWeek(), tb = document.querySelector('#toolbar'), svg = a => tb.querySelector(a + ' svg').outerHTML;
  const cur = B.current(), o = own();
  const empty = !st.sample && !st.busy && !CLASSES.some(c => DAYS.some((_, d) => dayOf(c, d + 1)));
  const warn = !st.sample && st.week === now && (Week.saved() || {}).warn;
  let note = '';
  if (st.sample) note = `<div class="mnote samp"><span>Sample week. The Math 6 days are from your January 4 lesson plan, and the Accelerated days are a guess.</span><button data-m="real">Back to my planner</button></div>`;
  else if (!Week.link()) note = `<div class="mnote"><span>Paste your courier link once to see your planner here. It is the same one This week uses.</span><button data-m="askLink">Paste the link</button><button data-m="sample">Show a sample week</button></div>`;
  else if (st.err) note = `<div class="mnote"><span>Could not reach your planner. ${st.plan ? 'This is the plan from ' + new Date(st.plan.at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + '.' : 'Check the Wi-Fi and try again.'}</span><button data-m="again">Try again</button></div>`;
  else if (empty) note = `<div class="mnote"><span>Nothing is planned for this week yet.</span><button data-m="sample">Show a sample week</button></div>`;
  else if (warn) note = `<div class="mnote"><span>${esc(warn)}</span></div>`;
  $('#mission').innerHTML = `<div class="mbar"><button class="tb primary" data-m="act:camera">${svg('[data-act="camera"]')}Camera</button><button class="tb" data-m="act:openPdf">${svg('[data-act="openPdf"]')}Slides</button><button class="tb" data-m="act:thisWeek">${svg('[data-act="thisWeek"]')}This week</button><span class="sep"></span><button class="tb on" data-m="hide">${svg('#mcBtn')}Mission Control</button><span class="spacer"></span><button class="tb" data-m="menu:menuTimer">${svg('[data-menu="menuTimer"]')}Timer</button><button class="tb" data-m="menu:menuMore">${svg('[data-menu="menuMore"]')}More</button></div>
    <div class="mhead"><h1>${say(plus(st.week, st.day), { weekday: 'long', month: 'long', day: 'numeric' })}</h1>
      <div class="mseg" role="group" aria-label="Week and day"><button data-m="week:-1" aria-label="Week before">‹</button>${DAYS.map((t, d) => `<button data-m="day:${d}" class="${d === st.day ? 'on' : ''} ${plus(st.week, d) === today() ? 'now' : ''}" aria-pressed="${d === st.day}">${t}</button>`).join('')}<button data-m="week:1" aria-label="Week after">›</button></div>
      ${seg('view', 'Classes shown', [['both', 'Both'], ...CLASSES.map(c => [c, c])], st.view)}</div>${note}
    <div id="mcCols" class="${list.length === 1 ? 'one' : ''}">${list.map(card).join('')}</div>
    <div id="mcOn"><button class="mpic" data-m="hide" aria-label="Go to the page on the board">${cur ? `<img src="${esc(cur.thumb)}" alt="">` : ''}</button><div class="n"><small>On the board now${B.isNative ? '' : ', with the BoardCam app'}</small>${cur ? esc((cur.meta && cur.meta.title) || (cur.kind === 'photo' ? 'A photo' : cur.kind === 'blank' ? 'A blank page' : 'Slide ' + (cur.page || ''))) : 'Nothing yet. The class sees a blank screen.'}</div><div id="mcClock"></div>${o && cur === o ? `<button class="btn" data-m="down">${lastSlide() ? 'Back to the slide' : 'Take it down'}</button>` : cur ? '<button class="btn" data-m="hide">Go to it</button>' : ''}</div>`;
  $('#mcCols').scrollTop = keep;
  clock();
}
function clock() { const c = $('#mcClock'), t = $('#timer'); if (c && st.open) c.textContent = t.hidden ? '' : t.textContent; }
setInterval(clock, 500);

function show() {
  if (!st.on) return;
  st.open = true; $('#mission').hidden = false;
  const now = thisWeek();
  if (!st.sample && !store.keepWeek) { const w = (new Date().getDay() + 6) % 7; st.week = now; st.day = w < 5 ? w : 0; }
  store.keepWeek = true;
  load();
}
function hide() { st.open = false; $('#mission').hidden = true; $('#mission').textContent = ''; shut(); }
function setOn(on) {
  st.on = on; store.set('on', on);
  document.body.classList.toggle('mc-on', on);
  $('#mcBtn').hidden = !on;
  $('#mcLabel').textContent = 'Mission Control: ' + (on ? 'on' : 'off');
  $('#mcSwitch').classList.toggle('on', on);
}
/* A student page, inside BoardCam. The review and Jeopardy pages share BoardCam's web address, so
 * they open in a sandbox with an address of its own: no page opened here can read BoardCam's
 * storage or screen. A sandboxed page cannot save its place, so Done only puts it away, and
 * opening the same one again brings it back as it was. */
function web(l) {
  const box = $('#mcPage'), mine = new URL(l.url).origin === location.origin || /\.github\.io$/.test(new URL(l.url).hostname);
  if (box.dataset.url !== l.url) {
    box.innerHTML = `<div id="mcWeb"><header><span>${esc(l.name)}</span>${B.isNative ? '' : `<a href="${esc(l.url)}" target="_blank" rel="noopener">Open in Safari</a>`}<button class="btn" data-m="webDone">Done</button></header><iframe src="${esc(l.url)}" title="${esc(l.name)}" ${mine ? 'sandbox="allow-scripts allow-forms allow-modals allow-popups"' : ''} allow="fullscreen; autoplay"></iframe></div>`;
    box.dataset.url = l.url;
  }
  box.hidden = false;
}
function webDone() {
  const box = $('#mcPage');
  box.hidden = true;
  if (!box.querySelector('iframe[sandbox]')) { box.textContent = ''; box.dataset.url = ''; }   // a game's sound must not play on
}
const DO = {
  hide, shut, webDone,
  act(a) { if (a === 'openPdf') hide(); if (a === 'camera') hide(); B.doAct(a); },
  menu(id, _, b) { B.openMenu(id, b); },
  day(d) { st.day = +d; draw(); },
  week(n) { st.sample = false; st.week = plus(st.week, 7 * n); load(); },
  view(v) { st.view = v; store.set('view', v); draw(); },
  sample() { st.sample = true; st.week = SAMPLE.week; st.day = 0; if (Week.link() && !Object.keys(lessons()).length) load(); else draw(); },
  real() { st.sample = false; st.week = thisWeek(); load(); },
  again: load, askLink() { Week.askLink(); },
  open(i) { openLesson(cards[i]); }, notes(i) { openLesson(cards[i], 'teacher'); }, ph(i, p) { openLesson(cards[i], p); },
  web(i, k) { web(cards[i].links[k]); },
  async link(i, k) { const x = cards[i], l = x.links[k]; await putUp('link:' + x.date + ':' + x.cls + ':' + k, l.name + ' link', KIND[l.kind], x.cls, l.name + '\n1.  Open your Today bookmark.\n2.  Tap ' + KIND[l.kind] + '.', '#0f7b6c'); draw(); },
  down() { takeDown(); draw(); },
  help() { shownMade ? drawHelp(Help.SAMPLE, true) : helpSheet(); }, madeUp() { drawHelp(Help.SAMPLE, true); }, hl(l) { helpSheet(null, l); }, hb: helpBoard,
  addNames() { namesSheet(); }, erase() { toast(Names.erase() ? 'Names erased from this iPad.' : 'Could not erase the names. Try again.', 2600); namesSheet(); },
  names() { Names.on ? Names.hide() : Names.show(); drawHelp(shown, shownMade); },
  useNames() { const box = $('#mcPaste'), text = box.value; box.value = ''; takeNames(text); },
  out() { Help.out(); shut(); },
};
function takeNames(text) {
  const bad = Names.read(text);
  if (bad) { namesSheet(bad); return; }
  try { navigator.clipboard.writeText('').catch(() => {}); } catch (_) {}   // do not leave the list on the clipboard
  toast(Names.have + (Names.have === 1 ? ' name' : ' names') + (Names.saved ? ' saved on this iPad.' : Names.keeps ? ' ready, but this iPad could not save them.' : ' ready.') + ' They stay hidden until you tap.', 3500);
  DO.help();
}
// a paste is read straight from the clipboard, so the names never show in the box
$('#mcLayer').addEventListener('paste', e => {
  if (e.target.id !== 'mcPaste') return;
  e.preventDefault();
  takeNames(e.clipboardData ? e.clipboardData.getData('text/plain') : '');
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-m]');
  if (!b || b.disabled || (b.classList.contains('msheet') && e.target !== b)) return;
  const [f, x, y] = b.dataset.m.split(':');
  DO[f](x, y, b);
});
$('#mcLayer').addEventListener('change', e => { if (e.target.id === 'mcPick') helpSheet(e.target.value); });
$('#mcLayer').addEventListener('submit', async e => {
  e.preventDefault();
  const mail = $('#mcMail').value.trim(), password = $('#mcPass').value;
  $('#mcPass').value = '';
  Help.err = '';
  try { await Help.auth('password', { email: mail, password }); } catch (x) { Help.err = x.message === 'login' ? 'That email and password did not work.' : 'Could not reach the practice app. Try again.'; }
  helpSheet();
});
$('#mcBtn').addEventListener('click', show);
$('#mcSwitch').addEventListener('click', () => {
  B.closeMenus(); setOn(!st.on);
  if (st.on) show(); else { hide(); toast('Mission Control is off. BoardCam is back to how it was.', 2600); }
});
$('#wkSave').addEventListener('click', () => { if (st.open) load(); });   // a link just pasted in
document.addEventListener('visibilitychange', () => {   // back after a while: fresh plan, and no list of codes left showing
  if (document.visibilityState === 'hidden') { if (shown) shut(); const box = $('#mcPaste'); if (box) box.value = ''; } else if (st.open && st.plan && Date.now() - st.plan.at > 600000) load();
});

setOn(st.on);
// it opens first, unless today's lesson is already open: then BoardCam goes straight back to that slide
B.ready.then(() => { const r = rec(); if (st.on && !(r && r.date === today() && deckCaps().length)) show(); });
})();
