import type { SimEvent, WeaponId } from '../sim/types';
import type { Vec2 } from '../sim/core/math';

/** All sound is synthesized with Web Audio — no audio assets. */

interface EngineVoice {
  osc: OscillatorNode;
  osc2: OscillatorNode;
  gain: GainNode;
}

export class AudioSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engines = new Map<number, EngineVoice>();
  muted = false;

  /** Must be called from a user gesture. */
  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  private now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private atten(dist: number): number {
    return Math.max(0, 1 - dist / 1300);
  }

  /* ------------------------------ engine ------------------------------ */

  updateEngine(playerId: number, speed: number, throttle: number, active: boolean): void {
    if (!this.ctx || !this.master) return;
    let v = this.engines.get(playerId);
    if (active && !v) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'square';
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(gain);
      gain.connect(this.master);
      osc.start();
      osc2.start();
      v = { osc, osc2, gain };
      this.engines.set(playerId, v);
    }
    if (!v) return;
    if (!active) {
      v.gain.gain.setTargetAtTime(0, this.now(), 0.1);
      return;
    }
    const f = 42 + speed * 0.35 + Math.abs(throttle) * 18;
    v.osc.frequency.setTargetAtTime(f, this.now(), 0.08);
    v.osc2.frequency.setTargetAtTime(f * 0.5 + 1.5, this.now(), 0.08);
    const g = 0.03 + Math.abs(throttle) * 0.05 + Math.min(speed / 4000, 0.03);
    v.gain.gain.setTargetAtTime(this.muted ? 0 : g, this.now(), 0.1);
  }

  stopEngines(): void {
    for (const [, v] of this.engines) {
      try {
        v.gain.gain.setTargetAtTime(0, this.now(), 0.05);
      } catch { /* noop */ }
    }
  }

  /* ------------------------------ one-shots --------------------------- */

  private noiseBurst(dur: number, freq0: number, freq1: number, gain: number): void {
    if (!this.ctx || !this.master || this.muted || gain <= 0.01) return;
    const len = Math.ceil(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(freq0, this.now());
    lp.frequency.exponentialRampToValueAtTime(Math.max(30, freq1), this.now() + dur);
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start();
  }

  private blip(freq: number, dur: number, type: OscillatorType, gain: number, sweepTo?: number, delay = 0): void {
    if (!this.ctx || !this.master || this.muted || gain <= 0.01) return;
    const t0 = this.now() + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (sweepTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private fireSound(kind: WeaponId, gain: number): void {
    switch (kind) {
      case 'machinegun':
        this.noiseBurst(0.06, 3000, 800, gain * 0.5);
        this.blip(220, 0.05, 'square', gain * 0.25, 120);
        break;
      case 'rockets':
        this.noiseBurst(0.28, 1200, 300, gain * 0.5);
        break;
      case 'homing':
      case 'guided':
        this.noiseBurst(0.22, 1600, 400, gain * 0.4);
        this.blip(500, 0.15, 'sawtooth', gain * 0.15, 900);
        break;
      case 'cluster':
        this.noiseBurst(0.15, 900, 300, gain * 0.45);
        this.blip(180, 0.12, 'square', gain * 0.2, 90);
        break;
      case 'railgun':
        this.blip(1400, 0.22, 'square', gain * 0.35, 90);
        this.noiseBurst(0.12, 4000, 500, gain * 0.3);
        break;
      case 'bfg':
        this.blip(70, 0.5, 'sine', gain * 0.6, 40);
        this.blip(600, 0.4, 'sawtooth', gain * 0.12, 1800);
        break;
      case 'mine':
        break;
    }
  }

  private explosionSound(gain: number, big: boolean): void {
    this.noiseBurst(big ? 0.9 : 0.45, big ? 900 : 1400, 50, gain * (big ? 1 : 0.65));
    if (big) this.blip(120, 0.6, 'sine', gain * 0.5, 30);
  }

  private moo(gain: number): void {
    if (!this.ctx || !this.master || this.muted || gain <= 0.01) return;
    const t0 = this.now();
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, t0);
    osc.frequency.linearRampToValueAtTime(110, t0 + 0.55);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 9;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 9;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(gain * 0.5, t0 + 0.08);
    g.gain.setValueAtTime(gain * 0.5, t0 + 0.4);
    g.gain.linearRampToValueAtTime(0.001, t0 + 0.6);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + 0.65);
    lfo.stop(t0 + 0.65);
  }

  private fanfare(gain: number): void {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => this.blip(n, 0.14, 'triangle', gain * 0.4, undefined, i * 0.09));
  }

  /** Route a sim event to a sound; `dist` = distance from listener. */
  onEvent(ev: SimEvent, dist: number): void {
    if (!this.ctx) return;
    const g = this.atten(dist);
    switch (ev.t) {
      case 'fire':
        this.fireSound(ev.kind, g);
        break;
      case 'explosion':
        this.explosionSound(g, ev.big);
        break;
      case 'bfgDetonate':
        this.explosionSound(g * 1.2, true);
        this.blip(50, 1.2, 'sine', g * 0.7, 25);
        break;
      case 'hit':
        this.noiseBurst(0.06, 2500, 900, g * 0.25);
        break;
      case 'death':
        this.explosionSound(g, true);
        this.blip(300, 0.5, 'sawtooth', g * 0.2, 45);
        break;
      case 'respawn':
        this.blip(440, 0.15, 'triangle', g * 0.25, 880);
        break;
      case 'horn':
        this.blip(220, 0.28, 'square', g * 0.3);
        this.blip(277, 0.28, 'square', g * 0.3);
        break;
      case 'cowStolen':
        this.moo(g);
        break;
      case 'cowReturned':
        this.blip(660, 0.12, 'triangle', g * 0.3, 990);
        break;
      case 'capture':
        this.fanfare(g);
        this.moo(g * 0.7);
        break;
      case 'streak':
        this.blip(700, 0.08, 'square', g * 0.3);
        this.blip(900, 0.08, 'square', g * 0.3, undefined, 0.08);
        this.blip(1150, 0.12, 'square', g * 0.3, undefined, 0.16);
        break;
      case 'taunt':
        this.blip(340, 0.09, 'square', g * 0.2);
        this.blip(260, 0.12, 'square', g * 0.2, undefined, 0.1);
        break;
      case 'selfDestruct':
        this.blip(880, 0.08, 'square', g * 0.35);
        this.blip(880, 0.08, 'square', g * 0.35, undefined, 0.18);
        this.blip(880, 0.08, 'square', g * 0.35, undefined, 0.36);
        break;
      case 'mineDrop':
        this.blip(500, 0.06, 'square', g * 0.2, 300);
        break;
      case 'gameOver':
        this.fanfare(g);
        this.fanfare(g * 0.8);
        break;
      case 'order':
        this.blip(560, 0.08, 'triangle', g * 0.3, 700);
        break;
    }
  }
}

export function eventPos(ev: SimEvent): Vec2 | null {
  switch (ev.t) {
    case 'fire':
    case 'hit':
    case 'explosion':
    case 'bfgDetonate':
    case 'death':
    case 'respawn':
    case 'cowDropped':
    case 'mineDrop':
      return ev.pos;
    case 'rail':
      return ev.from;
    case 'capture':
    case 'cowStolen':
    case 'cowReturned':
    case 'streak':
    case 'taunt':
    case 'horn':
    case 'selfDestruct':
    case 'order':
    case 'gameOver':
      return null;
  }
}
