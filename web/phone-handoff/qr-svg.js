// Minimal ISO/IEC 18004 QR Code SVG generator (Byte mode, ECC Level M, Versions 1 to 10).
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
(function (root) {
  'use strict';

  // [totalCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignCenters]
  const VERSIONS = [
    null,
    [26, 10, 1, 16, 0, 0, []],
    [44, 16, 1, 28, 0, 0, [6, 18]],
    [70, 26, 1, 44, 0, 0, [6, 22]],
    [100, 18, 2, 32, 0, 0, [6, 26]],
    [134, 24, 2, 43, 0, 0, [6, 30]],
    [172, 16, 4, 27, 0, 0, [6, 34]],
    [196, 18, 4, 31, 0, 0, [6, 22, 38]],
    [242, 22, 2, 38, 2, 39, [6, 24, 42]],
    [292, 22, 3, 36, 2, 37, [6, 26, 46]],
    [346, 26, 4, 43, 1, 44, [6, 28, 50]],
  ];

  // GF(256) with primitive polynomial 0x11d.
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = x;
    EXP[i + 255] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  const gfMul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const buf = new Uint8Array(data.length + ecLen);
    buf.set(data);
    for (let i = 0; i < data.length; i++) {
      const factor = buf[i];
      if (!factor) continue;
      for (let j = 0; j < gen.length; j++) buf[i + j] ^= gfMul(gen[j], factor);
    }
    return buf.slice(data.length);
  }

  function pickVersion(byteLen) {
    for (let v = 1; v < VERSIONS.length; v++) {
      const [, , g1b, g1d, g2b, g2d] = VERSIONS[v];
      const dataBytes = g1b * g1d + g2b * g2d;
      const countBits = v <= 9 ? 8 : 16;
      if (4 + countBits + byteLen * 8 <= dataBytes * 8) return v;
    }
    throw new Error('QR payload too large for Versions 1 to 10 (ECC M)');
  }

  function encodeBits(bytes, version) {
    const [, ecPerBlock, g1b, g1d, g2b, g2d] = VERSIONS[version];
    const dataBytes = g1b * g1d + g2b * g2d;
    const countBits = version <= 9 ? 8 : 16;
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };

    push(0b0100, 4); // Byte mode.
    push(bytes.length, countBits);
    for (const b of bytes) push(b, 8);

    const maxBits = dataBytes * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);

    const data = new Uint8Array(dataBytes);
    for (let i = 0; i < bits.length / 8; i++) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i * 8 + j];
      data[i] = byte;
    }
    const pads = [0xec, 0x11];
    for (let i = bits.length / 8, p = 0; i < dataBytes; i++, p++) data[i] = pads[p & 1];

    const blocks = [];
    const eccs = [];
    let offset = 0;
    for (let i = 0; i < g1b; i++, offset += g1d) {
      const b = data.slice(offset, offset + g1d);
      blocks.push(b);
      eccs.push(rsRemainder(b, ecPerBlock));
    }
    for (let i = 0; i < g2b; i++, offset += g2d) {
      const b = data.slice(offset, offset + g2d);
      blocks.push(b);
      eccs.push(rsRemainder(b, ecPerBlock));
    }

    const out = [];
    const maxData = Math.max(g1d, g2d);
    for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
    for (let i = 0; i < ecPerBlock; i++) for (const e of eccs) out.push(e[i]);
    return out;
  }

  function bchFormat(mask) {
    // ECC M = 00.
    const data = mask & 0b111;
    let rem = data << 10;
    for (let i = 4; i >= 0; i--) if ((rem >>> (i + 10)) & 1) rem ^= 0x537 << i;
    return ((data << 10) | rem) ^ 0x5412;
  }

  function bchVersion(version) {
    let rem = version << 12;
    for (let i = 5; i >= 0; i--) if ((rem >>> (i + 12)) & 1) rem ^= 0x1f25 << i;
    return (version << 12) | rem;
  }

  function makeMatrix(version, codewords) {
    const size = 17 + version * 4;
    const mod = Array.from({ length: size }, () => new Int8Array(size));
    const fixed = Array.from({ length: size }, () => new Uint8Array(size));
    const setFixed = (x, y, v) => {
      if (x >= 0 && y >= 0 && x < size && y < size) { mod[y][x] = v ? 1 : 0; fixed[y][x] = 1; }
    };

    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          setFixed(cx + dx, cy + dy, d === 0 || d === 1 || d === 3);
        }
      }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);

    // Timing patterns.
    for (let i = 8; i < size - 8; i++) {
      setFixed(i, 6, (i & 1) === 0);
      setFixed(6, i, (i & 1) === 0);
    }

    // Alignment patterns.
    const centers = VERSIONS[version][6];
    for (const cy of centers) {
      for (const cx of centers) {
        if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            setFixed(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }

    // Dark module and reserved format areas.
    setFixed(8, size - 8, true);
    for (let i = 0; i <= 8; i++) {
      if (!fixed[8][i]) setFixed(i, 8, false);
      if (!fixed[i][8]) setFixed(8, i, false);
    }
    for (let i = 0; i < 8; i++) setFixed(size - 1 - i, 8, false);
    for (let i = 0; i < 7; i++) setFixed(8, size - 1 - i, false);

    // Version info for versions >= 7.
    if (version >= 7) {
      const vb = bchVersion(version);
      for (let i = 0; i < 18; i++) {
        const bit = ((vb >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFixed(a, b, bit);
        setFixed(b, a, bit);
      }
    }

    // Place data bits in zig-zag columns.
    const totalBits = codewords.length * 8;
    let bitIdx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const up = (((size - 1 - right) >> 1) & 1) === 0;
      for (let step = 0; step < size; step++) {
        const y = up ? size - 1 - step : step;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          if (fixed[y][x]) continue;
          const bit = bitIdx < totalBits ? ((codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1) : 0;
          mod[y][x] = bit;
          bitIdx++;
        }
      }
    }

    // Select lowest-penalty mask.
    const maskFn = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];

    function applyFormat(grid, mask) {
      const fb = bchFormat(mask);
      const put = (x, y, idx) => { grid[y][x] = (fb >>> idx) & 1; };
      for (let i = 0; i <= 5; i++) put(8, i, i);
      put(8, 7, 6); put(8, 8, 7); put(7, 8, 8);
      for (let i = 9; i < 15; i++) put(14 - i, 8, i);
      for (let i = 0; i < 8; i++) put(size - 1 - i, 8, i);
      for (let i = 8; i < 15; i++) put(8, size - 15 + i, i);
      grid[size - 8][8] = 1;
    }

    function penalty(grid) {
      let score = 0;
      const runScore = arr => {
        let s = 0; let run = 1;
        for (let i = 1; i < arr.length; i++) {
          if (arr[i] === arr[i - 1]) run++;
          else { if (run >= 5) s += run - 2; run = 1; }
        }
        if (run >= 5) s += run - 2;
        return s;
      };
      for (let y = 0; y < size; y++) score += runScore(grid[y]);
      for (let x = 0; x < size; x++) {
        const col = new Int8Array(size);
        for (let y = 0; y < size; y++) col[y] = grid[y][x];
        score += runScore(col);
      }
      for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
          const v = grid[y][x];
          if (v === grid[y][x + 1] && v === grid[y + 1][x] && v === grid[y + 1][x + 1]) score += 3;
        }
      }
      return score;
    }

    let bestGrid = null;
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      const grid = mod.map(row => Int8Array.from(row));
      const fn = maskFn[m];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!fixed[y][x] && fn(x, y)) grid[y][x] ^= 1;
        }
      }
      applyFormat(grid, m);
      const sc = penalty(grid);
      if (sc < bestScore) { bestScore = sc; bestGrid = grid; }
    }
    return bestGrid;
  }

  function encodeMatrix(text) {
    const bytes = new TextEncoder().encode(String(text));
    const version = pickVersion(bytes.length);
    return { version, size: 17 + version * 4, modules: makeMatrix(version, encodeBits(bytes, version)) };
  }

  function toSvg(text, opts = {}) {
    const { size, modules } = encodeMatrix(text);
    const margin = Number.isInteger(opts.margin) ? opts.margin : 4;
    const total = size + margin * 2;
    const fg = opts.fg || '#111111';
    const bg = opts.bg || '#ffffff';
    const parts = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (modules[y][x]) parts.push(`M${x + margin},${y + margin}h1v1h-1z`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${parts.join('')}" fill="${fg}"/></svg>`;
  }

  root.WipQrSvg = { encodeMatrix, toSvg };
})(typeof window !== 'undefined' ? window : globalThis);
