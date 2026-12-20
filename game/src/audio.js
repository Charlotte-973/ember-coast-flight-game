// Ember Coast — procedural sound, no audio files. A puttering flat-four
// engine (two detuned saws through a lowpass, amplitude-chopped by the prop),
// wind that rises with airspeed, and little two-note chimes for the rings.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();

    this.master = ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(ctx.destination);

    // Engine: saw pair + prop chop LFO.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.5;
    this.engineFilter.connect(this.engineGain).connect(this.master);

    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    const gainB = ctx.createGain(); gainB.gain.value = 0.35;
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(gainB).connect(this.engineFilter);
    this.oscA.start(); this.oscB.start();

    this.chop = ctx.createOscillator(); this.chop.type = 'sine';
    this.chopGain = ctx.createGain(); this.chopGain.gain.value = 0.16;
    this.chop.connect(this.chopGain).connect(this.engineGain.gain);
    this.chop.start();

    // Wind: filtered noise, gain follows airspeed.
    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // pinkish
      data[i] = last * 2.4;
    }
    this.wind = ctx.createBufferSource();
    this.wind.buffer = buffer;
    this.wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;
    this.wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.wind.start();

    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.55, ctx.currentTime + 0.8);
  }

  update(throttle, speedMs, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 620 + throttle * 1750;
    const firing = rpm / 60 * 2; // flat-four, two power strokes per rev
    this.oscA.frequency.setTargetAtTime(firing, t, 0.08);
    this.oscB.frequency.setTargetAtTime(firing * 0.5 + 1.5, t, 0.08);
    this.chop.frequency.setTargetAtTime(rpm / 60 * 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(running ? 0.34 + throttle * 0.3 : 0.0, t, 0.15);
    const wind = Math.max(0, (speedMs - 18) / 90);
    this.windGain.gain.setTargetAtTime(running ? wind * 0.5 : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(500 + speedMs * 9, t, 0.2);
  }

  chime(good = true) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = good ? [880, 1318.5] : [392, 311];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t + i * 0.11);
      gain.gain.linearRampToValueAtTime(0.22, t + i * 0.11 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.55);
      osc.connect(gain).connect(this.master);
      osc.start(t + i * 0.11);
      osc.stop(t + i * 0.11 + 0.6);
    });
  }

  thud() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(gain).connect(this.master);
    osc.start(t); osc.stop(t + 0.55);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.1);
    }
    return this.muted;
  }
}
