// Pure offline ISO/IEC 18004 QR Code matrix & SVG generator (EC Level M, Byte mode, Versions 1-15).
// Used for Authenticator TOTP setup URIs (`otpauth://...`) so shared secrets never leave the device
// to third-party QR image services.

const ALIGNMENT_CENTERS = [
  [], // placeholder index 0
  [], // V1
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
];

// [eccPerBlock, group1Count, group1Data, group2Count, group2Data] for Error Correction Level M (00)
const EC_LEVEL_M = [
  null,
  [10, 1, 16, 0, 0],   // V1
  [16, 1, 28, 0, 0],   // V2
  [26, 1, 44, 0, 0],   // V3
  [18, 2, 32, 0, 0],   // V4
  [24, 2, 43, 0, 0],   // V5
  [16, 4, 27, 0, 0],   // V6
  [18, 4, 31, 0, 0],   // V7
  [22, 2, 38, 2, 39],  // V8
  [22, 3, 36, 2, 37],  // V9
  [26, 4, 43, 1, 44],  // V10
  [30, 1, 50, 4, 51],  // V11
  [22, 6, 36, 2, 37],  // V12
  [22, 8, 37, 1, 38],  // V13
  [24, 4, 40, 5, 41],  // V14
  [24, 5, 41, 5, 42],  // V15
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, eccCount) {
  const gen = rsGeneratorPoly(eccCount);
  const rem = new Uint8Array(eccCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[eccCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < eccCount; j += 1) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function utf8Bytes(text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    let cp = text.codePointAt(i);
    if (cp > 0xffff) i += 1;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return new Uint8Array(out);
}

function encodeDataCodewords(bytes, version) {
  const [eccLen, g1Count, g1Data, g2Count, g2Data] = EC_LEVEL_M[version];
  const totalDataCw = g1Count * g1Data + g2Count * g2Data;
  const capacityBits = totalDataCw * 8;
  const countBits = version < 10 ? 8 : 16;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, countBits);
  for (let i = 0; i < bytes.length; i += 1) pushBits(bytes[i], 8);

  if (bits.length > capacityBits) throw new Error('QR payload exceeds version capacity');

  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(totalDataCw);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let cw = 0;
    for (let b = 0; b < 8; b += 1) cw = (cw << 1) | bits[i * 8 + b];
    codewords[i] = cw;
  }
  const pad = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalDataCw; i += 1, p ^= 1) {
    codewords[i] = pad[p];
  }

  // Split blocks & compute ECC
  const dataBlocks = [];
  const eccBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1Count; i += 1) {
    const blk = codewords.slice(offset, offset + g1Data);
    dataBlocks.push(blk);
    eccBlocks.push(rsComputeEcc(blk, eccLen));
    offset += g1Data;
  }
  for (let i = 0; i < g2Count; i += 1) {
    const blk = codewords.slice(offset, offset + g2Data);
    dataBlocks.push(blk);
    eccBlocks.push(rsComputeEcc(blk, eccLen));
    offset += g2Data;
  }

  // Interleave
  const out = [];
  const maxData = Math.max(g1Data, g2Data || 0);
  for (let i = 0; i < maxData; i += 1) {
    for (const blk of dataBlocks) if (i < blk.length) out.push(blk[i]);
  }
  for (let i = 0; i < eccLen; i += 1) {
    for (const ecc of eccBlocks) out.push(ecc[i]);
  }
  return new Uint8Array(out);
}

function computeBchFormat(mask) {
  // Error correction M = 0b00
  const data = (0b00 << 3) | (mask & 0x7);
  let rem = data << 10;
  for (let i = 4; i >= 0; i -= 1) {
    if ((rem >>> (i + 10)) & 1) rem ^= 0b10100110111 << i;
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function computeVersionBits(version) {
  let rem = version << 12;
  for (let i = 5; i >= 0; i -= 1) {
    if ((rem >>> (i + 12)) & 1) rem ^= 0b1111100100101 << i;
  }
  return (version << 12) | rem;
}

function createFunctionGrid(version) {
  const size = 4 * version + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

  const setFn = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark ? 1 : 0;
    isFunction[y][x] = 1;
  };

  // Finders + separators
  const drawFinder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && y >= 0 && x < size && y < size) {
          setFn(x, y, dist !== 2 && dist !== 4 ? 1 : 0);
        }
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Alignments
  const centers = ALIGNMENT_CENTERS[version];
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      const cx = centers[i];
      const cy = centers[j];
      const nearTopLeft = i === 0 && j === 0;
      const nearTopRight = i === centers.length - 1 && j === 0;
      const nearBottomLeft = i === 0 && j === centers.length - 1;
      if (nearTopLeft || nearTopRight || nearBottomLeft) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1 ? 1 : 0);
        }
      }
    }
  }

  // Timing
  for (let i = 8; i < size - 8; i += 1) {
    if (!isFunction[6][i]) setFn(i, 6, i % 2 === 0 ? 1 : 0);
    if (!isFunction[i][6]) setFn(6, i, i % 2 === 0 ? 1 : 0);
  }

  // Dark module
  setFn(8, size - 8, 1);

  // Format reserve
  for (let i = 0; i < 9; i += 1) {
    if (!isFunction[8][i]) setFn(i, 8, 0);
    if (!isFunction[i][8]) setFn(8, i, 0);
  }
  for (let i = 0; i < 8; i += 1) {
    if (!isFunction[8][size - 1 - i]) setFn(size - 1 - i, 8, 0);
    if (i < 7 && !isFunction[size - 1 - i][8]) setFn(8, size - 1 - i, 0);
  }

  // Version bits
  if (version >= 7) {
    const bits = computeVersionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const bit = (bits >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFn(b, a, bit);
      setFn(a, b, bit);
    }
  }

  return { size, modules, isFunction };
}

