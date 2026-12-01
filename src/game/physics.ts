// Simulación del auto. Pura (sin Three/DOM) para poder correrla headless.
import { PHYS, type CarStats } from '../config';
import { ZONE_KINDS, type ObstacleDef, type ObstacleKind } from './obstacleLayout';
import {
  STRUCT_HALF,
  TOOTH_AMP,
  TOOTH_RISE,
  curvatureAt,
  isGravel,
  onStartTower,
  roadHalf,
  sawToothIndex,
  surfaceGrade,
} from './trackMath';

export interface CarState {
  s: number;
  x: number;
  h: number; // altura sobre la calle (saltos)
  v: number; // velocidad de avance m/s
  vy: number;
  steer: number; // -1..1 suavizado
  airborne: boolean;
  /** saltito de un diente del serrucho o un lomo de burro (aterriza sin impulso extra) */
  bounce: boolean;
  /** velocidad lateral extra (patinada en un charco), m/s */
  slide: number;
  scraping: boolean;
}

export type SimEvent =
  | { type: 'hit'; index: number; kind: ObstacleKind }
  | { type: 'takeoff'; big: boolean }
  | { type: 'land'; strength: number }
  | { type: 'scrape' }
  | { type: 'bump' }
  | { type: 'slip'; index: number }
  | { type: 'rattle' };

export function newCarState(s0: number): CarState {
  return { s: s0, x: 0, h: 0, v: 0, vy: 0, steer: 0, airborne: false, bounce: false, slide: 0, scraping: false };
}

const RAMP_H = 0.6; // alto de la rampita
const BIG_RAMP_H = 1.1;
/** Cuánto te frena cada choque (fracción de velocidad que queda). */
const HIT_KEEP: Partial<Record<ObstacleKind, number>> = { hay: 0.35, bale: 0.5, barrel: 0.55, cone: 0.85, tire: 0.6, rock: 0.45 };
/** Fracción de velocidad que se pierde por segundo dentro de cada zona. */
const ZONE_DRAG: Partial<Record<ObstacleKind, number>> = { foam: 0.55, water: 0.45, grid: 0.12 };
/** En la bajada de 45° la gravedad tira más realista (seno del ángulo), con un plus. */
const DROP_GAIN = 1.25;
/** Las curvas te tiran hacia afuera: deriva lateral = k·v²·DRIFT. */
const DRIFT = 0.3;
/** Ripio: agarra menos y frena más. */
const GRAVEL = { response: 0.6, steer: 0.85, drift: 1.6, roll: 0.75 };

export interface StepOptions {
  /** frena (después de la llegada) */
  brake?: boolean;
  /** aceleración extra (m/s²): el empuje de los ayudantes en la largada */
  push?: number;
}

