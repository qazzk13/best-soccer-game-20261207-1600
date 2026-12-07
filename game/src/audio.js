// audio.js — tiny WebAudio synth: boot on ball, whistle, post clang,
// and a crowd that swells when the ball crosses the line. No audio files.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.crowdLevel = 0.04;   // idle murmur
    this.crowdTarget = 0.04;
  }

  // Browsers only let audio start after a gesture; call from any key/click.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startCrowd();
  }

  startCrowd() {
    const ctx = this.ctx;
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // Pinkish noise: white noise through a one-pole lowpass sounds like a crowd bed.
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.55;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = this.crowdLevel;
    src.connect(filter).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  // Called every frame; eases the crowd toward its target loudness.
  update(dt) {
    if (!this.ctx || !this.crowdGain) return;
    this.crowdLevel += (this.crowdTarget - this.crowdLevel) * Math.min(1, dt * 1.6);
    this.crowdGain.gain.value = this.crowdLevel;
    // Excitement decays back to a murmur on its own.
    this.crowdTarget += (0.04 - this.crowdTarget) * Math.min(1, dt * 0.35);
  }

  excite(amount) {
    this.crowdTarget = Math.min(0.85, this.crowdTarget + amount);
  }

  tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  noiseBurst(dur, freq, gain) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start();
  }

  kick(power = 0.5) { this.noiseBurst(0.09, 700 + power * 900, 0.12 + power * 0.22); }
  pass() { this.noiseBurst(0.06, 900, 0.1); }
  tackle() { this.noiseBurst(0.14, 420, 0.2); }
  post() { this.tone(1180, 0.5, 'triangle', 0.16, 940); this.tone(1760, 0.32, 'sine', 0.07, 1500); }
  save() { this.noiseBurst(0.1, 600, 0.18); this.excite(0.22); }

  whistle(blasts = 1) {
    if (!this.ctx) return;
    for (let i = 0; i < blasts; i++) {
      const at = this.ctx.currentTime + i * 0.34;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 38;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(osc.frequency);
      const dur = blasts > 1 && i === blasts - 1 ? 0.55 : 0.22;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.07, at + 0.02);
      g.gain.setValueAtTime(0.07, at + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(g).connect(this.master);
      osc.start(at); lfo.start(at);
      osc.stop(at + dur + 0.02); lfo.stop(at + dur + 0.02);
    }
  }

  goal() {
    this.excite(0.8);
    this.whistle(1);
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.34, 'triangle', 0.14), i * 110);
    });
  }
}
