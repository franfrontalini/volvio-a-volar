// Geometría pura de la pista (sin Three) para poder testear la física aparte.
// Coordenadas de pista: s = metros recorridos (hacia -Z en el mundo), x = lateral.

const G1 = 0.1,
  A2 = 0.035,
  P2 = 70,
  A3 = 0.02,
  P3 = 23;
// Primeros metros de calle un poco más empinados (se desvanece).
const STEEP_EXTRA = 0.09,
  STEEP_LEN = 80;

/** Pendiente de la calle (positiva = bajada) en s. Antes de s=0 la calle es plana. */
export function gradeAt(s: number): number {
  if (s < 0) return 0;
  const steep = s < STEEP_LEN ? STEEP_EXTRA * (1 - s / STEEP_LEN) : 0;
  return G1 + A2 * Math.sin(s / P2) + A3 * Math.sin(s / P3) + steep;
}

/** Altura de la calle en s (integral de -grade). */
export function roadHeight(s: number): number {
  if (s < 0) return 0;
  const sc = Math.min(s, STEEP_LEN);
  const steep = STEEP_EXTRA * (sc - (sc * sc) / (2 * STEEP_LEN));
  return -(G1 * s + A2 * P2 * (1 - Math.cos(s / P2)) + A3 * P3 * (1 - Math.cos(s / P3)) + steep);
}

// ---------- Largada ----------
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
