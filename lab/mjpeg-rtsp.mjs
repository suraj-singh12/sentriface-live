// Minimal loopback RTSP server for synthetic MJPEG (RFC 2326 subset, RTP over the
// RTSP TCP connection, RFC 2435 JPEG payload). Test-only.
//
// Why it exists: MediaMTX rejects FFmpeg's RFC 2435 packets ("received wrong
// fragment"), so MJPEG could not be tested through the main lab server. This
// fixture packetizes the generator's frames itself. It serves unauthenticated
// loopback clients only, one stream per path, and keeps nothing.
//
// Frames: generator (raw I420, stamped) → FFmpeg (baseline JPEG, standard Huffman
// tables, 4:2:0) → this module → RTP/JPEG type 1 with in-band quantization tables.
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MTU = 1400;

// Split a byte stream into complete JPEG images (SOI … EOI).
export class JpegSplitter {
  constructor() { this.buf = Buffer.alloc(0); }
  push(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    const out = [];
    for (;;) {
      const start = this.buf.indexOf(Buffer.from([0xff, 0xd8]));
      if (start < 0) { this.buf = Buffer.alloc(0); break; }
      const end = this.buf.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
      if (end < 0) { this.buf = this.buf.subarray(start); break; }
      out.push(this.buf.subarray(start, end + 2));
      this.buf = this.buf.subarray(end + 2);
    }
    return out;
  }
}

