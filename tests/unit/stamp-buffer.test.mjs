// Stamp read buffers are reused instead of allocated per frame; a copy still in
// flight never shares its buffer with the next frame.
import test from "node:test";
import assert from "node:assert/strict";
import { StampBuffers } from "../../app/renderer/src/media/stamp-buffer.js";

test("buffers are reused after release and never shared while in use", () => {
  const b = new StampBuffers(2);
  const a1 = b.take(1000);
  const a2 = b.take(1000);
  assert.notEqual(a1.buffer, a2.buffer, "two frames in flight get separate memory");
  b.give(a1);
  const a3 = b.take(800);
  assert.equal(a3.buffer, a1.buffer, "a released buffer is reused");
  assert.equal(a3.length, 800);
  b.give(a2); b.give(a3); b.give(new Uint8Array(10));
  assert.equal(b.free.length, 2, "the pool is bounded");
  assert.equal(b.allocated, 2);
  const big = b.take(5000);
  assert.equal(big.length, 5000, "a larger frame gets a larger buffer");
});
