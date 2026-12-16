/* Pi-y, the class mascot, with an outfit for each month.
   One file, used two ways: as inline SVG on the printed deck slides and drawn on a canvas
   in BoardCam (a copy of this file lives in the ipadapp repo; keep the two the same).
   Everything is drawn in a 200 × 200 box. A shape is [path, fill, stroke, stroke width]. */
(function (root) {
  const INK = "#1f2937", TEAL = "#0f7b6c";
  const dot = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const BODY = [
    ["M40 62q10-14 26-12h94", null, TEAL, 16],
    ["M80 56v78q0 22-18 26", null, TEAL, 16],
    ["M128 56v84q0 20 22 18", null, TEAL, 16],
  ];
  const FACE = [
    [dot(94, 84, 11), "#fff", INK, 4], [dot(116, 84, 11), "#fff", INK, 4],
    [dot(96, 86, 4.5), INK, null, 0], [dot(118, 86, 4.5), INK, null, 0],
    ["M96 106q9 8 18 0", null, INK, 4],
  ];
  const pom = (cx, cy) => [dot(cx, cy, 9), "#fff", INK, 3];
  /* over: drawn on top of the face; the rest sit between the body and the face */
  const OUTFITS = {
    1: { name: "puffy jacket and beanie", shapes: [   // January
      ["M62 112h84a8 8 0 0 1 8 8v30a8 8 0 0 1-8 8h-84a8 8 0 0 1-8-8v-30a8 8 0 0 1 8-8z", "#2563eb", INK, 4],
      ["M54 127h100M54 142h100M104 112v46", null, "#1e40af", 3],
      ["M70 44q34-62 68 0z", "#ef4444", INK, 4], ["M66 44h76", null, INK, 14], ["M66 44h76", null, "#fff", 9], pom(104, 10)] },
    2: { name: "a valentine", shapes: [               // February
      ["M168 108c-8-12-26-4-18 10l18 18l18-18c8-14-10-22-18-10z", "#e11d48", INK, 4]] },
    3: { name: "Pi Day party hat", shapes: [          // March
      ["M82 44l22-44l22 44z", "#f59e0b", INK, 4], ["M90 30l26 6M96 18l14 4", null, "#7b3fa0", 4], pom(104, 0)] },
    4: { name: "umbrella", shapes: [                  // April
      ["M36 40q68-66 136 0z", "#0ea5e9", INK, 4], ["M104 8v-10", null, INK, 4],
      ["M24 70l-4 10M184 78l-4 10M20 104l-4 10", null, "#0ea5e9", 4]] },
    5: { name: "a flower", shapes: [                  // May
      ["M132 42v-18", null, "#15803d", 4],
      [dot(132, 8, 7) + dot(144, 16, 7) + dot(140, 30, 7) + dot(124, 30, 7) + dot(120, 16, 7), "#ec4899", INK, 3],
      [dot(132, 20, 6), "#fbbf24", INK, 3]] },
    6: { name: "sunglasses", over: true, shapes: [    // June (also July and August)
      ["M80 76h26v12a8 8 0 0 1-8 8h-10a8 8 0 0 1-8-8zM104 76h26v12a8 8 0 0 1-8 8h-10a8 8 0 0 1-8-8z", "#111827", INK, 3],
      ["M84 81h8M110 81h8", null, "#9ca3af", 3], ["M96 110q9 8 18 0", null, INK, 4]] },
    9: { name: "an apple", shapes: [                  // September
      [dot(104, 24, 17), "#dc2626", INK, 4], ["M104 8q2-8 8-10", null, INK, 4], ["M112 2q10-4 14 4q-10 4-14-4z", "#16a34a", INK, 3]] },
    10: { name: "a pumpkin", shapes: [                // October
      ["M168 132c-22 0-22 34 0 34c22 0 22-34 0-34z", "#f97316", INK, 4], ["M168 132v34M158 136q-6 13 0 26M178 136q6 13 0 26", null, "#c2410c", 3],
      ["M168 132q0-8 6-10", null, "#15803d", 5]] },
    11: { name: "a scarf", over: true, shapes: [      // November
      ["M66 114h76v14h-76z", "#b45309", INK, 4], ["M126 128v26h14v-26", "#b45309", INK, 4],
      ["M80 114v14M94 114v14M108 114v14M122 114v14", null, "#fbbf24", 3]] },
    12: { name: "Santa hat", shapes: [                // December
      ["M70 42q14-46 66-30q14 6 18 22l-12 6q-6-18-30-14l-4 16z", "#dc2626", INK, 4],
      ["M64 44h82", null, INK, 16], ["M64 44h82", null, "#fff", 10], pom(152, 38)] },
  };
  OUTFITS[7] = OUTFITS[8] = OUTFITS[6];

  /* the shapes for a month (1–12), in drawing order; no month → plain Pi-y */
  function shapes(month) {
    const o = OUTFITS[month];
    if (!o) return BODY.concat(FACE);
    return o.over ? BODY.concat(FACE, o.shapes) : BODY.concat(o.shapes, FACE);
  }
  function svg(month, cls) {
    return `<svg class="${cls || "piy"}" viewBox="-10 -20 220 200" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      shapes(month).map(s => `<path d="${s[0]}" fill="${s[1] || "none"}"${s[2] ? ` stroke="${s[2]}" stroke-width="${s[3]}"` : ""}/>`).join("") + "</svg>";
  }
  /* canvas: the 200 box's top left corner at (ox, oy), scaled by k */
  function draw(x, ox, oy, k, month) {
    x.save();
    x.translate(ox, oy); x.scale(k, k);
    x.lineCap = "round"; x.lineJoin = "round";
    for (const s of shapes(month)) {
      const p = new Path2D(s[0]);
      if (s[1]) { x.fillStyle = s[1]; x.fill(p); }
      if (s[2]) { x.strokeStyle = s[2]; x.lineWidth = s[3]; x.stroke(p); }
    }
    x.restore();
  }
  /* short things Pi-y says on board-work slides */
  const CHEERS = [
    "Stuck? Take a look at another board.",
    "Explain it to your group before you write.",
    "Whoever has the marker writes what the others say.",
    "A wrong start is still a start. Try something.",
    "Can you show it a second way?",
    "Check: does your answer make sense?",
    "Pass the marker.",
    "Not sure? Ask your group before you ask me.",
  ];
  root.PIY = { svg, draw, shapes, OUTFITS, CHEERS };
})(typeof window !== "undefined" ? window : globalThis);
