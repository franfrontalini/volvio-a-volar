// Efectos generados con Web Audio API. Sin archivos ni música con derechos.
import { load, save } from '../util/storage';

const MUTE_KEY = 'vav.muted';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private wind: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private crowd: { gain: GainNode } | null = null;
  private roll: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  muted = load<boolean>(MUTE_KEY, false);

  /** Llamar desde un gesto del usuario (iOS lo exige). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startLoops();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    save(MUTE_KEY, this.muted);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  private startLoops(): void {
    const ctx = this.ctx!;
    const mk = (type: BiquadFilterType, freq: number, q = 1) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master!);
      src.start();
      return { src, gain, filter };
    };
    this.wind = mk('bandpass', 700, 0.8);
    this.crowd = mk('bandpass', 1100, 0.6);
    this.roll = mk('lowpass', 300, 0.7);
  }

  beep(freq: number, dur = 0.18, vol = 0.35): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.setValueAtTime(vol, t + dur - 0.04);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  impact(strength = 1): void {
    if (!this.ctx || !this.noise) return;
    const t = this.ctx.currentTime;
    // Golpe sordo
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.6 * strength, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(og).connect(this.master!);
    o.start(t);
    o.stop(t + 0.3);
    // Crujido
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.45 * strength, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    n.connect(f).connect(ng).connect(this.master!);
    n.start(t, Math.random());
    n.stop(t + 0.25);
  }

  /** Golpe metálico hueco (barril). */
  clang(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [f, v] of [
      [310, 0.25],
      [467, 0.15],
      [780, 0.08],
    ]) {
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 0.55);
    }
    this.impact(0.6);
  }

  /** Espuma: chapoteo suave (ruido filtrado que baja). */
  squish(): void {
    if (!this.ctx || !this.noise) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    n.connect(f).connect(g).connect(this.master!);
    n.start(t, Math.random());
    n.stop(t + 0.75);
  }

  /** Guardaganado: traqueteo metálico rápido. */
  rattle(): void {
    if (!this.ctx) return;
    for (let i = 0; i < 7; i++) setTimeout(() => this.impact(0.22), i * 45);
    this.beep(180, 0.3, 0.06);
  }

  /** Ding de puntos (agudo si suma, grave si resta). */
  point(positive: boolean): void {
    if (positive) {
      this.beep(988, 0.08, 0.18);
      setTimeout(() => this.beep(1319, 0.12, 0.18), 70);
    } else {
      this.beep(220, 0.14, 0.15);
    }
  }

  whoosh(): void {
    if (!this.ctx || !this.wind) return;
    const t = this.ctx.currentTime;
    const g = this.wind.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.5, t + 0.15);
    g.linearRampToValueAtTime(0.0, t + 1.3);
    this.wind.filter.frequency.setValueAtTime(500, t);
    this.wind.filter.frequency.linearRampToValueAtTime(1400, t + 0.6);
  }

  /** Intensidad de la tribuna 0..1 (se suaviza). */
  setCrowd(level: number): void {
    if (!this.ctx || !this.crowd) return;
    this.crowd.gain.gain.setTargetAtTime(level * 0.22, this.ctx.currentTime, 0.4);
  }

  cheer(): void {
    if (!this.ctx || !this.crowd) return;
    const t = this.ctx.currentTime;
    const g = this.crowd.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.45, t + 0.3);
    g.setTargetAtTime(0.12, t + 1.8, 1.2);
  }

  /** Ruido de rodado según velocidad (m/s). En el ripio suena más fuerte y más áspero. */
  setRoll(v: number, gravel = false): void {
    if (!this.ctx || !this.roll) return;
    const t = this.ctx.currentTime;
    this.roll.gain.gain.setTargetAtTime(Math.min(gravel ? 0.4 : 0.25, v * (gravel ? 0.018 : 0.01)), t, 0.1);
    this.roll.filter.frequency.setTargetAtTime((gravel ? 500 : 150) + v * (gravel ? 40 : 18), t, 0.1);
  }
}
