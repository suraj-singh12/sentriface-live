// Measurement stamp round trip, including the 32-bit wall-clock unwrap.
import test from "node:test";
import assert from "node:assert/strict";
import { readStamp, writeStamp, unwrapWallMs, stampGeometry } from "../../shared/stamp.js";

for (const [w, h] of [[640, 360], [1280, 720], [1920, 1080]]) {
  test(`stamp survives a round trip at ${w}x${h}`, () => {
    const luma = new Uint8Array(w * h).fill(90);
    const wall = 1798271514259;
    writeStamp(luma, w, w, h, wall, 123456, 3);
    const r = readStamp((x, y) => luma[y * w + x], w, h);
    assert.deepEqual(r, { wallMs32: wall % 2 ** 32, frame: 123456, camera: 3 });
    assert.equal(unwrapWallMs(r.wallMs32, wall + 40), wall);
  });
}

test('stamp tolerates encoding noise but rejects corrupted bits', () => {
  const [w, h] = [1280, 720];
  const luma = new Uint8Array(w * h).fill(90);
  writeStamp(luma, w, w, h, 1_000_000, 42, 1);
  const noisy = (x, y) => Math.max(0, Math.min(255, luma[y * w + x] + ((x * 7 + y * 13) % 41) - 20));
  assert.equal(readStamp(noisy, w, h).frame, 42);
  const g = stampGeometry(w, h);
  // Flip one timestamp cell.
  for (let y = 0; y < g.row; y++) luma.fill(luma[y * w + 10 * g.cell + 1] > 128 ? 16 : 235, y * w + 10 * g.cell, y * w + 11 * g.cell);
  assert.equal(readStamp((x, y) => luma[y * w + x], w, h), null);
});

test('unwrap chooses the value nearest to now across the 32-bit boundary', () => {
  const span = 2 ** 32;
  const now = 5 * span + 10;
  assert.equal(unwrapWallMs(span - 5, now), 5 * span - 5);
  assert.equal(unwrapWallMs(20, now), 5 * span + 20);
});
