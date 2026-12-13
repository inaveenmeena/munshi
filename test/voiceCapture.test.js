import test from 'node:test';
import assert from 'node:assert/strict';

test('streaming delivers early microphone frames once and stops on cancellation', async t => {
  function stub(target, key, value) {
    const previous = Object.getOwnPropertyDescriptor(target, key);
    t.after(() => previous ? Object.defineProperty(target, key, previous) : Reflect.deleteProperty(target, key));
    Object.defineProperty(target, key, { value, configurable: true });
  }
  let socket, processor, stopped = false;
  const sent = [];
  stub(globalThis, 'window', {});
  stub(globalThis, 'location', { protocol: 'http:', host: 'localhost' });
  stub(globalThis, 'WebSocket', class {
    static OPEN = 1;
    readyState = 0;
    constructor() { socket = this; }
    send(bytes) { sent.push(new Int16Array(bytes)[0]); }
    close() { this.readyState = 3; }
  });
  stub(globalThis, 'AudioContext', class {
    sampleRate = 48000;
    createMediaStreamSource() { return { connect() {} }; }
    createScriptProcessor() { return processor = { connect() {}, disconnect() {} }; }
    async close() {}
  });
  stub(navigator, 'mediaDevices', { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped = true; } }] }) });
  const { listen } = await import('../web/src/voice.js');
  const ctl = listen('sarvam', 'hi-IN', { onInterim() {}, onEnd() {}, onError: assert.fail }, { manual: true, filters: { rnnoise: false } });
  t.after(() => ctl.abort());
  await new Promise(resolve => setImmediate(resolve));
  const sample = v => processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(6).fill(v) } });
  sample(0.5);
  sample(-0.5);
  assert.deepEqual(sent, []);
  socket.readyState = 1;
  socket.onopen();
  sample(1);
  assert.deepEqual(sent, [16383, -16384, 32767]);
  ctl.abort();
  sample(0.25);
  assert.equal(sent.length, 3);
  assert.equal(stopped, true);
});
