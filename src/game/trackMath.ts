// Geometría pura de la pista (sin Three) para poder testear la física aparte.
// Coordenadas de pista: s = metros recorridos sobre el eje de la calle, x = lateral (+ a la derecha).
// El eje puede curvarse: `frameAt(s)` da el punto del eje en el mundo y el vector "derecha".

import { LEVELS, type LevelDef, type Span } from './levels';

/** Pista que sigue después de la llegada (frenado). */
export const TRACK_EXTRA = 140;
/** Desde dónde se dibuja el mundo (detrás de la torre). */
export const S_START = -60;

let L: LevelDef = LEVELS[0];

const P2 = 70,
  P3 = 23;
// Primeros metros de calle un poco más empinados (se desvanece).
const STEEP_EXTRA = 0.09,
  STEEP_LEN = 80;
const BADEN_HALF = 7,
  BADEN_DEPTH = 0.8;

export function level(): LevelDef {
  return L;
}
export function trackLength(): number {
  return L.length;
}
export function roadHalf(): number {
  return L.roadHalf;
}
export function trackEnd(): number {
  return L.length + TRACK_EXTRA;
}

/** Pendiente de la calle (positiva = bajada) en s. Antes de s=0 la calle es plana. */
export function gradeAt(s: number): number {
  if (s < 0) return 0;
  const steep = s < STEEP_LEN ? STEEP_EXTRA * (1 - s / STEEP_LEN) : 0;
  const g = L.grade;
  return g.base + g.a2 * Math.sin(s / P2) + g.a3 * Math.sin(s / P3) + steep;
}

/** Hundimiento de los badenes (cruce de arroyo por la calle). */
function badenDip(s: number): number {
  let d = 0;
  for (const b of L.badenes) {
    const u = (s - b) / BADEN_HALF;
    if (u > -1 && u < 1) d -= BADEN_DEPTH * 0.5 * (1 + Math.cos(Math.PI * u));
  }
  return d;
}

/** Altura de la calle en s (integral de -grade, más los badenes). */
export function roadHeight(s: number): number {
  if (s < 0) return 0;
  const sc = Math.min(s, STEEP_LEN);
  const steep = STEEP_EXTRA * (sc - (sc * sc) / (2 * STEEP_LEN));
  const g = L.grade;
  return -(g.base * s + g.a2 * P2 * (1 - Math.cos(s / P2)) + g.a3 * P3 * (1 - Math.cos(s / P3)) + steep) + badenDip(s);
}

// ---------- Largada (igual en todos los niveles) ----------
// Torre de largada: plataforma plana elevada (donde empujan los dos ayudantes) y bajada a 45°
// hasta la calle (s = 0). Arriba y abajo tiene curvas de transición para que no sea un quiebre.
/** Alto de la plataforma sobre la calle. */
export const RAMP_TOP = 5;
const R_TOP = 2; // largo de la curva de arriba (pendiente 0 → 45°)
const R_BOT = 3; // largo de la curva de abajo (45° → 0)
const DROP_LEN = RAMP_TOP + (R_TOP + R_BOT) / 2;
export const PLATFORM_START = -21;
/** Borde de la plataforma: acá empieza la bajada. */
export const PLATFORM_END = -DROP_LEN;
/** Semiancho de la torre (más angosta que la calle). */
export const STRUCT_HALF = 3;

/** Rampa serrucho: arranca apenas termina la bajada. */
export const SAW_START = 1.5;
const TOOTH = 2; // largo de cada diente
const TEETH = 5;
export const SAW_END = SAW_START + TOOTH * TEETH;
export const TOOTH_AMP = 0.3;
export const TOOTH_RISE = TOOTH_AMP / TOOTH;

/** Altura de la bajada sobre la calle (s entre PLATFORM_END y 0). */
function dropHeight(s: number): number {
  const u = s - PLATFORM_END;
  if (u < R_TOP) return RAMP_TOP - (u * u) / (2 * R_TOP);
  if (u < DROP_LEN - R_BOT) return RAMP_TOP - R_TOP / 2 - (u - R_TOP);
  const w = DROP_LEN - u;
  return (w * w) / (2 * R_BOT);
}

