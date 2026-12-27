// The lab's RFC 2435 MJPEG fixture: JPEG parsing and RTP packetization.
import test from "node:test";
import assert from "node:assert/strict";
import { JpegSplitter, packetize, parseJpeg } from "../../lab/mjpeg-rtsp.mjs";

// A minimal baseline JFIF: SOI, DQT (one table), SOF0 4:2:0 64x32, SOS, scan, EOI.
function jpeg(scanBytes = 3000) {
  const seg = (marker, body) => Buffer.concat([Buffer.from([0xff, marker]), Buffer.from([(body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  const dqt = seg(0xdb, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(64, 7)]));
  const sof = seg(0xc0, Buffer.from([8, 0, 32, 0, 64, 3, 1, 0x22, 0, 2, 0x11, 0, 3, 0x11, 0]));
  const sos = seg(0xda, Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]));
  return Buffer.concat([Buffer.from([0xff, 0xd8]), dqt, sof, sos, Buffer.alloc(scanBytes, 0x55), Buffer.from([0xff, 0xd9])]);
}

test("baseline JPEGs are parsed into RFC 2435 type 1 with both quantization tables", () => {
  const img = parseJpeg(jpeg());
  assert.equal(img.type, 1);
  assert.equal(img.width, 64);
  assert.equal(img.height, 32);
  assert.equal(img.qtables.length, 128, "the shared table is sent for luma and chroma");
  assert.equal(img.scan.length, 3000);
});

test("packets carry offsets, in-band tables only first, and fit the MTU", () => {
  const packets = packetize(parseJpeg(jpeg(5000)), 1400);
  assert.ok(packets.length >= 4);
  assert.ok(packets.every((p) => p.payload.length <= 1400));
  assert.equal(packets.at(-1).last, true);
  assert.ok(packets.slice(0, -1).every((p) => !p.last));
  assert.equal(packets[0].payload[5], 255, "Q 255");
  assert.equal(packets[0].payload.readUInt16BE(10), 128, "quantization header length");
  let expected = 0;
  for (const p of packets) {
    assert.equal(p.payload.readUInt32BE(0) & 0xffffff, expected);
    expected += p.payload.length - 8 - (expected === 0 ? 132 : 0);
  }
  assert.equal(expected, 5000);
});

test("the splitter reassembles images split across reads and progressive JPEGs are refused", () => {
  const s = new JpegSplitter();
  const a = jpeg(100);
  const b = jpeg(200);
  const both = Buffer.concat([a, b]);
  assert.equal(s.push(both.subarray(0, 150)).length, 0);
  const out = s.push(both.subarray(150));
  assert.equal(out.length, 2);
  const progressive = Buffer.from(a);
  progressive[progressive.indexOf(Buffer.from([0xff, 0xc0])) + 1] = 0xc2;
  assert.equal(parseJpeg(progressive), null);
});
