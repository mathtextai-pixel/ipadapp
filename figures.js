// Draws figures from the specs the problem generators make. Returns SVG text.
// Loaded as a plain script in the page (window.Figures) and imported by scripts/build-review.mjs.
// BoardCam has a copy of this file (figures.js in ipadapp), so the board shows the same pictures.
// Change it here, copy it there, and raise CACHE in its sw.js. tests/boardcam.test.mjs compares the two.
(function (root) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const COLORS = {
    var: { fill: '#dbeafe', stroke: '#1d4ed8' },
    const: { fill: '#fef3c7', stroke: '#b45309' },
  };

  // spec: { type:'tape', cells:[{t, k:'var'|'const', g?}], total, grouped?, equal?, alt }
  function tapeSvg(spec) {
    const H = 46, top = 8, gap = spec.grouped ? 10 : 0;
    const natural = (c) => Math.max(c.k === 'var' ? 64 : 76, 22 + String(c.t).length * 11);
    const width = (c) => (spec.equal ? Math.max(...spec.cells.map(natural)) : natural(c)); // equal: a bar cut into equal boxes
    let x = 10;
    const parts = [];
    spec.cells.forEach((c, i) => {
      if (i > 0 && spec.grouped && c.g !== spec.cells[i - 1].g) x += gap;
      const w = width(c);
      const col = COLORS[c.k] || COLORS.const;
      const italic = c.k === 'var' ? ' font-style="italic"' : '';
      parts.push(
        `<rect x="${x}" y="${top}" width="${w}" height="${H}" fill="${col.fill}" stroke="${col.stroke}" stroke-width="2"/>` +
        `<text x="${x + w / 2}" y="${top + H / 2 + 7}" text-anchor="middle" font-size="20"${italic}>${esc(c.t)}</text>`);
      x += w;
    });
    const left = 10, right = x, by = top + H + 10, mid = (left + right) / 2;
    parts.push(
      `<path d="M${left} ${by} v8 H${right} v-8" fill="none" stroke="#374151" stroke-width="2"/>` +
      `<text x="${mid}" y="${by + 30}" text-anchor="middle" font-size="20">${esc(spec.total)}</text>`);
    const W = right + 10, total = by + 40;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${total}" width="${W}" height="${total}" role="img" aria-label="${esc(spec.alt || 'Tape diagram')}" font-family="system-ui, Arial, sans-serif" fill="#111827">${parts.join('')}</svg>`;
  }

  // ---------- number lines ----------

  // "3", "-5" or "9/2" plus k steps, as [top, bottom] in lowest terms.
  function onLine(line, k) {
    const part = (t) => { const [a, b] = String(t).split('/').map(Number); return [a, b || 1]; };
    const [a, b] = part(line.min), [c, d] = part(line.step);
    let top = a * d + k * c * b, bottom = b * d;
    let x = Math.abs(top), y = bottom;
    while (y) [x, y] = [y, x % y];
    top /= x || 1; bottom /= x || 1;
    return [top, bottom];
  }
  const tickValue = (line, k) => { const [t, b] = onLine(line, k); return b === 1 ? String(t) : `${t}/${b}`; };

  // state: { at: tick number or null, circle: 'open'|'closed', side: 'left'|'right'|null }
  function lineSvg(line, state, kind) {
    const W = 640, H = 96, pad = 34, y = 46;
    const gap = (W - 2 * pad) / (line.ticks - 1);
    const X = (k) => pad + k * gap;
    const color = kind === 'right' ? '#17592a' : '#2f4ea1';
    const out = [];
    out.push(`<path d="M10 ${y} H${W - 10}" stroke="#1f2430" stroke-width="2.5"/>`,
      `<path d="M18 ${y - 7} L8 ${y} L18 ${y + 7} M${W - 18} ${y - 7} L${W - 8} ${y} L${W - 18} ${y + 7}" fill="none" stroke="#1f2430" stroke-width="2.5"/>`);
    for (let k = 0; k < line.ticks; k++) {
      const [t, b] = onLine(line, k);
      const whole = b === 1;
      out.push(`<path d="M${X(k)} ${y - (whole ? 10 : 6)} V${y + (whole ? 10 : 6)}" stroke="#1f2430" stroke-width="${whole ? 2 : 1.5}"/>`);
      if (whole) out.push(`<text x="${X(k)}" y="${y + 34}" text-anchor="middle" font-size="19">${String(t).replace('-', '\u2212')}</text>`);
    }
    if (state && state.at != null) {
      const x = X(state.at);
      if (state.side) {
        const end = state.side === 'left' ? 12 : W - 12, d = state.side === 'left' ? 1 : -1;
        out.push(`<path d="M${x} ${y} H${end}" stroke="${color}" stroke-width="8" stroke-linecap="butt"/>`,
          `<path d="M${end + 12 * d} ${y - 12} L${end - 6 * d} ${y} L${end + 12 * d} ${y + 12} Z" fill="${color}"/>`);
      }
      out.push(`<circle cx="${x}" cy="${y}" r="10" fill="${state.circle === 'closed' ? color : '#fff'}" stroke="${state.circle ? color : '#7a8299'}" stroke-width="4"${state.circle ? '' : ' stroke-dasharray="5 4"'}/>`);
    }
    const label = !state || state.at == null ? 'Number line, nothing on it yet'
      : `Number line, ${state.circle ? `${state.circle} circle` : 'circle, not open or closed yet,'} at ${tickValue(line, state.at)}${state.side ? `, shaded to the ${state.side}` : ', not shaded yet'}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}" font-family="system-ui, Arial, sans-serif" fill="#111827">${out.join('')}</svg>`;
  }

  // "closed|left|-5" back into a state for lineSvg.
  function lineState(line, answer) {
    const [circle, side, at] = answer.split('|');
    for (let k = 0; k < line.ticks; k++) if (tickValue(line, k) === at) return { at: k, circle, side };
    return { at: null, circle, side };
  }

  // spec: { type:'table', rows:[[name, value, value...], ...], alt }   (used by the POD)
  function tableSvg(spec) {
    const H = 42, name = Math.max(56, ...spec.rows.map((r) => 28 + String(r[0]).length * 9.6));
    const cell = Math.max(58, ...spec.rows.flatMap((r) => r.slice(1).map((v) => 28 + String(v).length * 11)));
    const W = name + cell * (spec.rows[0].length - 1), out = [];
    spec.rows.forEach((r, j) => r.forEach((v, i) => {
      const x = i ? name + (i - 1) * cell : 0, w = i ? cell : name, letter = !i && /^[a-z]$/.test(v);
      out.push(`<rect x="${x + 1}" y="${j * H + 1}" width="${w}" height="${H}" fill="${i ? '#fff' : '#e8ecf7'}" stroke="#9aa3b8" stroke-width="1.5"/>`,
        `<text x="${x + 1 + w / 2}" y="${j * H + 28}" text-anchor="middle" font-size="${i || letter ? 20 : 17}"${letter ? ' font-style="italic"' : ''}${i ? '' : ' font-weight="600"'}>${esc(String(v).replace('-', '\u2212'))}</text>`);
    }));
    const h = H * spec.rows.length + 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W + 2} ${h}" width="${W + 2}" height="${h}" role="img" aria-label="${esc(spec.alt || 'Table')}" font-family="system-ui, Arial, sans-serif" fill="#111827">${out.join('')}</svg>`;
  }

  // spec: { type:'plot', xmax, ymax, ystep, every, points, xname, yname, xlabel, ylabel, alt }
  // Axes from 0, a grid line for every step, and a number on every line or every other one.
  function plotSvg(spec) {
    const left = spec.ylabel ? 74 : 52, top = 34, w = 380, h = 290, right = spec.xlabel ? 26 : 46, bottom = spec.xlabel ? 66 : 44;
    const W = left + w + right, H = top + h + bottom, X = (x) => left + (x / spec.xmax) * w, Y = (y) => top + h - (y / spec.ymax) * h, r = (n) => Math.round(n * 10) / 10;
    const out = [], grid = '#cdd4e2', ink = '#1f2430';
    for (let x = 0; x <= spec.xmax; x++) {
      if (x) out.push(`<path d="M${r(X(x))} ${top} V${top + h}" stroke="${grid}" stroke-width="1.5"/>`);
      out.push(`<text x="${r(X(x))}" y="${top + h + 23}" text-anchor="middle" font-size="17">${x}</text>`);
    }
    for (let k = 0; k * spec.ystep <= spec.ymax; k++) {
      const y = k * spec.ystep;
      if (k) out.push(`<path d="M${left} ${r(Y(y))} H${left + w}" stroke="${grid}" stroke-width="1.5"/>`);
      if (k % (spec.every || 1) === 0 && k) out.push(`<text x="${left - 9}" y="${r(Y(y) + 6)}" text-anchor="end" font-size="17">${y}</text>`);
    }
    out.push(`<path d="M${left} ${top - 12} V${top + h} H${left + w + 14}" fill="none" stroke="${ink}" stroke-width="2.5"/>`,
      `<path d="M${left - 6} ${top - 6} L${left} ${top - 16} L${left + 6} ${top - 6} M${left + w + 8} ${top + h - 6} L${left + w + 18} ${top + h} L${left + w + 8} ${top + h + 6}" fill="none" stroke="${ink}" stroke-width="2.5"/>`);
    if (spec.xlabel) out.push(`<text x="${left + w / 2}" y="${H - 12}" text-anchor="middle" font-size="18" font-weight="600">${esc(spec.xlabel)}</text>`);
    else out.push(`<text x="${left + w + 26}" y="${top + h + 6}" font-size="20" font-style="italic">${esc(spec.xname)}</text>`);
    if (spec.ylabel) out.push(`<text transform="translate(20 ${top + h / 2}) rotate(-90)" text-anchor="middle" font-size="18" font-weight="600">${esc(spec.ylabel)}</text>`);
    else out.push(`<text x="${left + 12}" y="${top - 12}" font-size="20" font-style="italic">${esc(spec.yname)}</text>`);
    out.push(`<path d="M${spec.points.map(([x, y]) => `${r(X(x))} ${r(Y(y))}`).join(' L')}" fill="none" stroke="#2f4ea1" stroke-width="3"/>`,
      ...spec.points.map(([x, y]) => `<circle cx="${r(X(x))}" cy="${r(Y(y))}" r="6" fill="#2f4ea1"/>`));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(spec.alt || 'Graph')}" font-family="system-ui, Arial, sans-serif" fill="#111827">${out.join('')}</svg>`;
  }

  function figureSvg(spec) {
    if (!spec) return '';
    if (spec.type === 'tape') return tapeSvg(spec);
    if (spec.type === 'table') return tableSvg(spec);
    if (spec.type === 'plot') return plotSvg(spec);
    if (spec.type === 'numberline') return lineSvg(spec.line, spec.state); // spec: { type:'numberline', line, state, alt }
    return '';
  }

  root.Figures = { tapeSvg, lineSvg, lineState, tickValue, figureSvg };
})(typeof window !== 'undefined' ? window : globalThis);
