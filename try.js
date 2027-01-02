/* A made-up class to click through: open BoardCam with ?try at the end of its address (in a browser tab).
 * 18 invented students answer by themselves, a little faster than real ones. Everything happens in this
 * page: no sign-in, no internet, nothing saved about anyone. mission.js loads this only for ?try. */
(() => {
'use strict';
const WHO = ['APE', 'BAT', 'COD', 'DOE', 'EEL', 'FOX', 'GNU', 'HEN', 'IBEX', 'JAY', 'KITE', 'LARK', 'MOLE', 'NEWT', 'OWL', 'PUG', 'RAM', 'SOW'];
// [name, prompt, choices, answer, common wrong answer, percent right, number line]
const SETS = {
  pod: [['Write an equation', 'A taxi ride costs $3 to start plus $2 for each mile. The ride cost $15. Write an equation for \\(m\\), the number of miles.', [], '\\(2m + 3 = 15\\)', '\\(3m + 2 = 15\\)', 61],
    ['Add integers', 'Find the value. \\[-7 + 12\\]', [], '\\(5\\)', '\\(-19\\)', 83], ['Percent of a number', 'What is 30% of 80?', [], '\\(24\\)', '\\(2.4\\)', 72],
    ['Combine like terms', 'Which expression is equal to \\(4x + 6 - x\\)?', ['\\(3x + 6\\)', '\\(10x - x\\)', '\\(4 + 6\\)', '\\(9x\\)'], '\\(3x + 6\\)', '\\(9x\\)', 44]],
  'cyu:5-0': [['Words into an expression', 'Which expression means "5 more than 3 times a number"? Let \\(n\\) be the number.', ['\\(3n + 5\\)', '\\(5n + 3\\)', '\\(3(n + 5)\\)', '\\(n + 15\\)'], '\\(3n + 5\\)', '\\(3(n + 5)\\)', 67],
    ['Negatives', 'Find the value. \\[2 - (-6)\\]', [], '\\(8\\)', '\\(-4\\)', 56], ['One-step equation', 'Solve the equation. \\[4k = -20\\]', [], '\\(k = -5\\)', '\\(k = 5\\)', 78], ['Multiply by a fraction', 'Find the value. \\[-\\frac{1}{4} \\cdot 12\\]', [], '\\(-3\\)', '\\(3\\)', 72],
    ['Multiply out parentheses', 'Which expression is equal to \\(-2(c - 7)\\)?', ['\\(-2c + 14\\)', '\\(-2c - 14\\)', '\\(-2c - 7\\)', '\\(2c - 14\\)'], '\\(-2c + 14\\)', '\\(-2c - 14\\)', 39],
    ['Words into an inequality', 'An elevator can hold at most 9 people. Let \\(p\\) be the number of people. Which inequality fits?', ['\\(p \\le 9\\)', '\\(p < 9\\)', '\\(p \\ge 9\\)', '\\(p > 9\\)'], '\\(p \\le 9\\)', '\\(p < 9\\)', 61],
    ['Graph an inequality', 'Graph the inequality on the number line. \\[x > 2\\]', [], 'open circle at \\(2\\), shaded to the right', 'closed circle at \\(2\\), shaded to the right', 50, { min: '-3', step: '1', ticks: 11 }], ['Like terms', 'Which expression is equal to \\(7m - 2 - 3m\\)?', ['\\(4m - 2\\)', '\\(2m\\)', '\\(10m - 2\\)', '\\(4m + 2\\)'], '\\(4m - 2\\)', '\\(2m\\)', 72]],
  'cyu:5-1': [['Groups plus an extra', 'A bike rental costs \\(\\$8\\) plus \\(\\$4\\) for each hour. Nia paid \\(\\$28\\). Write an equation for \\(h\\), the number of hours.', [], '\\(4h + 8 = 28\\)', '\\(8h + 4 = 28\\)', 72],
    ['Share, then change', 'Three cousins split some shells equally. Sam gave away 2 and has 9 left. Write an equation for \\(s\\), the number of shells.', [], '\\(\\frac{s}{3} - 2 = 9\\)', '\\(3s - 2 = 9\\)', 50], ['Every one or just once', 'Each of 5 gift bags gets the same number of pens and 2 stickers. There are 35 items in all. Write an equation for \\(p\\), the pens in one bag.', [], '\\(5(p + 2) = 35\\)', '\\(5p + 2 = 35\\)', 33],
    ['Which equation fits?', 'A phone plan costs \\(\\$10\\) plus \\(\\$5\\) for each gigabyte. The bill was \\(\\$40\\). Which equation fits?', ['\\(5g + 10 = 40\\)', '\\(10g + 5 = 40\\)', '\\(5(g + 10) = 40\\)', '\\(15g = 40\\)'], '\\(5g + 10 = 40\\)', '\\(10g + 5 = 40\\)', 83]],
};
const now = { version: 1, mode: 'home', lesson: '5-1', task: null, open: false, item: 1, shown: false }, runs = {};   // runs: seconds each task has been open
let prev = null, until = 0, since = Date.now();
const key = () => (now.task === 'pod' ? 'pod' : 'cyu:' + now.lesson), ran = k => (runs[k] || 0) + (now.open && now.mode === now.task && k === key() ? (Date.now() - since) / 1000 : 0);
function view() {
  const set = now.task ? SETS[key()] || [] : [], t = now.task ? ran(key()) : 0, v = { id: 'made-up', label: 'Made-up class', course: 'accel', on: true };
  const students = WHO.map((sid, s) => ({ sid, here: s < 17, practiced: 0, rows: set.map((p, k) => { if (s >= 17 || t < (k + 1) * (4 + s * 0.7) + (s > 14 ? 40 : 0)) return null; const ok = (s * 7 + k * 5) % 18 < p[5] * 0.18; return { level: ok ? 'got' : 'notyet', first: ok, wrote: ok ? p[3] : p[4], answer: p[3] }; }) }));
  for (const s of students) { s.done = s.rows.filter(Boolean).length; s.missed = s.rows.map((r, k) => (r && !r.first ? k + 1 : 0)).filter(Boolean); }
  const here = students.filter(s => s.here), finished = set.length ? here.filter(s => s.done === set.length).length : 0, ready = now.task === 'cyu' && now.lesson === '5-0';
  const problems = set.map((p, k) => { const r = here.map(s => s.rows[k]).filter(Boolean), miss = r.filter(x => !x.first).length; return { item: k + 1, name: p[0], n: r.length, pct: r.length ? Math.round(100 * (r.length - miss) / r.length) : null, common: miss ? { text: p[4], n: miss } : null, board: { prompt: p[1], choices: p[2], answer: p[3], line: p[6] || null } }; });
  const left = here.length - finished;
  return Object.assign(v, { now: Object.assign({}, now, { seconds: t, undo: prev && until > Date.now() ? { seconds: Math.ceil((until - Date.now()) / 1000), text: prev.open && !now.open ? `${ready ? 'Pre-skills check' : now.task === 'pod' ? 'POD' : 'CYU'} closed. ${left ? left + " students didn't finish." : 'Everyone finished.'}` : null } : null }),
    closed: { pod: false, cyu: false }, today: null, ready: ready ? { id: '5-0', title: 'Topic 5 pre-skills check', topic: '5' } : null, readies: [{ id: '5-0', topic: '5', before: '5-1', total: 8, state: runs['cyu:5-0'] ? 'closed' : 'new' }],
    total: set.length || 4, finished, here: here.map(s => s.sid), away: students.filter(s => !s.here).map(s => s.sid), students, problems,
    help: here.filter(s => s.missed.length > 1).map(s => ({ sid: s.sid, why: 'Missed ' + s.missed.join(' and '), hot: false })), groups: { you: [], fix: [], further: [] } });
}
function set(next) { if (now.task) runs[key()] = ran(key()); since = Date.now(); Object.assign(now, next); now.version++; }
const does = {
  class_list: () => ({ classes: [{ id: 'made-up', label: 'Made-up class', course: 'accel', on: true, lesson: '5-1', lessons: [{ id: '5-1', title: 'Write two-step equations', cyu: true }, { id: '5-2', title: 'Solve two-step equations', cyu: false }] }] }),
  class_live: view,
  class_press(b) { const was = Object.assign({}, now); if (b.mode !== now.mode) { set(b.mode === 'pod' || b.mode === 'cyu' ? { mode: b.mode, task: b.mode, lesson: b.lesson, open: true } : b.mode === 'eyes' ? { mode: 'eyes' } : { mode: b.mode, open: false, item: b.item || 1, shown: false }); prev = was; until = Date.now() + 15000; } return view(); },
  class_undo() { if (prev) set(prev); prev = null; return view(); },
  class_board(b) { now.item = b.item; now.shown = !!b.shown; return view(); },
  class_scores: () => ({ from: '2027-01-04', now: '2027-01-04', days: [], students: [] }), class_set: () => ({ on: true }),
};
window.BoardTry = {
  ask: body => new Promise((done, fail) => setTimeout(() => { try { done(JSON.parse(JSON.stringify(does[body.action](body)))); } catch (e) { fail(e); } }, 250)),
  // Nothing open yet: a few slides to stand in for the lesson.
  async deck(B) {
    if (B.S.captures.length) return;
    try { localStorage.setItem('bc.deckName', 'G7_L5-1_Deck.pdf'); localStorage.setItem('bc.deckId', 'try'); } catch (_) {}
    const c = document.createElement('canvas');
    for (const [ph, title, text, colour] of [['open', 'Today', 'Made-up class: nothing here is real', '#1f2937'], ['warm', 'Visual puzzle', "Today's puzzle goes here", '#a3325a'], ['launch', 'Launch', 'The launch goes here', '#7b3fa0'], ['boards', 'Slices', 'The slices go here', '#0f7b6c'], ['notes', 'Notes', 'The notes go here', '#b5610f'], ['check', 'Check 1 of 4', 'The paper CYU goes here', '#1e5fa8'], ['book', 'Book work', 'Book work goes here', '#475569']]) {
      B.drawTextSlide(c, title, 'Lesson 5-1', text, colour);
      await B.addPage(c, c.width, c.height, { kind: 'slide', maxEdge: B.SLIDE_EDGE, after: B.S.captures[B.S.captures.length - 1] || null, deck: 'try', meta: { ph, title } });
    }
    B.showInActive(B.S.captures[0]);
  },
};
})();
