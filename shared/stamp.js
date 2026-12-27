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
export function readStamp(sample, width, height) {
  const g = stampGeometry(width, height);
  if (g.cell < 4) return null;
  const rows = [[], []];
  for (let r = 0; r < 2; r++) {
    const cy = Math.floor(r * g.row + g.row / 2);
    for (let c = 0; c < CELLS; c++) {
      const cx = Math.floor(c * g.cell + g.cell / 2);
      const v = (sample(cx - 1, cy) + sample(cx + 1, cy) + sample(cx, cy - 1) + sample(cx, cy + 1)) / 4;
      rows[r].push(v >= 126 ? 1 : 0);
    }
  }
  const [a, b] = rows;
  if (a.slice(0, 4).join("") !== SYNC_A.join("") || b.slice(0, 4).join("") !== SYNC_B.join("")) return null;
  const ts = a.slice(4, 36);
  const payloadB = b.slice(4, 36);
  if (check4(ts).join("") !== a.slice(36, 40).join("")) return null;
  if (check4(payloadB).join("") !== b.slice(36, 40).join("")) return null;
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
