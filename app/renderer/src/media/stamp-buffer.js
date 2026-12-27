// Reusable byte buffers for reading the measurement stamp from decoded frames.
// The stamp is copied out of every measured frame; allocating a new buffer each
// time (about 150 KB per 1080p frame, 100 frames a second at 4 × 1080p25) leaves
// the renderer's garbage collector to decide when the memory comes back, which
// makes renderer memory readings depend on GC timing. A frame whose copy is still
// in flight keeps its buffer; the next frame then gets a fresh one, so two copies
// never share memory.
export class StampBuffers {
  constructor(limit = 2) { this.free = []; this.limit = limit; this.allocated = 0; }
  take(size) {
    const i = this.free.findIndex((b) => b.byteLength >= size);
    if (i >= 0) return this.free.splice(i, 1)[0].subarray(0, size);
    this.allocated += 1;
    return new Uint8Array(size);
  }
  give(view) {
    const buf = view && view.buffer ? new Uint8Array(view.buffer) : null;
    if (buf && this.free.length < this.limit) this.free.push(buf);
  }
}
