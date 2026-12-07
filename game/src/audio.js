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

  /**
   * One oscillator through a gain envelope: starts at `peak`, decays to
   * near-silence by `endAt`, stops at `stop`. Optionally slides its pitch
   * from `freq` to `freqEnd` by `freqEndAt`.
   */
  tone(type, freq, start, stop, peak, endAt, endValue = 0.001, freqEnd = null, freqEndAt = 0) {
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== null) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + freqEndAt);
    gain.gain.setValueAtTime(peak, start);
    gain.gain.exponentialRampToValueAtTime(endValue, endAt);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(stop);
    return osc;
  }

  /**
   * Filtered noise through a gain envelope that swells from silence to
   * `peak` by `peakAt`, then falls back to silence by `endAt`.
   */
  noiseSwell({ seconds, filterType, freq, q = 0.6, peak, peakAt, endAt }) {
    const buffer = this.noiseBuffer(seconds);
    if (!buffer) return null;
    const t = this.context.currentTime;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + peakAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + endAt);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t);
    source.stop(t + seconds);
    return source;
  }

  /** Looped filtered noise at a steady level, for the crowd bed. */
  loopedNoise(seconds, filterType, freq, level) {
    const buffer = this.noiseBuffer(seconds);
    if (!buffer) return null;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    const gain = this.context.createGain();
    gain.gain.value = level;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    return { source, gain };
  }

  /** A short filtered noise burst for a kick or a pass. */
  kick(power = 1) {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    this.tone('sine', 150 + 60 * power, t, t + 0.16, 0.5 * power, t + 0.14, 0.001, 55, 0.12);
  }

  /** A short rush of air when a sprint starts, so it has weight. */
  wind() {
    if (!this.context || this.muted) return;
    this.noiseSwell({ seconds: 0.25, filterType: 'bandpass', freq: 1400, q: 0.8, peak: 0.18, peakAt: 0.03, endAt: 0.22 });
  }

  /** A light tick when the ball hits a wall. */
  tick() {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    this.tone('triangle', 1800, t, t + 0.06, 0.08, t + 0.05, 0.0001);
  }

  /** One referee blast: a wobbling square tone with a soft attack. */
  whistleBlast(t, length) {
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

  /** A rising whistle: one short blast, then a longer one for full time. */
  whistle(blasts = 1) {
    if (!this.context || this.muted) return;
    const t0 = this.context.currentTime;
    for (let i = 0; i < blasts; i++) {
      const length = i === blasts - 1 ? 0.55 : 0.22;
      this.whistleBlast(t0 + i * 0.35, length);
    }
  }

  /** Crowd roar that swells after a goal. */
  cheer() {
    if (!this.context || this.muted) return;
    this.noiseSwell({ seconds: 2.2, filterType: 'bandpass', freq: 900, q: 0.6, peak: 0.55, peakAt: 0.25, endAt: 2.1 });
  }

  /** A soft murmur that plays under the match, so the stands feel alive. */
  crowdBed() {
    if (!this.context || this.muted) return;
    return this.loopedNoise(3, 'lowpass', 500, 0.045);
  }

  /** One soft triangle note with a quick attack, for the full-time chime. */
  chimeNote(freq, start) {
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + 0.55);
  }

  /** A short two-note chime when the match ends. */
  fullTimeChime() {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      this.chimeNote(freq, t + i * 0.22);
    });
  }
}
