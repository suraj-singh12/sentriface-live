'use strict';
// Incremental parser for the worker's stdout framing (see worker/src/proto.rs).
// Bounded: a declared payload above MAX_PAYLOAD or a bad magic is a protocol
// violation and the caller must terminate the worker.

const MAX_PAYLOAD = 8 * 1024 * 1024 + 16;
const TYPES = { 1: 'config', 2: 'frame', 3: 'status', 4: 'stats' };
const JSON_LIMIT = 16 * 1024;

class FrameParser {
  constructor() {
    this.chunks = [];
    this.length = 0;
    this.failed = null;
  }

  // Returns an array of decoded messages. Throws on a protocol violation.
  push(chunk) {
    if (this.failed) throw this.failed;
    this.chunks.push(chunk);
    this.length += chunk.length;
    const messages = [];
    for (;;) {
      if (this.length < 8) break;
      const head = this.peek(8);
      if (head[0] !== 0x53 || head[1] !== 0x4c) return this.fail('bad_magic');
      const type = TYPES[head[2]];
      if (!type) return this.fail('bad_type');
      const size = head.readUInt32LE(4);
      if (size > MAX_PAYLOAD) return this.fail('oversized');
      if (this.length < 8 + size) break;
      const body = this.take(8 + size).subarray(8);
      if (type === 'frame') {
        if (size < 16) return this.fail('short_frame');
        messages.push({
          type,
          key: (head[3] & 1) === 1,
          timestampUs: Number(body.readBigInt64LE(0)),
          receivedMs: body.readDoubleLE(8),
          data: body.subarray(16),
        });
      } else {
        if (size > JSON_LIMIT) return this.fail('oversized_json');
        let value;
        try { value = JSON.parse(body.toString('utf8')); } catch { return this.fail('bad_json'); }
        if (!value || typeof value !== 'object' || Array.isArray(value)) return this.fail('bad_json');
        messages.push({ type, value });
      }
    }
    return messages;
  }

  fail(reason) {
    this.failed = new Error(`worker_protocol_${reason}`);
    this.chunks = [];
    this.length = 0;
    throw this.failed;
  }

  peek(n) {
    if (this.chunks[0].length >= n) return this.chunks[0].subarray(0, n);
    return Buffer.concat(this.chunks).subarray(0, n);
  }

  take(n) {
    const all = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks);
    const out = Buffer.from(all.subarray(0, n));
    const rest = all.subarray(n);
    this.chunks = rest.length ? [rest] : [];
    this.length = rest.length;
    return out;
  }
}

module.exports = { FrameParser, MAX_PAYLOAD };
