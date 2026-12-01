// Layout determinístico de obstáculos por nivel (sin Three).
import { mulberry32, pick, randRange } from '../util/rng';
import type { LevelDef, Pattern } from './levels';
import { dropLength } from './trackMath';

export type ObstacleKind =
  | 'hay'
  | 'barrel'
  | 'cone'
  | 'smoke'
  | 'ramp'
  | 'bale'
  | 'foam'
  | 'tire'
  | 'rock'
  | 'puddle'
  | 'hump'
  | 'water'
  | 'grid';

/** Zonas: no se chocan, tienen efecto mientras estás adentro (o al cruzarlas). */
export const ZONE_KINDS: ReadonlySet<ObstacleKind> = new Set(['smoke', 'foam', 'puddle', 'hump', 'water', 'grid']);

export interface ObstacleDef {
  kind: ObstacleKind;
  s: number;
  x: number;
  /** semi-ancho y semi-largo del área de colisión */
  hw: number;
  hl: number;
  /** color de humo (solo smoke) */
  color?: number;
  /** rampa grande del salto final */
  big?: boolean;
}

const SIZE: Record<ObstacleKind, [number, number]> = {
  hay: [0.75, 0.6],
  barrel: [0.45, 0.45],
  cone: [0.25, 0.25],
  smoke: [4.5, 6],
  ramp: [1.5, 1.6],
  bale: [0.6, 0.45],
  foam: [0, 7], // ancho 0 = toda la calle
  tire: [0.55, 0.55],
  rock: [0.7, 0.6],
  puddle: [1.3, 1.6],
  hump: [0, 0.5],
  water: [0, 5],
  grid: [0, 1.4],
};

/** Portón: hay que pasar por el lado libre (slalom de fardos o chicana de cubiertas). */
export interface Gate {
  s: number;
  /** lado bloqueado (-1 izquierda, 1 derecha). Se pasa por el otro. */
  side: number;
  kind: 'bale' | 'tire';
}

export function buildGates(level: LevelDef): Gate[] {
  const out: Gate[] = [];
  const add = (g: LevelDef['slalom'], kind: Gate['kind']) => {
    if (!g) return;
    for (let i = 0; i < g.gates; i++) out.push({ s: g.start + i * g.gap, side: i % 2 === 0 ? 1 : -1, kind });
  };
  add(level.chicane, 'tire');
  add(level.slalom, 'bale');
  return out.sort((a, b) => a.s - b.s);
}

const SMOKE_COLORS = [0x74acdf, 0xffffff, 0xf6c343, 0xe86fb0, 0x7ed36f, 0xff8a3d];

