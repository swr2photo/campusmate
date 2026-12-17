// Pure-JS ISO/IEC 18004 QR Code matrix generator (EC Level M, Byte mode, Versions 1-15)
// plus shared CampusMate exclusive QR helpers for React Native screens.

const EC_M_DATA_CODEWORDS = [
  0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216, 254, 290, 334, 365, 415,
];

const EC_M_BLOCKS = [
  null,
  [{ count: 1, data: 16, ec: 10 }],
  [{ count: 1, data: 28, ec: 16 }],
  [{ count: 1, data: 44, ec: 26 }],
  [{ count: 2, data: 32, ec: 18 }],
  [{ count: 2, data: 43, ec: 24 }],
  [{ count: 4, data: 27, ec: 16 }],
  [{ count: 4, data: 31, ec: 18 }],
  [{ count: 2, data: 38, ec: 22 }, { count: 2, data: 39, ec: 22 }],
  [{ count: 3, data: 36, ec: 22 }, { count: 2, data: 37, ec: 22 }],
  [{ count: 4, data: 43, ec: 26 }, { count: 1, data: 44, ec: 26 }],
  [{ count: 1, data: 50, ec: 30 }, { count: 4, data: 51, ec: 30 }],
  [{ count: 6, data: 36, ec: 22 }, { count: 2, data: 37, ec: 22 }],
  [{ count: 8, data: 37, ec: 22 }, { count: 1, data: 38, ec: 22 }],
  [{ count: 4, data: 40, ec: 24 }, { count: 5, data: 41, ec: 24 }],
  [{ count: 5, data: 41, ec: 24 }, { count: 5, data: 42, ec: 24 }],
];

const ALIGNMENT_POSITIONS = [
  [],
  [],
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
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function utf8Bytes(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
        i += 1;
      }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function encodeDataCodewords(bytes, version) {
  const totalDataCw = EC_M_DATA_CODEWORDS[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, version >= 10 ? 16 : 8);
  for (let i = 0; i < bytes.length; i += 1) pushBits(bytes[i], 8);
  const capacityBits = totalDataCw * 8;
  if (bits.length > capacityBits) throw new Error('QR payload exceeds capacity');
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let padIndex = 0;
  while (bits.length < capacityBits) {
    pushBits(padBytes[padIndex % 2], 8);
    padIndex += 1;
  }
  const dataCw = new Uint8Array(totalDataCw);
  for (let i = 0; i < totalDataCw; i += 1) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) val = (val << 1) | bits[i * 8 + b];
    dataCw[i] = val;
  }

  const spec = EC_M_BLOCKS[version];
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const group of spec) {
    for (let b = 0; b < group.count; b += 1) {
      const slice = dataCw.slice(offset, offset + group.data);
      offset += group.data;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, group.ec));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const ecLen = ecBlocks[0].length;
  const interleaved = [];
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) if (i < blk.length) interleaved.push(blk[i]);
  }
  for (let i = 0; i < ecLen; i += 1) {
    for (const blk of ecBlocks) interleaved.push(blk[i]);
  }
  return new Uint8Array(interleaved);
}

function computeFormatBits(mask) {
  const ecBits = 0b00; // EC Level M
  const data = (ecBits << 3) | mask;
  let rem = data << 10;
  const gen = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= gen << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function computeVersionBits(version) {
  let rem = version << 12;
  const gen = 0b1111100100101;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >> i) & 1) rem ^= gen << (i - 12);
  }
  return (version << 12) | rem;
}