// Parse what RFC 2435 needs from a baseline JFIF image: two 8-bit quantization
// tables, the size, the chroma subsampling and the entropy-coded scan.
export function parseJpeg(jpeg) {
  const tables = [];
  let width = 0;
  let height = 0;
  let type = null;
  let tq = [0, 1];
  let i = 2;
  while (i + 4 <= jpeg.length) {
    if (jpeg[i] !== 0xff) return null;
    const marker = jpeg[i + 1];
    const len = jpeg.readUInt16BE(i + 2);
    const seg = jpeg.subarray(i + 4, i + 2 + len);
    if (marker === 0xdb) {
      let p = 0;
      while (p < seg.length) {
        const pq = seg[p] >> 4;
        const id = seg[p] & 15;
        if (pq !== 0) return null;
        tables[id] = seg.subarray(p + 1, p + 65);
        p += 65;
      }
    } else if (marker === 0xc0) {
      height = seg.readUInt16BE(1);
      width = seg.readUInt16BE(3);
      const comps = seg[5];
      if (comps !== 3) return null;
      const lumaSampling = seg[7];
      // Table each component uses (FFmpeg uses one table for all three).
      tq = [seg[8], seg[11]];
      if (seg[14] !== seg[11]) return null;
      type = lumaSampling === 0x22 ? 1 : lumaSampling === 0x21 ? 0 : null;
    } else if (marker === 0xdd) {
      return null; // restart intervals would need types 64+; FFmpeg does not emit them here
    } else if (marker === 0xda) {
      const scan = jpeg.subarray(i + 2 + len, jpeg.length - 2);
      if (type === null || !tables[tq[0]] || !tables[tq[1]] || width > 2040 || height > 2040) return null;
      return { width, height, type, qtables: Buffer.concat([tables[tq[0]], tables[tq[1]]]), scan };
    } else if (marker === 0xc4 || (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      // Huffman tables must be the standard ones (FFmpeg -huffman default); APPn and comments are dropped.
    } else if (marker >= 0xc1 && marker <= 0xcf) {
      return null; // not baseline
    }
    i += 2 + len;
  }
  return null;
}

// RTP packets (without the RTP header) for one image, RFC 2435 section 3.1.
export function packetize(img, mtu = MTU) {
  const packets = [];
  let offset = 0;
  while (offset < img.scan.length || offset === 0) {
    const first = offset === 0;
    const header = Buffer.alloc(8);
    header.writeUInt32BE(offset & 0xffffff, 0); // type-specific 0, then 24-bit fragment offset
    header[4] = img.type;
    header[5] = 255; // Q 255: quantization tables in-band
    header[6] = Math.ceil(img.width / 8);
    header[7] = Math.ceil(img.height / 8);
    const parts = [header];
    if (first) {
      const qh = Buffer.alloc(4);
      qh.writeUInt16BE(img.qtables.length, 2); // MBZ 0, precision 0
      parts.push(qh, img.qtables);
    }
    const room = mtu - parts.reduce((a, b) => a + b.length, 0);
    const chunk = img.scan.subarray(offset, offset + room);
    parts.push(chunk);
    offset += chunk.length;
    packets.push({ payload: Buffer.concat(parts), last: offset >= img.scan.length });
    if (!chunk.length) break;
  }
  return packets;
}

export class MjpegServer {
  constructor({ ffmpeg, log = () => {} }) {
    this.ffmpeg = ffmpeg;
    this.log = log;
    this.streams = new Map();
    this.server = null;
    this.port = 0;
  }

  async start() {
    this.server = net.createServer((socket) => this.client(socket));
    await new Promise((resolve, reject) => { this.server.once("error", reject); this.server.listen(0, "127.0.0.1", resolve); });
    this.port = this.server.address().port;
    return this;
  }

  url(id) { return `rtsp://127.0.0.1:${this.port}/${id}`; }

  // Start a stamped generator and a JPEG encoder for one path.
  startStream(id, spec) {
    this.stopStream(id);
    const gen = spawn(process.execPath, [path.join(HERE, "generator.mjs"), "--raw-stdout", "--cam", String(spec.number), "--width", String(spec.width),
      "--height", String(spec.height), "--fps", String(spec.fps), "--codec", "mjpeg"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const enc = spawn(this.ffmpeg, ["-hide_banner", "-loglevel", "error", "-nostdin", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", `${spec.width}x${spec.height}`,
      "-r", String(spec.fps), "-i", "pipe:0", "-c:v", "mjpeg", "-q:v", "6", "-huffman", "default", "-pix_fmt", "yuvj420p", "-f", "mjpeg", "pipe:1"],
    { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    gen.stdout.pipe(enc.stdin);
    enc.stdin.on("error", () => {});
    const stream = { id, spec, gen, enc, clients: new Set(), seq: Math.floor(Math.random() * 65535), events: [], frames: 0, rejected: 0, start: Date.now() };
    let line = "";
    gen.stderr.on("data", (c) => {
      line += c;
      let k;
      while ((k = line.indexOf("\n")) >= 0) { const l = line.slice(0, k); line = line.slice(k + 1); try { stream.events.push(JSON.parse(l)); } catch { /* ignore */ } }
    });
    enc.stderr.on("data", (c) => this.log(`[mjpeg ${id}] ${c.toString().trim()}`));
    const splitter = new JpegSplitter();
    enc.stdout.on("data", (chunk) => {
      for (const jpeg of splitter.push(chunk)) {
        const img = parseJpeg(jpeg);
        if (!img) { stream.rejected += 1; continue; }
        stream.frames += 1;
        const ts = Math.round(((Date.now() - stream.start) * 90) >>> 0) >>> 0;
        for (const p of packetize(img)) this.send(stream, p, ts);
      }
    });
    this.streams.set(id, stream);
    return stream;
  }

  stopStream(id) {
    const s = this.streams.get(id);
    if (!s) return;
    this.streams.delete(id);
    for (const p of [s.gen, s.enc]) { try { p.kill(); } catch { /* gone */ } }
    for (const c of s.clients) c.socket.destroy();
  }

  send(stream, packet, ts) {
    if (!stream.clients.size) return;
    const rtp = Buffer.alloc(12);
    rtp[0] = 0x80;
    rtp[1] = (packet.last ? 0x80 : 0) | 26;
    stream.seq = (stream.seq + 1) & 0xffff;
    rtp.writeUInt16BE(stream.seq, 2);
    rtp.writeUInt32BE(ts, 4);
    rtp.writeUInt32BE(0x5f4c4a50, 8); // SSRC "_LJP"
    const body = Buffer.concat([rtp, packet.payload]);
    const frame = Buffer.alloc(4);
    frame[0] = 0x24;
    frame[1] = 0;
    frame.writeUInt16BE(body.length, 2);
    for (const c of stream.clients) {
      if (!c.playing || c.socket.destroyed) continue;
      // A slow client drops whole packets rather than queueing without limit.
      if (c.socket.writableLength > 4 << 20) { c.dropped = (c.dropped || 0) + 1; continue; }
      c.socket.write(Buffer.concat([frame, body]));
    }
  }

  client(socket) {
    const c = { socket, playing: false, stream: null };
    let buf = Buffer.alloc(0);
    socket.on("error", () => {});
    socket.on("close", () => c.stream?.clients.delete(c));
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (buf[0] === 0x24) { // interleaved RTCP from the client: ignore
          if (buf.length < 4) return;
          const n = buf.readUInt16BE(2);
          if (buf.length < 4 + n) return;
          buf = buf.subarray(4 + n);
          continue;
        }
        const end = buf.indexOf("\r\n\r\n");
        if (end < 0) { if (buf.length > 8192) socket.destroy(); return; }
        const text = buf.subarray(0, end).toString("latin1");
        buf = buf.subarray(end + 4);
        this.request(c, text);
      }
    });
  }

  request(c, text) {
    const [first, ...lines] = text.split("\r\n");
    const [method, uri] = first.split(" ");
    const headers = Object.fromEntries(lines.map((l) => { const k = l.indexOf(":"); return [l.slice(0, k).trim().toLowerCase(), l.slice(k + 1).trim()]; }));
    const reply = (status, extra = {}, body = "") => {
      const h = { CSeq: headers.cseq || "0", Server: "SentriFace-Live-lab-mjpeg", ...extra };
      if (body) h["Content-Length"] = Buffer.byteLength(body);
      c.socket.write(`RTSP/1.0 ${status}\r\n${Object.entries(h).map(([k, v]) => `${k}: ${v}`).join("\r\n")}\r\n\r\n${body}`);
    };
    let id = null;
    try { id = new URL(uri).pathname.split("/").filter(Boolean)[0]; } catch { /* * or bad */ }
    const stream = id ? this.streams.get(id) : null;
    if (method === "OPTIONS") return reply("200 OK", { Public: "OPTIONS, DESCRIBE, SETUP, PLAY, TEARDOWN, GET_PARAMETER" });
    if (!stream) return reply("404 Not Found");
    const base = this.url(id);
    if (method === "DESCRIBE") {
      const sdp = ["v=0", "o=- 0 0 IN IP4 127.0.0.1", "s=SentriFace Live synthetic MJPEG", "c=IN IP4 127.0.0.1", "t=0 0",
        "m=video 0 RTP/AVP 26", "a=rtpmap:26 JPEG/90000", `a=framerate:${stream.spec.fps}`, "a=control:trackID=0", ""].join("\r\n");
      return reply("200 OK", { "Content-Type": "application/sdp", "Content-Base": `${base}/` }, sdp);
    }
    if (method === "SETUP") {
      if (!/RTP\/AVP\/TCP/i.test(headers.transport || "")) return reply("461 Unsupported Transport");
      c.stream = stream;
      c.session = c.session || Math.random().toString(16).slice(2, 10);
      return reply("200 OK", { Transport: "RTP/AVP/TCP;unicast;interleaved=0-1", Session: `${c.session};timeout=60` });
    }
    if (method === "PLAY") {
      if (!c.stream) return reply("455 Method Not Valid in This State");
      reply("200 OK", { Session: c.session, Range: "npt=0.000-", "RTP-Info": `url=${base}/trackID=0;seq=${(stream.seq + 1) & 0xffff}` });
      c.playing = true;
      stream.clients.add(c);
      return undefined;
    }
    if (method === "GET_PARAMETER") return reply("200 OK", { Session: c.session || "" });
    if (method === "TEARDOWN") { reply("200 OK", { Session: c.session || "" }); c.socket.end(); return undefined; }
    return reply("405 Method Not Allowed");
  }

  async stop() {
    for (const id of [...this.streams.keys()]) this.stopStream(id);
    await new Promise((r) => (this.server ? this.server.close(() => r()) : r()));
  }
}
