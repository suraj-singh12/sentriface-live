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

// Regression (R-13): a painted frame whose stamp cannot be read is a stamp miss,
// never a dropped frame. Gaps are source frames that were never painted.
test("unreadable stamps are counted as misses, not as dropped frames", async () => {
  globalThis.requestAnimationFrame ??= () => 0;
  const { TileDecoder } = await import("../../app/renderer/src/media/tile-decoder.js");
  const ctx = { fillRect() {}, drawImage() {} };
  const d = new TileDecoder({ canvas: { getContext: () => ctx, width: 2, height: 2 }, cameraId: "cam1" });
  const read = (frame) => ({ wallMs32: 1000, frame, camera: 1 });
  d.recordStamp(read(10), 2000, 1);
  d.recordStamp(null, 2000, 2); // painted, stamp unreadable
  d.recordStamp(null, 2000, 3);
  d.recordStamp(read(13), 2000, 4); // counter advanced by 3, three frames painted
  assert.equal(d.stats.gaps, 0);
  assert.equal(d.stats.stampMisses, 2);
  d.recordStamp(read(16), 2000, 5); // two source frames never painted
  assert.equal(d.stats.gaps, 2);
  d.recordStamp(read(2), 2000, 6); // replay fixture looped: no gap inferred
  assert.equal(d.stats.gaps, 2);
});

test("unreadable stamps record why they could not be read", async () => {
  const { readStamp, writeStamp } = await import("../../shared/stamp.js");
  const W = 640; const H = 360;
  const luma = new Uint8Array(W * H).fill(16);
  writeStamp(luma, W, W, H, 1_700_000_000_000, 5, 2);
  const diag = {};
  assert.ok(readStamp((x, y) => (luma[y * W + x] - 16) * 255 / 219, W, H, diag), "intact stamp reads");
  assert.equal(readStamp(() => 128, W, H, diag), null);
  assert.equal(diag.contrast, 1, "flat picture: no contrast");
  const flipped = Uint8Array.from(luma);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) flipped[y * W + x] = 235; // first sync cell of row A white→ stays white; flip the second
  for (let y = 0; y < 8; y++) for (let x = 16; x < 32; x++) flipped[y * W + x] = 235;
  readStamp((x, y) => (flipped[y * W + x] - 16) * 255 / 219, W, H, diag);
  assert.ok((diag.sync || 0) + (diag.check || 0) >= 1, JSON.stringify(diag));
});