function drawFormatBits(modules, size, mask) {
  const format = computeBchFormat(mask);
  for (let i = 0; i < 15; i += 1) {
    const bit = (format >>> i) & 1;
    // Left vertical / right horizontal
    if (i < 6) modules[i][8] = bit;
    else if (i < 8) modules[i + 1][8] = bit;
    else modules[size - 15 + i][8] = bit;

    if (i < 8) modules[8][size - 1 - i] = bit;
    else if (i === 8) modules[8][7] = bit;
    else modules[8][14 - i] = bit;
  }
}

function applyMask(modules, isFunction, size, mask) {
  const fn = [
    (x, y) => (x + y) % 2 === 0,
    (_x, y) => y % 2 === 0,
    (x, _y) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ][mask];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!isFunction[y][x] && fn(x, y)) modules[y][x] ^= 1;
    }
  }
}

function penaltyScore(modules, size) {
  let score = 0;
  // Rule 1: adjacent modules in row/column
  for (let y = 0; y < size; y += 1) {
    let runColor = modules[y][0];
    let runLen = 1;
    let runColorCol = modules[0][y];
    let runLenCol = 1;
    for (let x = 1; x < size; x += 1) {
      if (modules[y][x] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = modules[y][x];
        runLen = 1;
      }
      if (modules[x][y] === runColorCol) {
        runLenCol += 1;
        if (runLenCol === 5) score += 3;
        else if (runLenCol > 5) score += 1;
      } else {
        runColorCol = modules[x][y];
        runLenCol = 1;
      }
    }
  }
  // Rule 2: 2x2 blocks
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const c = modules[y][x];
      if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += 3;
    }
  }
  // Rule 3: 1:1:3:1:1 finder-like patterns
  const matchFinder = (line, idx) =>
    line[idx] === 1 && line[idx + 1] === 0 && line[idx + 2] === 1 && line[idx + 3] === 1 && line[idx + 4] === 1 && line[idx + 5] === 0 && line[idx + 6] === 1;
  const colLine = new Uint8Array(size);
  for (let y = 0; y < size; y += 1) {
    const row = modules[y];
    for (let x = 0; x <= size - 11; x += 1) {
      if ((matchFinder(row, x) && row[x + 7] === 0 && row[x + 8] === 0 && row[x + 9] === 0 && row[x + 10] === 0)
        || (row[x] === 0 && row[x + 1] === 0 && row[x + 2] === 0 && row[x + 3] === 0 && matchFinder(row, x + 4))) {
        score += 40;
      }
    }
    for (let k = 0; k < size; k += 1) colLine[k] = modules[k][y];
    for (let x = 0; x <= size - 11; x += 1) {
      if ((matchFinder(colLine, x) && colLine[x + 7] === 0 && colLine[x + 8] === 0 && colLine[x + 9] === 0 && colLine[x + 10] === 0)
        || (colLine[x] === 0 && colLine[x + 1] === 0 && colLine[x + 2] === 0 && colLine[x + 3] === 0 && matchFinder(colLine, x + 4))) {
        score += 40;
      }
    }
  }
  // Rule 4: dark proportion
  let dark = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) dark += modules[y][x];
  }
  const pct = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

function placeDataBits(modules, isFunction, size, codewords) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const y = upward ? size - 1 - vert : vert;
      for (let colOffset = 0; colOffset < 2; colOffset += 1) {
        const x = right - colOffset;
        if (!isFunction[y][x]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx += 1;
          }
          modules[y][x] = bit;
        }
      }
    }
    upward = !upward;
  }
}

export function generateQrMatrix(text) {
  const bytes = utf8Bytes(String(text || ''));
  let chosenVersion = -1;
  for (let v = 1; v <= 15; v += 1) {
    const [, g1c, g1d, g2c, g2d] = EC_LEVEL_M[v];
    const dataBits = (g1c * g1d + g2c * g2d) * 8;
    const headerBits = 4 + (v < 10 ? 8 : 16);
    if (headerBits + bytes.length * 8 <= dataBits) {
      chosenVersion = v;
      break;
    }
  }
  if (chosenVersion < 1) throw new Error('ข้อมูลยาวเกินขีดจำกัดของ QR Code');

  const codewords = encodeDataCodewords(bytes, chosenVersion);
  const { size, modules, isFunction } = createFunctionGrid(chosenVersion);
  placeDataBits(modules, isFunction, size, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    applyMask(modules, isFunction, size, mask);
    drawFormatBits(modules, size, mask);
    const s = penaltyScore(modules, size);
    if (s < bestScore) {
      bestScore = s;
      bestMask = mask;
    }
    applyMask(modules, isFunction, size, mask);
  }
  applyMask(modules, isFunction, size, bestMask);
  drawFormatBits(modules, size, bestMask);

  const matrix = [];
  for (let y = 0; y < size; y += 1) {
    const row = [];
    for (let x = 0; x < size; x += 1) row.push(modules[y][x] === 1);
    matrix.push(row);
  }
  return { version: chosenVersion, size, matrix };
}

export function generateQrSvgPath(text) {
  const { size, matrix } = generateQrMatrix(text);
  const parts = [];
  for (let y = 0; y < size; y += 1) {
    let runStart = -1;
    for (let x = 0; x <= size; x += 1) {
      const dark = x < size && matrix[y][x];
      if (dark && runStart < 0) runStart = x;
      else if (!dark && runStart >= 0) {
        parts.push(`M${runStart},${y}h${x - runStart}v1h${-(x - runStart)}z`);
        runStart = -1;
      }
    }
  }
  return { size, quietSize: size + 8, path: parts.join('') };
}