/**
 * Avanza la simulación dt segundos (dt de simulación, ya escalado por cámara lenta).
 * `hitMask[i]` marca obstáculos ya chocados o zonas ya disparadas (se modifica).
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
  const gravel = !st.airborne && isGravel(st.s);
  // Volante suavizado
  const k = Math.min(1, dt * car.response * (gravel ? GRAVEL.response : 1));
  st.steer += (input - st.steer) * k;

  // Velocidad longitudinal
  const grade = surfaceGrade(st.s);
  const drag = PHYS.drag / (car.top * car.top);
  const tower = onStartTower(st.s);
  const cosA = tower ? 1 / Math.sqrt(1 + grade * grade) : 1;
  const gravity = tower ? 9.81 * grade * cosA * DROP_GAIN : 9.81 * grade * PHYS.gravityGain;
  let a = gravity * car.accel - drag * st.v * st.v + (opts.push ?? 0) - (gravel ? GRAVEL.roll : 0);
  if (brake) a = -Math.max(6, st.v * 0.9);
  if (st.airborne) a = -drag * st.v * st.v * 0.5;
  st.v = Math.max(brake || opts.push !== undefined ? 0 : 0.5, st.v + a * dt);
  if (!st.airborne) {
    const z = zoneAt(st, obstacles);
    if (z >= 0) st.v *= 1 - (ZONE_DRAG[obstacles[z].kind] ?? 0) * dt;
  }

  // Lateral: volante + deriva en las curvas + patinada + traqueteo del ripio
  const steerMul = st.airborne ? 0.35 : 1;
  const speedMul = Math.min(1, 0.35 + st.v / 14);
  st.x += st.steer * car.steer * steerMul * speedMul * (gravel ? GRAVEL.steer : 1) * dt;
  st.x += curvatureAt(st.s) * st.v * st.v * DRIFT * (gravel ? GRAVEL.drift : 1) * (st.airborne ? 0.5 : 1) * dt;
  if (st.slide !== 0) {
    st.x += st.slide * dt;
    st.slide *= Math.exp(-2.5 * dt);
    if (Math.abs(st.slide) < 0.05) st.slide = 0;
  }
  if (gravel) st.x += Math.sin(st.s * 0.9) * Math.sin(st.s * 0.37) * 0.3 * dt * Math.min(2, st.v / 10);
  const lim = (tower ? STRUCT_HALF - 0.1 : roadHalf() - 0.15) - PHYS.carHalfW;
  st.scraping = false;
  if (Math.abs(st.x) > lim) {
    st.x = Math.sign(st.x) * lim;
    if (!st.airborne && Math.abs(st.steer) > 0.2 && Math.sign(st.steer) === Math.sign(st.x)) {
      st.v *= 1 - PHYS.edgeFriction * dt * 0.5;
      st.scraping = true;
    }
    st.v *= 1 - (gravel ? 0.3 : 0.15) * dt;
    st.slide *= 0.5;
  }

  const prevS = st.s;
  st.s += st.v * cosA * dt; // en la bajada, parte de la velocidad es vertical

  // Serrucho: al caer cada diente, el auto da un saltito
  const tPrev = sawToothIndex(prevS);
  if (!st.airborne && tPrev >= 0 && sawToothIndex(st.s) !== tPrev) hop(st, TOOTH_AMP, st.v * TOOTH_RISE * 0.7, events);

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
    if (ZONE_KINDS.has(o.kind)) {
      if (st.airborne && st.h > 0.3) continue;
      // Zonas que actúan una vez al cruzarlas
      if (o.kind === 'puddle' && Math.abs(o.x - st.x) < o.hw + 0.3) {
        hitMask[i] = 1;
        const dir = Math.sin(o.s * 12.9898 + o.x * 78.233) > 0 ? 1 : -1; // determinístico
        st.slide = dir * (2.2 + st.v * 0.12);
        events.push({ type: 'slip', index: i });
      } else if (o.kind === 'hump' && st.s >= o.s && prevS < o.s) {
        hitMask[i] = 1;
        if (st.v > 7) hop(st, 0.15, st.v * 0.13, events);
        else events.push({ type: 'bump' });
      } else if (o.kind === 'grid' && st.s >= o.s - o.hl && prevS < o.s - o.hl) {
        hitMask[i] = 1;
        events.push({ type: 'rattle' });
      }
      continue;
    }
    if (o.kind === 'ramp') {
      if (st.airborne || Math.abs(o.x - st.x) > o.hw + 0.3) continue;
      // Sube por la cuña y despega al pasar el borde
      const rh = o.big ? BIG_RAMP_H : RAMP_H;
      const u = (st.s - (o.s - o.hl)) / (2 * o.hl);
      if (u >= 0 && u < 1) {
        st.h = rh * u;
        onRamp = true;
      } else if (u >= 1 && prevS <= o.s + o.hl) {
        hitMask[i] = 1;
        st.airborne = true;
        st.bounce = false;
        st.vy = o.big ? 7.5 + st.v * 0.18 : 5.2 + st.v * 0.16;
        st.h = rh;
        events.push({ type: 'takeoff', big: !!o.big });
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

function hop(st: CarState, h: number, vy: number, events: SimEvent[]): void {
  st.airborne = true;
  st.bounce = true;
  st.h = h;
  st.vy = vy;
  events.push({ type: 'bump' });
}

/** Índice de la zona con arrastre (espuma, badén, guardaganado) donde está el auto, o -1. */
function zoneAt(st: CarState, obstacles: readonly ObstacleDef[]): number {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (ZONE_DRAG[o.kind] === undefined) continue;
    if (Math.abs(o.s - st.s) < o.hl) return i;
  }
  return -1;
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

/** ¿Está el auto dentro de una zona de este tipo (de todo el ancho)? Devuelve el índice o -1. */
export function zoneOfKind(st: CarState, obstacles: readonly ObstacleDef[], kind: ObstacleKind): number {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind === kind && Math.abs(o.s - st.s) < o.hl) return i;
  }
  return -1;
}