function dropSlope(s: number): number {
  const u = s - PLATFORM_END;
  if (u < R_TOP) return u / R_TOP;
  if (u < DROP_LEN - R_BOT) return 1;
  return (DROP_LEN - u) / R_BOT;
}

/** ¿Está s sobre la torre de largada (plataforma o bajada)? */
export function onStartTower(s: number): boolean {
  return s >= PLATFORM_START && s < 0;
}

/** Altura extra sobre la calle: torre de largada y dientes del serrucho. */
export function startRampHeight(s: number): number {
  if (s < PLATFORM_START) return 0;
  if (s < PLATFORM_END) return RAMP_TOP;
  if (s < 0) return dropHeight(s);
  if (s >= SAW_START && s < SAW_END) {
    const frac = ((s - SAW_START) / TOOTH) % 1;
    return TOOTH_AMP * frac; // sube despacio y cae de golpe: serrucho
  }
  return 0;
}

/** Índice del diente del serrucho en s (-1 si no está en el serrucho). */
export function sawToothIndex(s: number): number {
  if (s < SAW_START || s >= SAW_END) return -1;
  return Math.floor((s - SAW_START) / TOOTH);
}

/** Perfil de la bajada para la malla: puntos [s, altura]. */
export function dropProfile(step = 0.25): [number, number][] {
  const pts: [number, number][] = [];
  for (let s = PLATFORM_END; s < 0; s += step) pts.push([s, dropHeight(s)]);
  pts.push([0, 0]);
  return pts;
}

/** Perfil del serrucho (altura absoluta de la superficie): puntos [s, altura]. */
export function sawProfile(): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k < TEETH; k++) {
    const s0 = SAW_START + k * TOOTH;
    const s1 = s0 + TOOTH - 0.02;
    pts.push([s0, roadHeight(s0)], [s1, roadHeight(s1) + TOOTH_AMP * 0.99]);
  }
  pts.push([SAW_END, roadHeight(SAW_END)]);
  return pts;
}

export function surfaceHeight(s: number): number {
  return roadHeight(s) + startRampHeight(s);
}

/** Pendiente usada por la física (en el serrucho se usa la de la calle, los dientes hacen saltar). */
export function surfaceGrade(s: number): number {
  if (s >= PLATFORM_END && s < 0) return dropSlope(s);
  return gradeAt(s);
}

// ---------- Curvas y eje en el mundo ----------
const CURVE_EASE = 14; // metros de transición al entrar y salir de cada curva
const STEP = 0.5;
let cx = new Float32Array(0);
let cz = new Float32Array(0);
let hd = new Float32Array(0);

/** Curvatura (1/m, + izquierda) en s, con entrada y salida suaves. */
export function curvatureAt(s: number): number {
  for (const c of L.curves) {
    if (s <= c.s0 || s >= c.s1) continue;
    const e = Math.min(CURVE_EASE, (c.s1 - c.s0) / 2);
    const w = Math.min(1, (s - c.s0) / e, (c.s1 - s) / e);
    return c.k * w * w * (3 - 2 * w);
  }
  return 0;
}

function buildCenterline(): void {
  const n = Math.ceil((trackEnd() - S_START) / STEP) + 2;
  cx = new Float32Array(n);
  cz = new Float32Array(n);
  hd = new Float32Array(n);
  let x = 0,
    z = -S_START,
    h = 0;
  for (let i = 0; i < n; i++) {
    const s = S_START + i * STEP;
    cx[i] = x;
    cz[i] = z;
    hd[i] = h;
    // Integración del punto medio
    const k = curvatureAt(s + STEP / 2);
    const hm = h + k * (STEP / 2);
    x += -Math.sin(hm) * STEP;
    z += -Math.cos(hm) * STEP;
    h += k * STEP;
  }
}