export function buildLayout(level: LevelDef): ObstacleDef[] {
  const rh = level.roadHalf;
  const sc = rh / 6;
  const LANES = [-4.2, -2.1, 0, 2.1, 4.2].map((l) => l * sc);
  const mk = (kind: ObstacleKind, s: number, x: number, color?: number): ObstacleDef => {
    const [hw, hl] = SIZE[kind];
    return { kind, s, x, hw: hw || rh, hl, color };
  };

  // Zonas reservadas para los tramos fijos (el generador no pone nada ahí)
  const reserved: [number, number][] = [];
  for (const g of [level.slalom, level.chicane]) if (g) reserved.push([g.start - 22, g.start + (g.gates - 1) * g.gap + 20]);
  if (level.foam !== undefined) reserved.push([level.foam - 24, level.foam + 18]);
  if (level.bridge) reserved.push([level.bridge.s0 - 16, level.bridge.s1 + 8]);
  for (const b of level.badenes) reserved.push([b - 20, b + 14]);
  for (const g of level.grids) reserved.push([g - 14, g + 10]);
  if (level.doubleRamp !== undefined) reserved.push([level.doubleRamp - 22, level.doubleRamp + 52]);
  if (level.bigJump !== undefined) reserved.push([level.bigJump - 24, level.bigJump + 40]);
  reserved.sort((a, b) => a[0] - b[0]);

  const r = mulberry32(level.seed);
  const out: ObstacleDef[] = [];
  let s = 45;
  let sinceRamp = 0;
  const end = level.length - 25;
  const patternOf = (roll: number): Pattern =>
    (level.patterns.find(([, upTo]) => roll < upTo) ?? level.patterns[level.patterns.length - 1])[0];

  while (s < end) {
    const zone = reserved.find(([a, b]) => s >= a && s < b);
    if (zone) {
      s = zone[1];
      continue;
    }
    const roll = r();
    sinceRamp++;
    if (sinceRamp >= 2 && roll < level.rampChance) {
      // Rampita: la mecánica estrella. A veces escoltada por conos.
      sinceRamp = 0;
      const x = pick(r, [-2.6, 0, 2.6].map((l) => l * Math.min(1, sc + 0.1)));
      out.push(mk('ramp', s, x));
      if (r() < 0.6) out.push(mk('cone', s - 1, x - 2.3), mk('cone', s - 1, x + 2.3));
      // Después del salto, algo para esquivar al aterrizar.
      out.push(mk(r() < 0.5 ? 'hay' : 'barrel', s + 18, pick(r, LANES.filter((l) => Math.abs(l - x) > 1.5))));
      s += randRange(r, 30, 36);
      continue;
    }
    switch (patternOf(roll)) {
      case 'hayRow': {
        // Fila de fardos dejando un hueco.
        const gap = Math.floor(r() * LANES.length);
        LANES.forEach((l, i) => {
          if (Math.abs(i - gap) > 1 && r() < 0.75) out.push(mk('hay', s, l));
        });
        break;
      }
      case 'barrelZig': {
        const n = 2 + Math.floor(r() * 2);
        for (let i = 0; i < n; i++) out.push(mk('barrel', s + i * 7, (i % 2 === 0 ? -1 : 1) * randRange(r, 1, 3.8) * sc));
        s += (n - 1) * 7;
        break;
      }
      case 'coneSlalom': {
        const side = r() < 0.5 ? -1 : 1;
        for (let i = 0; i < 5; i++) out.push(mk('cone', s + i * 4.5, side * (i % 2 === 0 ? 1.6 : -1.6)));
        s += 18;
        break;
      }
      case 'smoke': {
        // Nube de humo de colores (no frena, tapa la vista) + un fardo escondido.
        const x = randRange(r, -2, 2) * sc;
        out.push(mk('smoke', s, x, pick(r, SMOKE_COLORS)));
        if (r() < 0.7) out.push(mk('hay', s + 9, pick(r, LANES)));
        s += 6;
        break;
      }
      case 'edgeBarrels':
        out.push(mk('barrel', s, -rh + 1.2), mk('barrel', s, rh - 1.2), mk('hay', s + 6, randRange(r, -1, 1)));
        s += 6;
        break;
      case 'tires': {
        // Pilas de cubiertas en dos carriles separados.
        const a = Math.floor(r() * LANES.length);
        const b = (a + 2 + Math.floor(r() * 2)) % LANES.length;
        out.push(mk('tire', s, LANES[a]), mk('tire', s + 3, LANES[b]));
        s += 3;
        break;
      }
      case 'rocks': {
        // Piedras caídas de la ladera.
        const n = 1 + Math.floor(r() * 2);
        for (let i = 0; i < n; i++) out.push(mk('rock', s + i * 5, randRange(r, -rh + 1.3, rh - 1.3)));
        s += (n - 1) * 5;
        break;
      }
      case 'puddles': {
        // Charcos: patinás para un costado.
        out.push(mk('puddle', s, pick(r, LANES)));
        if (r() < 0.5) out.push(mk('puddle', s + 8, pick(r, LANES)));
        s += 8;
        break;
      }
      case 'humps':
        // Lomo de burro: a toda velocidad, saltito.
        out.push(mk('hump', s, 0));
        if (r() < 0.5) {
          out.push(mk('hump', s + 9, 0));
          s += 9;
        }
        break;
    }
    s += randRange(r, level.gap[0], level.gap[1]);
  }

  // Bajadas largas de la torre: conos alternados para maniobrar mientras cae
  const st = level.start;
  const drop = dropLength(st.top, st.slope);
  if (drop > 12) {
    let side = 1;
    for (let s = -drop + 4.5; s < -3; s += 4.5, side = -side) out.push(mk('cone', s, side * st.half * 0.42));
  }

  // Tramos fijos
  for (const g of buildGates(level)) {
    if (g.kind === 'bale') {
      // Slalom: pared de fardos de alfalfa desde el centro hasta la valla.
      for (let x = 1.1; x < rh - 0.3; x += 1.2) out.push(mk('bale', g.s, g.side * x));
    } else {
      // Chicana: pared de cubiertas apiladas.
      for (let x = 1.0; x < rh - 0.2; x += 1.1) out.push(mk('tire', g.s, g.side * x));
    }
  }
  if (level.foam !== undefined) out.push(mk('foam', level.foam, 0));
  for (const b of level.badenes) out.push(mk('water', b, 0));
  for (const g of level.grids) out.push(mk('grid', g, 0));
  if (level.doubleRamp !== undefined) {
    out.push(mk('ramp', level.doubleRamp, 0), mk('ramp', level.doubleRamp + 30, 0));
    out.push(mk('cone', level.doubleRamp - 1, -2.3), mk('cone', level.doubleRamp - 1, 2.3));
  }
  if (level.bigJump !== undefined) out.push({ ...mk('ramp', level.bigJump, 0), hw: 2.4, hl: 2.4, big: true });
  return out;
}
