'use strict';
// macOS IOKit user-client observation (D-L32): parsing and attribution only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseIoClients, otherDecoderClients, summariseIoClients } = require('../../app/main/ioclients.cjs');

// Shape of `ioreg -l -w0` output (abridged; names and numbers made up).
const SAMPLE = `+-o Root  <class IORegistryEntry, id 0x100000100, retain 20>
  | +-o AppleAVD  <class AppleAVD, id 0x10000045a, registered, matched, active, busy 0 (0 ms), retain 10>
  | | +-o AppleAVDUserClient  <class AppleAVDUserClient, id 0x100009abc, !registered, !matched, active, busy 0, retain 6>
  | |     {
  | |       "IOUserClientCreator" = "pid 4242, Electron Helper (GPU)"
  | |     }
  | | +-o AppleAVDUserClient  <class AppleAVDUserClient, id 0x100009abd, !registered, !matched, active, busy 0, retain 6>
  | |     {
  | |       "IOUserClientCreator" = "pid 777, Safari"
  | |     }
  | +-o AGXAccelerator  <class AGXAcceleratorG13X, id 0x100000500, registered, matched, active, busy 0, retain 40>
  | | +-o AGXDeviceUserClient  <class AGXDeviceUserClient, id 0x10000aaaa, !registered, !matched, active, busy 0, retain 6>
  | |     {
  | |       "IOUserClientCreator" = "pid 4242, Electron Helper (GPU)"
  | |     }
`;

test('only user clients opened by our own processes are kept, with their class', () => {
  const c = parseIoClients(SAMPLE, new Set([4242, 4243]));
  assert.deepEqual(c, [{ class: 'AppleAVDUserClient', pid: 4242 }, { class: 'AGXDeviceUserClient', pid: 4242 }]);
  assert.deepEqual(parseIoClients(SAMPLE, new Set([1])), [], "another program's decoder session never counts");
});

test('the summary names decoder driver classes separately from graphics', () => {
  const s = summariseIoClients([{ clients: parseIoClients(SAMPLE, new Set([4242])) }, { error: 'ioreg_failed' }, null]);
  assert.equal(s.samples, 1);
  assert.equal(s.errors, 1);
  assert.deepEqual(s.decoderClasses, ['AppleAVDUserClient']);
});

test("other processes' decoder sessions are recorded by name only and never attributed", () => {
  const own = new Set([4242]);
  assert.deepEqual(otherDecoderClients(SAMPLE, own), ['Safari'], 'graphics clients and our own pids excluded');
  const s = summariseIoClients([{ clients: parseIoClients(SAMPLE, own), otherDecoderProcesses: otherDecoderClients(SAMPLE, own) }]);
  assert.deepEqual(s.otherDecoderProcesses, ['Safari']);
  assert.deepEqual(s.decoderClasses, ['AppleAVDUserClient'], 'attribution still only from our own pids');
});
