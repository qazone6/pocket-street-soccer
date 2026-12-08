// Pocket Street Soccer — synthesized sound effects (WebAudio only).
// No audio assets. The AudioContext is created lazily on first use so
// no sound is attempted before a user gesture, and every method is a
// safe no-op when audio is unavailable or muted.

export function createAudio() {
  let ctx = null;
  let isMuted = false;
  let noiseBuffer = null;

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function getNoiseBuffer() {
    if (noiseBuffer) return noiseBuffer;
    const ac = ensureCtx();
    if (!ac) return null;
    const len = Math.floor(ac.sampleRate * 1.5);
    noiseBuffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return noiseBuffer;
  }

  function tone(freq, duration, type, volume, delay = 0) {
    const ac = ensureCtx();
    if (!ac || isMuted) return;
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  function noise(duration, volume, filterFreq, delay = 0) {
    const ac = ensureCtx();
    if (!ac || isMuted) return;
    const buffer = getNoiseBuffer();
    if (!buffer) return;
    const t0 = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.05);
  }

  function kick(power = 1) {
    const p = Math.max(0, Math.min(1, power));
    tone(150 + 60 * p, 0.12, 'sine', 0.35 + 0.45 * p);
    noise(0.08, 0.15 + 0.25 * p, 900);
  }

  // One referee blast: a bright ~2350 Hz square tone with a fast trill.
  function blast(startAt, length) {
    const ac = ensureCtx();
    if (!ac || isMuted) return;
    const t0 = ac.currentTime + startAt;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const lfo = ac.createOscillator();
    const lfoGain = ac.createGain();
    osc.type = 'square';
    osc.frequency.value = 2350;
    lfo.type = 'square';
    lfo.frequency.value = 28;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.12, t0 + 0.02);
    gain.gain.setValueAtTime(0.12, t0 + length - 0.03);
    gain.gain.linearRampToValueAtTime(0, t0 + length);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + length + 0.05);
    lfo.stop(t0 + length + 0.05);
  }

  function whistle(kind = 'start') {
    if (kind === 'goal') {
      blast(0, 0.9);
    } else if (kind === 'end') {
      blast(0, 0.2);
      blast(0.3, 0.2);
      blast(0.6, 0.45);
    } else {
      // 'start': two short blasts.
      blast(0, 0.16);
      blast(0.28, 0.16);
    }
  }

  function cheer() {
    noise(1.4, 0.28, 1100);
    noise(1.1, 0.18, 2400, 0.05);
  }

  function click() {
    tone(880, 0.06, 'triangle', 0.18);
  }

  function toggleMute() {
    isMuted = !isMuted;
    return isMuted;
  }

  return {
    kick,
    whistle,
    cheer,
    click,
    toggleMute,
    get muted() {
      return isMuted;
    },
  };
}
