'use strict';
// macOS IOKit registry: which user clients the given processes hold open.
// Electron-free so it can be unit tested with a recorded ioreg excerpt.
//
// "+-o Name  <class Class, ...>" lines name objects; a following
// "IOUserClientCreator" = "pid N, process" line says who opened that user client.
function parseIoClients(text, ownPids) {
  const out = [];
  let cls = null;
  for (const line of text.split('\n')) {
    const o = /\+-o [^<]*<class ([A-Za-z0-9_]+)/.exec(line);
    if (o) { cls = o[1]; continue; }
    const c = /"IOUserClientCreator" = "pid (\d+),/.exec(line);
    if (c && cls && ownPids.has(Number(c[1]))) out.push({ class: cls, pid: Number(c[1]) });
  }
  return out;
}

// Decoder-driver user clients opened by other processes (for example the system's
// VTDecoderXPCService, which can decode on an application's behalf). Only the
// process names are kept, never pids, and they are never attributed to Live.
function otherDecoderClients(text, ownPids) {
  const names = new Set();
  let cls = null;
  for (const line of text.split('\n')) {
    const o = /\+-o [^<]*<class ([A-Za-z0-9_]+)/.exec(line);
    if (o) { cls = o[1]; continue; }
    const c = /"IOUserClientCreator" = "pid (\d+), ([^"]{1,64})"/.exec(line);
    if (c && cls && DECODER_CLASS.test(cls) && !ownPids.has(Number(c[1]))) names.add(c[2].replace(/[^A-Za-z0-9 ()._-]/g, '_'));
  }
  return [...names].sort();
}

// Class names that belong to video decoding drivers (Apple Silicon AVD, VideoToolbox
// back ends). Used only to label the observation.
const DECODER_CLASS = /AVD|VideoDecod|VTDecod|AppleVXD/i;

function summariseIoClients(samples) {
  const valid = samples.filter((s) => s && Array.isArray(s.clients));
  const classes = {};
  for (const s of valid) for (const c of s.clients) classes[c.class] = (classes[c.class] || 0) + 1;
  const decoderClasses = Object.keys(classes).filter((k) => DECODER_CLASS.test(k));
  const otherDecoderProcesses = [...new Set(valid.flatMap((s) => s.otherDecoderProcesses || []))].sort();
  return { samples: valid.length, errors: samples.filter((s) => s && s.error).length, classes, decoderClasses, otherDecoderProcesses };
}

module.exports = { DECODER_CLASS, parseIoClients, otherDecoderClients, summariseIoClients };
