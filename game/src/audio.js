// Sound for Neon Strikers vs Pixel Rovers, made entirely with the Web Audio
// API: no sound files, no network, everything synthesised in the browser.
// The engine starts on the first user gesture (browsers block audio before
// one) and stays silent until then.

export class SoundEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
    this.cheerNoise = null;
  }

  /** Create the audio context. Call from a user gesture. */
  unlock() {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.context.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** A short filtered noise buffer, built once, reused for crowd and kicks. */
  noiseBuffer(seconds) {
    if (!this.context) return null;
    const length = Math.floor(this.context.sampleRate * seconds);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** A short filtered noise burst for a kick or a pass. */
  kick(power = 1) {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150 + 60 * power, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    gain.gain.setValueAtTime(0.5 * power, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  /** A short rush of air when a sprint starts, so it has weight. */
  wind() {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const buffer = this.noiseBuffer(0.25);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.8;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t);
    source.stop(t + 0.25);
  }

  /** A light tick when the ball hits a wall. */
  tick() {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 1800;
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  /** A rising whistle: one short blast, then a longer one for full time. */
  whistle(blasts = 1) {
    if (!this.context || this.muted) return;
    const t0 = this.context.currentTime;
    for (let i = 0; i < blasts; i++) {
      const t = t0 + i * 0.35;
      const length = i === blasts - 1 ? 0.55 : 0.22;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2350, t);
      // A referee's whistle wobbles; the wobble is what makes it read.
      const lfo = this.context.createOscillator();
      const lfoGain = this.context.createGain();
      lfo.frequency.value = 28;
      lfoGain.gain.value = 90;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      gain.gain.setValueAtTime(0.12, t + length - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + length + 0.02);
      lfo.start(t);
      lfo.stop(t + length + 0.02);
    }
  }

  /** Crowd roar that swells after a goal. */
  cheer() {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const buffer = this.noiseBuffer(2.2);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.6;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.55, t + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t);
    source.stop(t + 2.2);
  }

  /** A soft murmur that plays under the match, so the stands feel alive. */
  crowdBed() {
    if (!this.context || this.muted) return;
    const buffer = this.noiseBuffer(3);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    const gain = this.context.createGain();
    gain.gain.value = 0.045;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    return { source, gain };
  }

  /** A short two-note chime when the match ends. */
  fullTimeChime() {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const start = t + i * 0.22;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }
}
