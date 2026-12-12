// Lanterndeep's sound is all synthesized with WebAudio — no audio files.
// A soft plucked pentatonic figure drifts under the maze; pickups chime in
// the same scale, so collecting a trail of gems literally plays a melody.

const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.combo = 0;
    this.comboAt = 0;
    this.musicTimer = 0;
    this.step = 0;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // A whisper of echo makes the stone halls feel large.
    this.echo = this.ctx.createDelay(1);
    this.echo.delayTime.value = 0.23;
    const fb = this.ctx.createGain(); fb.gain.value = 0.32;
    const wet = this.ctx.createGain(); wet.gain.value = 0.22;
    this.echo.connect(fb); fb.connect(this.echo);
    this.echo.connect(wet); wet.connect(this.master);
  }
  tone(freq, { type = 'sine', dur = 0.25, vol = 0.2, slide = 0, delay = 0, echo = true } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    if (echo) g.connect(this.echo);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  noise({ dur = 0.15, vol = 0.15, freq = 800, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.8;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start(t);
  }
  footstep() { this.noise({ dur: 0.05, vol: 0.035, freq: 420 + Math.random() * 160 }); }
  bump() { this.tone(90, { type: 'triangle', dur: 0.09, vol: 0.08 }); }
  gem() {
    const now = performance.now();
    this.combo = now - this.comboAt < 1400 ? Math.min(this.combo + 1, SCALE.length - 1) : 0;
    this.comboAt = now;
    this.tone(SCALE[this.combo] * 2, { type: 'triangle', dur: 0.35, vol: 0.16 });
    this.tone(SCALE[this.combo] * 4, { dur: 0.2, vol: 0.05 });
  }
  key() {
    [523.25, 659.25, 783.99].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.4, vol: 0.15, delay: i * 0.09 }));
  }
  torch() { this.noise({ dur: 0.4, vol: 0.1, freq: 1400 }); this.tone(392, { dur: 0.5, vol: 0.08 }); }
  hourglass() { this.tone(880, { dur: 0.5, vol: 0.1, slide: 440 }); }
  unlock() {
    this.noise({ dur: 0.5, vol: 0.16, freq: 300 });
    [196, 261.63, 329.63, 392].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.7, vol: 0.14, delay: 0.1 + i * 0.11 }));
  }
  hurt() {
    this.tone(220, { type: 'sawtooth', dur: 0.3, vol: 0.14, slide: -140 });
    this.noise({ dur: 0.2, vol: 0.12, freq: 500 });
  }
  wardenNear() { this.tone(65, { type: 'sine', dur: 0.22, vol: 0.22 }); }
  tick() { this.tone(1174.66, { dur: 0.06, vol: 0.07, echo: false }); }
  levelClear() {
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.8, vol: 0.15, delay: i * 0.13 }));
  }
  gameOver() {
    [329.63, 261.63, 196, 146.83].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.9, vol: 0.14, delay: i * 0.22 }));
  }
  uiMove() { this.tone(659.25, { dur: 0.08, vol: 0.06, echo: false }); }
  uiPick() { this.tone(880, { type: 'triangle', dur: 0.18, vol: 0.1 }); }
  // Called every frame while playing; schedules the ambient figure.
  update(dt, intensity) {
    if (!this.ctx || this.muted) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.62;
    this.step++;
    // Slow root drone every four beats, sparse plucks above it.
    if (this.step % 8 === 0) {
      this.tone(110, { dur: 3.2, vol: 0.055 });
      this.tone(164.81, { dur: 3.2, vol: 0.035 });
    }
    const density = 0.34 + intensity * 0.3;
    if (Math.random() < density) {
      const note = SCALE[Math.floor(Math.random() * 7)];
      this.tone(note, { type: 'triangle', dur: 1.1, vol: 0.05 + intensity * 0.03 });
    }
  }
}