function createFunctionGrid(version) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunction = Array.from({ length: size }, () => new Uint8Array(size));
  const setFunc = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark ? 1 : 0;
    isFunction[y][x] = 1;
  };
  const drawFinder = (ox, oy) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const xx = ox + dx;
        const yy = oy + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const inOuter = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const onRing = dx === 0 || dx === 6 || dy === 0 || dy === 6;
        const inCenter = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        setFunc(xx, yy, inOuter && (onRing || inCenter));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  for (let i = 8; i < size - 8; i += 1) {
    setFunc(i, 6, i % 2 === 0);
    setFunc(6, i, i % 2 === 0);
  }

  const alignPos = ALIGNMENT_POSITIONS[version];
  for (const ay of alignPos) {
    for (const ax of alignPos) {
      if ((ax <= 8 && ay <= 8) || (ax >= size - 8 && ay <= 8) || (ax <= 8 && ay >= size - 8)) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const onBorder = Math.abs(dx) === 2 || Math.abs(dy) === 2;
          setFunc(ax + dx, ay + dy, onBorder || (dx === 0 && dy === 0));
        }
      }
    }
  }

  setFunc(8, size - 8, true);
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(size - 1 - i, 8, false);
    if (i < 7) setFunc(8, size - 1 - i, false);
  }
  if (version >= 7) {
    const bits = computeVersionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((bits >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }
  return { size, modules, isFunction };
}

function writeFormatInfo(modules, size, mask) {
  const bits = computeFormatBits(mask);
  for (let i = 0; i < 15; i += 1) {
    const bit = (bits >> i) & 1;
    if (i < 6) modules[8][i] = bit;
    else if (i < 8) modules[8][i + 1] = bit;
    else modules[8][size - 15 + i] = bit;
    if (i < 8) modules[size - 1 - i][8] = bit;
    else if (i < 9) modules[15 - i][8] = bit;
    else modules[14 - i][8] = bit;
  }
}

function placeDataBits(modules, isFunction, size, codewords) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const y = upward ? size - 1 - step : step;
      for (let colOffset = 0; colOffset < 2; colOffset += 1) {
        const x = right - colOffset;
        if (!isFunction[y][x]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx += 1;
          }
          modules[y][x] = bit;
        }
      }
    }
    upward = !upward;
  }
}

const MASK_FNS = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function applyMask(modules, isFunction, size, mask) {
  const fn = MASK_FNS[mask];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!isFunction[y][x] && fn(x, y)) modules[y][x] ^= 1;
    }
  }
}

function penaltyScore(modules, size) {
  let score = 0;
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
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const sum =
        modules[y][x] + modules[y][x + 1] + modules[y + 1][x] + modules[y + 1][x + 1];
      if (sum === 0 || sum === 4) score += 3;
    }
  }
  const hasFinderLike = (line) => {
    let matches = 0;
    for (let i = 0; i <= size - 11; i += 1) {
      const a =
        line[i] === 1 &&
        line[i + 1] === 0 &&
        line[i + 2] === 1 &&
        line[i + 3] === 1 &&
        line[i + 4] === 1 &&
        line[i + 5] === 0 &&
        line[i + 6] === 1 &&
        line[i + 7] === 0 &&
        line[i + 8] === 0 &&
        line[i + 9] === 0 &&
        line[i + 10] === 0;
      const b =
        line[i] === 0 &&
        line[i + 1] === 0 &&
        line[i + 2] === 0 &&
        line[i + 3] === 0 &&
        line[i + 4] === 1 &&
        line[i + 5] === 0 &&
        line[i + 6] === 1 &&
        line[i + 7] === 1 &&
        line[i + 8] === 1 &&
        line[i + 9] === 0 &&
        line[i + 10] === 1;
      if (a || b) matches += 1;
    }
    return matches * 40;
  };
  for (let r = 0; r < size; r += 1) {
    score += hasFinderLike(modules[r]);
    const col = new Uint8Array(size);
    for (let y = 0; y < size; y += 1) col[y] = modules[y][r];
    score += hasFinderLike(col);
  }
  let dark = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) dark += modules[y][x];
  }
  const ratio = (dark * 100) / (size * size);
  const k = Math.floor(Math.abs(ratio - 50) / 5);
  return score + k * 10;
}

