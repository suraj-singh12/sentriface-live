// Pixel-coded measurement stamp shared by the synthetic generator and the renderer.
//
// Two rows of 40 luma cells at the top of every synthetic frame carry:
//   row A: sync 1010 · 32-bit wall-clock milliseconds (mod 2^32) · 4-bit check
//   row B: sync 0110 · 24-bit frame counter · 8-bit camera number · 4-bit check
// Cells are black (Y=16) or white (Y=235) so they survive lossy encoding.
// The renderer samples the cell centres to measure source-to-render latency
// and frame gaps without any side channel. Synthetic content only.

export const CELLS = 40;
const SYNC_A = [1, 0, 1, 0];
const SYNC_B = [0, 1, 1, 0];
export const Y_BLACK = 16;
export const Y_WHITE = 235;

export function stampGeometry(width, height) {
  const cell = Math.floor(width / CELLS);
  const row = Math.max(8, Math.round(height / 45) & ~1);
  return { cell, row, height: row * 2, width: cell * CELLS };
}

function check4(bits) {
  let value = 0;
  for (let i = 0; i < bits.length; i += 4) {
    let nibble = 0;
    for (let j = 0; j < 4; j++) nibble = (nibble << 1) | (bits[i + j] || 0);
    value ^= nibble;
  }
  // Rotate so that an all-zero payload does not produce an all-zero check.
  return [(value >> 3) & 1, (value >> 2) & 1 ^ 1, (value >> 1) & 1, value & 1 ^ 1];
}

function toBits(value, count) {
  const out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = Math.floor(value / 2 ** (count - 1 - i)) % 2;
  return out;
}

function fromBits(bits) {
  let value = 0;
  for (const bit of bits) value = value * 2 + bit;
  return value;
}

export function encodeRows(wallMs, frame, camera) {
  const ts = toBits(Math.floor(wallMs) % 2 ** 32, 32);
  const fc = toBits(frame % 2 ** 24, 24);
  const cam = toBits(camera & 0xff, 8);
  return [
    [...SYNC_A, ...ts, ...check4(ts)],
    [...SYNC_B, ...fc, ...cam, ...check4([...fc, ...cam])],
  ];
}

// Write both rows into an 8-bit luma plane (stride = width).
export function writeStamp(luma, stride, width, height, wallMs, frame, camera) {
  const g = stampGeometry(width, height);
  const rows = encodeRows(wallMs, frame, camera);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < CELLS; c++) {
      const value = rows[r][c] ? Y_WHITE : Y_BLACK;
      for (let y = r * g.row; y < (r + 1) * g.row; y++) {
        luma.fill(value, y * stride + c * g.cell, y * stride + (c + 1) * g.cell);
      }
    }
    // Right-hand remainder stays black so it never reads as a bit.
    for (let y = r * g.row; y < (r + 1) * g.row; y++) luma.fill(Y_BLACK, y * stride + g.width, y * stride + width);
  }
  return g;
}

// Read the rows back. sample(x, y) returns 0..255 luminance at a pixel.
// Each cell is read as the median of a 3 × 3 grid over its central half, and the
// black/white threshold comes from the sync cells of the same frame, so encoder
// ringing, limited/full range differences and chroma bleed do not flip bits.
// diag (optional) counts why a stamp could not be read: small, contrast, sync, check.
export function readStamp(sample, width, height, diag = null) {
  const miss = (why) => { if (diag) diag[why] = (diag[why] || 0) + 1; return null; };
  const g = stampGeometry(width, height);
  if (g.cell < 4) return miss("small");
  const cellValue = (r, c) => {
    const values = [];
    for (const fy of [0.3, 0.5, 0.7]) {
      for (const fx of [0.3, 0.5, 0.7]) values.push(sample(Math.floor(c * g.cell + g.cell * fx), Math.floor(r * g.row + g.row * fy)));
    }
    values.sort((x, y) => x - y);
    return values[4];
  };
  const raw = [[], []];
  for (let r = 0; r < 2; r++) for (let c = 0; c < CELLS; c++) raw[r].push(cellValue(r, c));
  // Sync cells: row A 1010, row B 0110. Average the known whites and blacks.
  const whites = [raw[0][0], raw[0][2], raw[1][1], raw[1][2]];
  const blacks = [raw[0][1], raw[0][3], raw[1][0], raw[1][3]];
  const white = whites.reduce((a, v) => a + v, 0) / 4;
  const black = blacks.reduce((a, v) => a + v, 0) / 4;
  if (white - black < 60) return miss("contrast");
  const threshold = (white + black) / 2;
  const [a, b] = raw.map((row) => row.map((v) => (v >= threshold ? 1 : 0)));
  if (a.slice(0, 4).join("") !== SYNC_A.join("") || b.slice(0, 4).join("") !== SYNC_B.join("")) return miss("sync");
  const ts = a.slice(4, 36);
  const payloadB = b.slice(4, 36);
  if (check4(ts).join("") !== a.slice(36, 40).join("")) return miss("check");
  if (check4(payloadB).join("") !== b.slice(36, 40).join("")) return miss("check");
  return { wallMs32: fromBits(ts), frame: fromBits(payloadB.slice(0, 24)), camera: fromBits(payloadB.slice(24, 32)) };
}

// Reconstruct full wall-clock milliseconds from the 32-bit value nearest to now.
export function unwrapWallMs(wallMs32, nowMs) {
  const span = 2 ** 32;
  const base = nowMs - (nowMs % span);
  let best = base + wallMs32;
  for (const candidate of [best - span, best + span]) {
    if (Math.abs(candidate - nowMs) < Math.abs(best - nowMs)) best = candidate;
  }
  return best;
}
