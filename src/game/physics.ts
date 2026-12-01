// Simulación del auto. Pura (sin Three/DOM) para poder correrla headless.
import { PHYS, ROAD_HALF, type CarStats } from '../config';
import type { ObstacleDef } from './obstacleLayout';
import { STRUCT_HALF, TOOTH_AMP, TOOTH_RISE, onStartTower, sawToothIndex, surfaceGrade } from './trackMath';

export interface CarState {
  s: number;
  x: number;
  h: number; // altura sobre la calle (saltos)
  v: number; // velocidad de avance m/s
  vy: number;
  steer: number; // -1..1 suavizado
  airborne: boolean;
  /** saltito de un diente del serrucho (aterriza sin impulso extra) */
  bounce: boolean;
  scraping: boolean;
}

export type SimEvent =
  | { type: 'hit'; index: number; kind: ObstacleDef['kind'] }
  | { type: 'takeoff' }
  | { type: 'land'; strength: number }
  | { type: 'scrape' }
  | { type: 'bump' };

export function newCarState(s0: number): CarState {
  return { s: s0, x: 0, h: 0, v: 0, vy: 0, steer: 0, airborne: false, bounce: false, scraping: false };
}

const RAMP_H = 0.6; // alto de la rampita
/** Cuánto te frena cada choque (fracción de velocidad que queda). */
const HIT_KEEP: Record<string, number> = { hay: 0.35, bale: 0.5, barrel: 0.55, cone: 0.85 };
/** En la bajada de 45° la gravedad tira más realista (seno del ángulo), con un plus. */
const DROP_GAIN = 1.25;
/** Fracción de velocidad que se pierde por segundo dentro de la espuma. */
const FOAM_DRAG = 0.55;

export interface StepOptions {
  /** frena (después de la llegada) */
  brake?: boolean;
  /** aceleración extra (m/s²): el empuje de los ayudantes en la largada */
  push?: number;
}

/**
 * Avanza la simulación dt segundos (dt de simulación, ya escalado por cámara lenta).
 * `hitMask[i]` marca obstáculos ya chocados (se modifica).
 */
export function step(
  st: CarState,
  car: CarStats,
  input: number,
  dt: number,
  obstacles: readonly ObstacleDef[],
  hitMask: Uint8Array,
  events: SimEvent[],
  opts: StepOptions = {},
): void {
  const brake = opts.brake ?? false;
  // Volante suavizado
  const k = Math.min(1, dt * car.response);
  st.steer += (input - st.steer) * k;

  // Velocidad longitudinal
  const grade = surfaceGrade(st.s);
  const drag = PHYS.drag / (car.top * car.top);
  const tower = onStartTower(st.s);
  const cosA = tower ? 1 / Math.sqrt(1 + grade * grade) : 1;
  const gravity = tower ? 9.81 * grade * cosA * DROP_GAIN : 9.81 * grade * PHYS.gravityGain;
  let a = gravity * car.accel - drag * st.v * st.v + (opts.push ?? 0);
  if (brake) a = -Math.max(6, st.v * 0.9);
  if (st.airborne) a = -drag * st.v * st.v * 0.5;
  st.v = Math.max(brake || opts.push !== undefined ? 0 : 0.5, st.v + a * dt);
  if (!st.airborne && foamAt(st, obstacles) >= 0) st.v *= 1 - FOAM_DRAG * dt;

  // Lateral
  const steerMul = st.airborne ? 0.35 : 1;
  const speedMul = Math.min(1, 0.35 + st.v / 14);
  st.x += st.steer * car.steer * steerMul * speedMul * dt;
  const lim = (tower ? STRUCT_HALF - 0.1 : ROAD_HALF - 0.15) - PHYS.carHalfW;
  st.scraping = false;
  if (Math.abs(st.x) > lim) {
    st.x = Math.sign(st.x) * lim;
    if (!st.airborne && Math.abs(st.steer) > 0.2 && Math.sign(st.steer) === Math.sign(st.x)) {
      st.v *= 1 - PHYS.edgeFriction * dt * 0.5;
      st.scraping = true;
    }
    st.v *= 1 - 0.15 * dt;
  }

  const prevS = st.s;
  st.s += st.v * cosA * dt; // en la bajada, parte de la velocidad es vertical

  // Serrucho: al caer cada diente, el auto da un saltito
  const tPrev = sawToothIndex(prevS);
  if (!st.airborne && tPrev >= 0 && sawToothIndex(st.s) !== tPrev) {
    st.airborne = true;
    st.bounce = true;
    st.h = TOOTH_AMP;
    st.vy = st.v * TOOTH_RISE * 0.7;
    events.push({ type: 'bump' });
  }

  // Salto
  if (st.airborne) {
    st.vy -= PHYS.jumpGravity * dt;
    st.h += st.vy * dt;
    if (st.h <= 0) {
      const strength = Math.min(1, Math.abs(st.vy) / 9);
      st.h = 0;
      st.vy = 0;
      st.airborne = false;
      if (st.bounce) st.bounce = false;
      else {
        st.v *= PHYS.landingBoost;
        events.push({ type: 'land', strength });
      }
    }
  }

  // Colisiones
  let onRamp = false;
  for (let i = 0; i < obstacles.length; i++) {
    if (hitMask[i]) continue;
    const o = obstacles[i];
    if (o.s - o.hl > st.s + PHYS.carHalfL || o.s + o.hl < prevS - PHYS.carHalfL) continue;
    if (Math.abs(o.x - st.x) > o.hw + PHYS.carHalfW) continue;
    if (o.kind === 'smoke' || o.kind === 'foam') continue; // efectos de zona, no choques
    if (o.kind === 'ramp') {
      if (st.airborne || Math.abs(o.x - st.x) > o.hw + 0.3) continue;
      // Sube por la cuña y despega al pasar el borde
      const u = (st.s - (o.s - o.hl)) / (2 * o.hl);
      if (u >= 0 && u < 1) {
        st.h = RAMP_H * u;
        onRamp = true;
      } else if (u >= 1 && prevS <= o.s + o.hl) {
        hitMask[i] = 1;
        st.airborne = true;
        st.vy = 5.2 + st.v * 0.16;
        st.h = RAMP_H;
        events.push({ type: 'takeoff' });
      }
      continue;
    }
    if (st.airborne && st.h > 0.9) continue; // pasás por arriba
    hitMask[i] = 1;
    st.v *= HIT_KEEP[o.kind] ?? 0.6;
    events.push({ type: 'hit', index: i, kind: o.kind });
  }
  if (!st.airborne && !onRamp) st.h = 0;
}

/** ¿Está el auto dentro de una nube de humo? Devuelve el índice o -1. */
export function smokeAt(st: CarState, obstacles: readonly ObstacleDef[]): number {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind !== 'smoke') continue;
    if (Math.abs(o.s - st.s) < o.hl && Math.abs(o.x - st.x) < o.hw + 1.5) return i;
  }
  return -1;
}

/** ¿Está el auto dentro de la espuma loca? Devuelve el índice o -1. */
export function foamAt(st: CarState, obstacles: readonly ObstacleDef[]): number {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind === 'foam' && Math.abs(o.s - st.s) < o.hl) return i;
  }
  return -1;
}
