// Optional clean-up of the microphone before it goes to Sarvam. Only the Sarvam path can use
// these: the browser's own speech engine captures its audio itself.
//   browserNs: Chrome's built-in echo cancelling, noise suppression and level control
//   highpass:  cut fan and traffic rumble below 100 Hz (Web Audio, no model)
//   rnnoise:   RNNoise neural noise suppression (WASM, 48 kHz, 10 ms frames)
// The app's setting, chosen in Voice Lab (13 Dec 2026): raw mic plus RNNoise. One denoiser only:
// stacking Chrome's filter on RNNoise suppresses twice and costs words.
export const DEFAULT_FILTERS = { browserNs: false, highpass: false, rnnoise: true };

let rnnoise; // loaded once, on first use, so the main bundle stays small
export const loadRnnoise = () => (rnnoise ||= import('@shiguredo/rnnoise-wasm').then((m) => m.Rnnoise.load()).catch((e) => { rnnoise = null; throw e; }));

export const micConstraints = (f) => ({
  audio: { echoCancellation: f.browserNs, noiseSuppression: f.browserNs, autoGainControl: f.browserNs, channelCount: 1 },
});

/**
 * Build the node chain between the mic source and the recorder. Returns the last node, a
 * process(samples) step for the recorder to run (identity unless RNNoise is on) and destroy().
 */
export async function buildChain(ac, src, f) {
  let last = src;
  if (f.highpass) {
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 100;
    last.connect(hp);
    last = hp;
  }
  if (!f.rnnoise) return { last, process: (x) => x, destroy() {} };
  // If the model cannot load (old browser, offline first visit), record unfiltered rather than not at all.
  const state = await loadRnnoise().then((r) => r.createDenoiseState()).catch(() => null);
  return state ? { last, ...frames(state) } : { last, process: (x) => x, destroy() {} };
}

/** Feed any-length buffers to a denoiser that takes exactly 480-sample frames (10 ms at 48 kHz). */
export function frames(state, size = 480) {
  let carry = new Float32Array(0);
  let gone = false;
  return {
    // The remainder that does not fill a frame waits for the next buffer.
    process(input) {
      if (gone) return input;
      const all = new Float32Array(carry.length + input.length);
      all.set(carry); all.set(input, carry.length);
      const n = Math.floor(all.length / size) * size;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i += size) {
        const frame = all.slice(i, i + size).map((v) => v * 32768); // RNNoise expects 16-bit scale
        state.processFrame(frame);
        for (let j = 0; j < size; j++) out[i + j] = Math.max(-1, Math.min(1, frame[j] / 32768));
      }
      carry = all.slice(n);
      return out;
    },
    destroy() { if (!gone) { gone = true; state.destroy(); } },
  };
}
