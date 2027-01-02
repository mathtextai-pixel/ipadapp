/* A lesson's own start slides: POD, CYU and a topic's pre-skills check (see mission.js).
 *
 * The page kept on the iPad is a plain title. What changes during class (who is signed in, how many
 * finished, each problem's count) is painted over it here, on the iPad and on the board alike, from
 * the few numbers in `now`. They are counts only: no student, code or answer is ever in them.
 *
 * now: { pod: { state, here, done, total, items: [n, ...] }, 'cyu:5-1': ... }
 *   state: 'ready' (not started), 'open', 'paused' or 'closed'
 */
(() => {
'use strict';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', W = 2400, H = 1350, M = 110;
const LOOK = {
  pod: { bar: 'Problem of the Day', title: 'Problem of the Day', colour: '#7b3fa0', soft: '#efe3f6' },
  cyu: { bar: 'Check Your Understanding', title: 'Check Your Understanding', colour: '#1e63c4', soft: '#e1ebf9' },
  ready: { bar: 'Pre-skills check', title: 'Pre-skills check', colour: '#0f7b6c', soft: '#dcf0ec' },
};
const text = (x, t, px, y, size, weight, colour, align) => { x.font = `${weight} ${size}px ${FONT}`; x.fillStyle = colour; x.textAlign = align || 'left'; x.fillText(t, px, y); x.textAlign = 'left'; };
const box = (x, px, y, w, h, r, fill) => { x.fillStyle = fill; x.beginPath(); x.roundRect(px, y, w, h, Math.min(r, h / 2, Math.max(0, w) / 2)); x.fill(); };
const s = (n, one, many) => (n === 1 ? one : many);

function frame(x, run, pill) {
  const k = LOOK[run.kind];
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.fillStyle = k.colour; x.fillRect(0, 0, W, 130);
  text(x, k.bar.toUpperCase(), M, 84, 54, 700, '#fff');
  if (pill) { box(x, W - M - 400, 28, 400, 76, 38, '#fff'); text(x, pill, W - M - 200, 82, 44, 700, '#16181d', 'center'); } else if (run.sub) text(x, run.sub, W - M, 82, 44, 400, '#fff', 'right');
  return k;
}
// The title: before it starts, and when nothing is known about the class.
function title(x, run, now) {
  const k = frame(x, run), n = (now && now.total) || run.total || 4;
  text(x, k.title, M, 470, run.kind === 'cyu' ? 156 : 190, 800, '#16181d');
  text(x, `${n} problems, on your own`, M + 6, 610, 92, 600, k.colour);
  text(x, 'Open the practice app and sign in with your animal and your PIN.', M + 6, 760, 72, 400, '#3d4450');
  if (now && now.here) { box(x, M, 1010, 760, 150, 75, k.soft); text(x, `${now.here} signed in`, M + 380, 1112, 80, 700, '#16181d', 'center'); }
}
function progress(x, run, now) {
  const paused = now.state === 'paused', closed = now.state === 'closed', k = frame(x, run, closed || paused ? 'Eyes up here' : 'On your own');
  const left = 800;
  text(x, String(now.done), M, 560, 340, 800, '#16181d');
  text(x, `of ${now.here} finished`, M + 10, 680, 84, 600, '#3d4450');
  const say = closed ? ["Time's up.", "Let's go over it."] : paused ? ['Paused.', 'Your work is saved.'] : ['Finished? Your own', 'practice opens next.'];
  text(x, say[0], M + 10, 1000, 68, 700, k.colour); text(x, say[1], M + 10, 1085, 68, closed ? 700 : 400, closed ? k.colour : '#3d4450');
  // one bar for each problem: how many have an answer in
  const n = now.items.length, top = 210, room = H - top - 90, step = Math.min(250, room / Math.max(1, n)), from = top + (room - step * n) / 2, size = Math.min(72, step * 0.5), thick = Math.min(92, step * 0.56), px = M + left + 90, wide = W - M - px;
  const name = n > 9 ? 400 : 380;
  now.items.forEach((c, i) => {
    const mid = from + step * (i + 0.5), all = now.here > 0 && c >= now.here, len = wide - name - 150;
    text(x, `Problem ${i + 1}`, px, mid + size * 0.35, size, 700, '#16181d');
    box(x, px + name, mid - thick / 2, len, thick, 24, k.soft);
    if (c > 0) box(x, px + name, mid - thick / 2, Math.max(thick * 0.6, len * Math.min(1, c / Math.max(1, now.here))), thick, 24, all ? '#2c7a4b' : k.colour);
    text(x, String(c), W - M, mid + size * 0.38, size * 1.1, 800, '#16181d', 'right');
  });
}

window.RunSlide = {
  now: {},
  // the page as it is kept: nothing in it can go out of date
  base(canvas, run) { canvas.width = W; canvas.height = H; title(canvas.getContext('2d'), run, null); },
  paint(x, w, h, run) {
    const now = this.now[run.key];
    if (!now) return;
    x.save();
    x.scale(w / W, h / H);
    if (now.state === 'ready') title(x, run, now); else progress(x, run, now);
    x.restore();
  },
};
})();