export function generateQrMatrix(text) {
  const bytes = utf8Bytes(text);
  let chosenVersion = -1;
  for (let v = 1; v <= 15; v += 1) {
    const headerBits = 4 + (v >= 10 ? 16 : 8);
    if (headerBits + bytes.length * 8 <= EC_M_DATA_CODEWORDS[v] * 8) {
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
  let bestMatrix = modules;
  for (let m = 0; m < 8; m += 1) {
    const clone = modules.map((row) => new Uint8Array(row));
    applyMask(clone, isFunction, size, m);
    writeFormatInfo(clone, size, m);
    const s = penaltyScore(clone, size);
    if (s < bestScore) {
      bestScore = s;
      bestMask = m;
      bestMatrix = clone;
    }
  }
  return {
    size,
    matrix: bestMatrix,
    version: chosenVersion,
    mask: bestMask,
  };
}

const DEFAULT_CAMPUS_WEB_ORIGIN = 'https://getcampusmate.app';
const MANUAL_CODE_REGEX = /^[A-Za-z0-9_-]{4,36}$/;

function isTrustedCampusUrl(raw) {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower.startsWith('campusmate://')) return true;
  if (!lower.startsWith('https://') && !lower.startsWith('http://')) return false;
  const afterProto = lower.replace(/^https?:\/\//, '');
  const host = (afterProto.split('/')[0] || '').split(':')[0];
  return (
    host === 'getcampusmate.app' ||
    host.endsWith('.getcampusmate.app') ||
    host === 'campusmate.app' ||
    host === 'campusmate-7f1ab.web.app' ||
    host === 'campusmate-7f1ab.firebaseapp.com' ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

export function extractCampusQrCandidate(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, value: '', reason: 'กรุณาสแกน QR Code หรือกรอกโค้ด' };
  }
  if (trimmed.startsWith('CMQR1.')) {
    const parts = trimmed.split('.');
    if (parts.length === 3 && parts[1].length >= 8 && parts[2].length >= 16) {
      return { valid: true, value: trimmed };
    }
    return { valid: false, value: trimmed, reason: 'รูปแบบ QR Code ของ CampusMate ไม่สมบูรณ์' };
  }
  const qIndex = trimmed.indexOf('?');
  if (qIndex >= 0) {
    const query = trimmed.slice(qIndex + 1).split('#')[0] || '';
    const trustedHost = isTrustedCampusUrl(trimmed);
    for (const pair of query.split('&')) {
      const eq = pair.indexOf('=');
      if (eq < 0) continue;
      const key = pair.slice(0, eq).trim();
      if (!['d', 'qr', 'promo', 'cmqr', 'ref'].includes(key)) continue;
      let val = pair.slice(eq + 1);
      try {
        val = decodeURIComponent(val.replace(/\+/g, ' ')).trim();
      } catch {
        val = val.trim();
      }
      if (val.startsWith('CMQR1.')) {
        const parts = val.split('.');
        if (parts.length === 3 && parts[1].length >= 8 && parts[2].length >= 16) {
          return { valid: true, value: val };
        }
      }
      if (trustedHost && MANUAL_CODE_REGEX.test(val)) {
        return { valid: true, value: val.toUpperCase() };
      }
    }
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('promptpay') ||
    trimmed.includes('://') ||
    trimmed.includes('\n') ||
    trimmed.length > 48
  ) {
    return {
      valid: false,
      value: trimmed,
      reason: 'QR Code นี้ไม่ใช่คิวอาร์โค้ดพิเศษของ CampusMate',
    };
  }
  const code = trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 4 || code.length > 36) {
    return { valid: false, value: trimmed, reason: 'รหัสโปรโมชั่นต้องยาว 4-36 ตัวอักษร' };
  }
  return { valid: true, value: code };
}

export function buildCampusShareLink(qrPayload, origin = DEFAULT_CAMPUS_WEB_ORIGIN) {
  const checked = extractCampusQrCandidate(qrPayload);
  const token = checked.valid ? checked.value : String(qrPayload || '').trim();
  const baseOrigin = String(origin || DEFAULT_CAMPUS_WEB_ORIGIN).trim().replace(/\/+$/, '') || DEFAULT_CAMPUS_WEB_ORIGIN;
  return `${baseOrigin}/promo?promo=${encodeURIComponent(token)}`;
}

export function buildCampusQrScanValue(qrPayload, origin = DEFAULT_CAMPUS_WEB_ORIGIN) {
  const checked = extractCampusQrCandidate(qrPayload);
  const token = checked.valid ? checked.value : String(qrPayload || '').trim();
  if (!token) return '';
  const url = buildCampusShareLink(token, origin);
  return url.length <= 390 ? url : token;
}

export function formatRemainingPlusWindow(activeUntilMs, nowMs = Date.now()) {
  const diffMs = activeUntilMs - nowMs;
  if (diffMs <= 0) return 'หมดอายุแล้ว';
  const totalHours = Math.ceil(diffMs / 3_600_000);
  if (totalHours < 24) return `เหลือ ${totalHours} ชั่วโมง`;
  const days = Math.floor(diffMs / 86_400_000);
  const remHours = Math.floor((diffMs % 86_400_000) / 3_600_000);
  return remHours > 0 ? `เหลือ ${days} วัน ${remHours} ชม.` : `เหลือ ${days} วัน`;
}

export function formatThaiDateTime(ms) {
  return new Date(ms).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
