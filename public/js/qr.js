// Minimal QR code generator: byte mode, error correction L, versions 1–6 (up to 134 bytes).
// Enough for profile links. No dependencies. window.QR.svg(text) -> SVG string.
(function () {
  const EXP = new Array(512); const LOG = new Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function generator(n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const ng = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); }
      g = ng;
    }
    return g;
  }
  function remainder(data, n) {
    const g = generator(n); const res = new Array(n).fill(0);
    for (const d of data) {
      const f = d ^ res.shift(); res.push(0);
      if (f) for (let i = 0; i < n; i++) res[i] ^= mul(g[i + 1], f);
    }
    return res;
  }

  // ECC level L: total data codewords, EC codewords per block, number of blocks
  const VER = [null, { d: 19, e: 7, b: 1 }, { d: 34, e: 10, b: 1 }, { d: 55, e: 15, b: 1 }, { d: 80, e: 20, b: 1 }, { d: 108, e: 26, b: 1 }, { d: 136, e: 18, b: 2 }];
  const ALIGN = [null, null, 18, 22, 26, 30, 34];

  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let v = 1; while (v <= 6 && bytes.length > VER[v].d - 2) v++;
    if (v > 6) throw new Error('QR text too long');
    const { d, e, b } = VER[v];
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(4, 4); push(bytes.length, 8); bytes.forEach((c) => push(c, 8));
    push(0, Math.min(4, d * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; data.length < d; pad ^= 0xec ^ 0x11) data.push(pad);
    // split into blocks, add EC, interleave
    const per = d / b; const blocks = []; const ecs = [];
    for (let i = 0; i < b; i++) { const blk = data.slice(i * per, (i + 1) * per); blocks.push(blk); ecs.push(remainder(blk, e)); }
    const out = [];
    for (let i = 0; i < per; i++) blocks.forEach((blk) => out.push(blk[i]));
    for (let i = 0; i < e; i++) ecs.forEach((ec) => out.push(ec[i]));
    return { v, codewords: out };
  }

  function build(text) {
    const { v, codewords } = encode(text);
    const size = 17 + 4 * v;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFn = (px, py, val) => { if (px >= 0 && px < size && py >= 0 && py < size) { mod[py][px] = val; fn[py][px] = true; } };

    for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const dist = Math.max(Math.abs(dx), Math.abs(dy)); setFn(cx + dx, cy + dy, dist !== 2 && dist !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (ALIGN[v]) { const c = ALIGN[v]; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }

    const formatBits = (mask) => {
      const dat = (1 << 3) | mask; // ECC L = 01
      let rem = dat; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      return ((dat << 10) | rem) ^ 0x5412;
    };
    const drawFormat = (mask) => {
      const bits = formatBits(mask); const bit = (i) => ((bits >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
      setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
      setFn(8, size - 8, true);
    };
    drawFormat(0);

    // place data
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const px = right - j; const upward = ((right + 1) & 2) === 0; const py = upward ? size - 1 - vert : vert;
          if (!fn[py][px] && k < codewords.length * 8) { mod[py][px] = ((codewords[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0; k++; }
        }
      }
    }

    const MASKS = [
      (a, c) => (a + c) % 2 === 0, (a, c) => c % 2 === 0, (a) => a % 3 === 0, (a, c) => (a + c) % 3 === 0,
      (a, c) => (Math.floor(a / 3) + Math.floor(c / 2)) % 2 === 0, (a, c) => ((a * c) % 2) + ((a * c) % 3) === 0,
      (a, c) => (((a * c) % 2) + ((a * c) % 3)) % 2 === 0, (a, c) => (((a + c) % 2) + ((a * c) % 3)) % 2 === 0,
    ];
    const applyMask = (m) => { for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) if (!fn[py][px] && MASKS[m](px, py)) mod[py][px] = !mod[py][px]; };

    const penalty = () => {
      let p = 0;
      const line = (get) => {
        for (let a = 0; a < size; a++) {
          let run = 1;
          for (let c = 1; c < size; c++) {
            if (get(a, c) === get(a, c - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
          }
          // finder-like 1011101 with 4 light on a side
          for (let c = 0; c + 11 <= size; c++) {
            const s = []; for (let t = 0; t < 11; t++) s.push(get(a, c + t) ? 1 : 0);
            const str = s.join('');
            if (str === '10111010000' || str === '00001011101') p += 40;
          }
        }
      };
      line((r, c) => mod[r][c]); line((c, r) => mod[r][c]);
      for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) { const col = mod[r][c]; if (col === mod[r][c + 1] && col === mod[r + 1][c] && col === mod[r + 1][c + 1]) p += 3; }
      let dark = 0; mod.forEach((row) => row.forEach((m) => { if (m) dark++; }));
      p += (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1) * 10;
      return p;
    };
    let best = 0; let bestP = Infinity;
    for (let m = 0; m < 8; m++) { applyMask(m); drawFormat(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } applyMask(m); }
    applyMask(best); drawFormat(best);
    return mod;
  }

  function svg(text, { quiet = 2, dark = '#16202e', light = '#ffffff' } = {}) {
    const m = build(text); const n = m.length + quiet * 2; let d = '';
    m.forEach((row, y) => row.forEach((on, xx) => { if (on) d += `M${xx + quiet} ${y + quiet}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${n}" height="${n}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }
  const api = { build, svg };
  if (typeof module !== 'undefined') module.exports = api; else window.QR = api;
})();
