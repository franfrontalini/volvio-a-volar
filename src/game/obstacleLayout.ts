// Layout determinístico de obstáculos (sin Three).
import { ROAD_HALF, TRACK_LENGTH, TRACK_SEED } from '../config';
import { mulberry32, pick, randRange } from '../util/rng';

export type ObstacleKind = 'hay' | 'barrel' | 'cone' | 'smoke' | 'ramp' | 'bale' | 'foam';

export interface ObstacleDef {
  kind: ObstacleKind;
  s: number;
  x: number;
  /** semi-ancho y semi-largo del área de colisión */
  hw: number;
  hl: number;
  /** color de humo (solo smoke) */
  color?: number;
}

const SIZE: Record<ObstacleKind, [number, number]> = {
  hay: [0.75, 0.6],
  barrel: [0.45, 0.45],
  cone: [0.25, 0.25],
  smoke: [4.5, 6],
  ramp: [1.5, 1.6],
  bale: [0.6, 0.45],
  foam: [ROAD_HALF, 7],
};

// ---------- Tramos fijos ----------
/** Slalom de portones: hay que pasar por el lado libre de cada portón, alternando. */
export const SLALOM_START = 300;
export const SLALOM_GATES = 5;
export const SLALOM_GAP = 14;
/** Espuma loca: ocupa todo el ancho, hacia el final. Obligatorio atravesarla. */
export const FOAM_S = TRACK_LENGTH - 62;

export interface Gate {
  s: number;
  /** lado bloqueado (-1 izquierda, 1 derecha). Se pasa por el otro. */
  side: number;
}

export function buildGates(): Gate[] {
  return Array.from({ length: SLALOM_GATES }, (_, i) => ({
    s: SLALOM_START + i * SLALOM_GAP,
    side: i % 2 === 0 ? 1 : -1,
  }));
}

/** Zonas reservadas donde el generador aleatorio no pone nada. */
const RESERVED: [number, number][] = [
  [SLALOM_START - 22, SLALOM_START + (SLALOM_GATES - 1) * SLALOM_GAP + 20],
  [FOAM_S - 24, FOAM_S + 18],
];

const SMOKE_COLORS = [0x74acdf, 0xffffff, 0xf6c343, 0xe86fb0, 0x7ed36f, 0xff8a3d];
const LANES = [-4.2, -2.1, 0, 2.1, 4.2];

function mk(kind: ObstacleKind, s: number, x: number, color?: number): ObstacleDef {
  const [hw, hl] = SIZE[kind];
  return { kind, s, x, hw, hl, color };
}

export function buildLayout(seed = TRACK_SEED): ObstacleDef[] {
  const r = mulberry32(seed);
  const out: ObstacleDef[] = [];
  let s = 45;
  let sinceRamp = 0;
  const end = TRACK_LENGTH - 25;

  while (s < end) {
    const zone = RESERVED.find(([a, b]) => s >= a && s < b);
    if (zone) {
      s = zone[1];
      continue;
    }
    const roll = r();
    sinceRamp++;
    if (sinceRamp >= 2 && roll < 0.6) {
      // Rampita: la mecánica estrella. A veces escoltada por conos.
      sinceRamp = 0;
      const x = pick(r, [-2.6, 0, 2.6]);
      out.push(mk('ramp', s, x));
      if (r() < 0.6) {
        out.push(mk('cone', s - 1, x - 2.3), mk('cone', s - 1, x + 2.3));
      }
      // Después del salto, algo para esquivar al aterrizar.
      out.push(mk(r() < 0.5 ? 'hay' : 'barrel', s + 18, pick(r, LANES.filter((l) => Math.abs(l - x) > 1.5))));
      s += randRange(r, 30, 36);
      continue;
    }
    if (roll < 0.3) {
      // Fila de fardos dejando un hueco.
      const gap = Math.floor(r() * LANES.length);
      LANES.forEach((l, i) => {
        if (Math.abs(i - gap) > 1 && r() < 0.75) out.push(mk('hay', s, l));
      });
    } else if (roll < 0.52) {
      // Barriles en zigzag.
      const n = 2 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        out.push(mk('barrel', s + i * 7, (i % 2 === 0 ? -1 : 1) * randRange(r, 1, 3.8)));
      }
      s += (n - 1) * 7;
    } else if (roll < 0.74) {
      // Slalom de conos.
      const side = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < 5; i++) out.push(mk('cone', s + i * 4.5, side * (i % 2 === 0 ? 1.6 : -1.6)));
      s += 18;
    } else if (roll < 0.88) {
      // Nube de humo de colores (no frena, tapa la vista) + un fardo escondido.
      const x = randRange(r, -2, 2);
      out.push(mk('smoke', s, x, pick(r, SMOKE_COLORS)));
      if (r() < 0.7) out.push(mk('hay', s + 9, pick(r, LANES)));
      s += 6;
    } else {
      // Par de barriles en los bordes + fardo al medio.
      out.push(mk('barrel', s, -ROAD_HALF + 1.2), mk('barrel', s, ROAD_HALF - 1.2), mk('hay', s + 6, randRange(r, -1, 1)));
      s += 6;
    }
    s += randRange(r, 16, 24);
  }

  // Slalom: cada portón es una pared de fardos de alfalfa desde el centro hasta la valla.
  for (const g of buildGates()) {
    for (let x = 1.1; x < ROAD_HALF - 0.3; x += 1.2) out.push(mk('bale', g.s, g.side * x));
  }
  // Espuma loca (todo el ancho)
  out.push(mk('foam', FOAM_S, 0));
  return out;
}