export interface Frame {
  /** punto del eje */
  x: number;
  z: number;
  /** rumbo (rad): 0 = hacia -Z; positivo gira a la izquierda */
  heading: number;
  /** vector derecha (en XZ) */
  rx: number;
  rz: number;
}

/** Punto del eje y orientación en s. `out` se reutiliza para no generar basura. */
export function frameAt(s: number, out: Frame = { x: 0, z: 0, heading: 0, rx: 1, rz: 0 }): Frame {
  const f = (s - S_START) / STEP;
  const n = cx.length;
  if (f < 0 || f > n - 1) {
    // Fuera de la tabla: sigue en línea recta
    const j = f < 0 ? 0 : n - 1;
    const d = (f - j) * STEP;
    out.heading = hd[j];
    out.x = cx[j] - Math.sin(hd[j]) * d;
    out.z = cz[j] - Math.cos(hd[j]) * d;
  } else {
    const i = Math.min(n - 2, Math.floor(f));
    const t = f - i;
    out.heading = hd[i] + (hd[i + 1] - hd[i]) * t;
    out.x = cx[i] + (cx[i + 1] - cx[i]) * t;
    out.z = cz[i] + (cz[i + 1] - cz[i]) * t;
  }
  out.rx = Math.cos(out.heading);
  out.rz = -Math.sin(out.heading);
  return out;
}

/** ¿El punto del mundo (px, pz) queda lejos de la calle? Revisa el eje entre s±range. */
export function clearOfRoad(px: number, pz: number, s: number, margin: number, range = 110): boolean {
  if (!L.curves.length) return true; // calle recta: lo lateral nunca la pisa
  const lim = (L.roadHalf + margin) ** 2;
  const n = cx.length;
  const i0 = Math.max(0, Math.floor((s - range - S_START) / STEP));
  const i1 = Math.min(n - 1, Math.ceil((s + range - S_START) / STEP));
  for (let i = i0; i <= i1; i += 4) {
    const dx = cx[i] - px,
      dz = cz[i] - pz;
    if (dx * dx + dz * dz < lim) return false;
  }
  return true;
}

/** Cuánto se puede alejar el terreno hacia el lado interno de las curvas cercanas sin cruzarse. */
export function innerReach(s: number, side: number, max: number): number {
  let reach = max;
  for (let d = -40; d <= 40; d += 5) {
    const k = curvatureAt(s + d);
    // k > 0 (izquierda): el centro de la curva queda a la izquierda (side -1)
    if (k !== 0 && Math.sign(k) === -side) reach = Math.min(reach, 0.8 / Math.abs(k));
  }
  return reach;
}

// ---------- Superficie y entorno ----------
const inSpan = (s: number, spans: readonly Span[]) => spans.some((p) => s >= p.s0 && s < p.s1);

export function isGravel(s: number): boolean {
  return inSpan(s, L.gravel);
}

/** Peso 0..1 de "camino de montaña" (con transición de 20 m) y de qué lado está la pared. */
export function mountainAt(s: number): { w: number; wall: number } {
  for (const m of L.mountain) {
    if (s < m.s0 - 20 || s > m.s1 + 20) continue;
    const w = Math.max(0, Math.min(1, (s - (m.s0 - 20)) / 20, (m.s1 + 20 - s) / 20));
    return { w: w * w * (3 - 2 * w), wall: m.wall };
  }
  return { w: 0, wall: 1 };
}

/** Peso 0..1 del cauce bajo el puente (el terreno baja a los costados). */
export function bridgeAt(s: number): number {
  const b = L.bridge;
  if (!b) return 0;
  const mid = (b.s0 + b.s1) / 2,
    half = (b.s1 - b.s0) / 2 + 10;
  const u = Math.abs(s - mid) / half;
  return u >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * u));
}

/** Cambia de nivel: recalcula el eje de la calle. */
export function setTrackLevel(def: LevelDef): void {
  L = def;
  buildCenterline();
}

buildCenterline();
