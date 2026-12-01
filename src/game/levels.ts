// Definición de los 4 niveles (datos puros, sin Three). Todo lo que cambia entre ciudades vive acá.

export type LevelId = 1 | 2 | 3 | 4;

export interface Span {
  s0: number;
  s1: number;
}
/** Curva: k = curvatura (1/radio en metros). Positiva dobla a la izquierda. */
export interface Curve extends Span {
  k: number;
}
/** Tramo de camino de montaña: pared de piedra de un lado (`wall`) y barranco con guardarraíl del otro. */
export interface MountainSpan extends Span {
  wall: -1 | 1;
}

/** Patrones del generador aleatorio de obstáculos. */
export type Pattern = 'hayRow' | 'barrelZig' | 'coneSlalom' | 'smoke' | 'edgeBarrels' | 'tires' | 'rocks' | 'puddles' | 'humps';

export interface LevelLook {
  /** gradiente del cielo, de arriba hacia el horizonte */
  sky: [string, string, string, string];
  fog: number;
  sun: number;
  sunI: number;
  hemi: number;
  grass: number;
  /** colores de las sierras de fondo (lejos, cerca) */
  hills: [number, number];
  /** alto de las sierras de fondo (lejos, cerca) */
  hillH: [number, number];
}

export interface ArchDef {
  s: number;
  label: string;
  color: number;
  banner: string;
}

export interface LevelDef {
  id: LevelId;
  town: string;
  tagline: string;
  /** metros desde la largada (s=0) hasta la bandera */
  length: number;
  seed: number;
  /** tiempo a bajar para la segunda estrella */
  standardMs: number;
  /** tiempo real de la carrera, si existe (solo Mendiolaza: el C-207) */
  realMs?: number;
  /** anti-trampa: menos que esto no se acepta */
  minMs: number;
  roadHalf: number;
  /** pendiente media y ondulaciones */
  grade: { base: number; a2: number; a3: number };
  curves: Curve[];
  gravel: Span[];
  mountain: MountainSpan[];
  slalom?: { start: number; gates: number; gap: number };
  chicane?: { start: number; gates: number; gap: number };
  foam?: number;
  badenes: number[];
  grids: number[];
  bridge?: Span;
  doubleRamp?: number;
  bigJump?: number;
  /** probabilidad de rampita cuando toca (cada 2 bloques como mínimo) */
  rampChance: number;
  /** patrones acumulados: [patrón, hasta] con `hasta` creciente hasta 1 */
  patterns: [Pattern, number][];
  /** separación entre bloques aleatorios */
  gap: [number, number];
  look: LevelLook;
  arches: ArchDef[];
}

const TARDE: LevelLook = {
  sky: ['#3f86c9', '#8cc3ec', '#f3dcb0', '#f5c98a'],
  fog: 0xf0d8b0,
  sun: 0xffe2b0,
  sunI: 2.6,
  hemi: 1.3,
  grass: 0x9fa257,
  hills: [0x8fa6c4, 0xa3b38c],
  hillH: [36, 22],
};

export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    town: 'Mendiolaza',
    tagline: 'La bajada original. Slalom de alfalfa y espuma loca.',
    length: 600,
    seed: 207, // C-207 :)
    standardMs: 34000,
    realMs: 34000,
    minMs: 25000,
    roadHalf: 6,
    grade: { base: 0.1, a2: 0.035, a3: 0.02 },
    curves: [],
    gravel: [],
    mountain: [],
    slalom: { start: 300, gates: 5, gap: 14 },
    foam: 538,
    badenes: [],
    grids: [],
    rampChance: 0.6,
    patterns: [
      ['hayRow', 0.3],
      ['barrelZig', 0.52],
      ['coneSlalom', 0.74],
      ['smoke', 0.88],
      ['edgeBarrels', 1],
    ],
    gap: [16, 24],
    look: TARDE,
    arches: [
      { s: 286, label: 'SLALOM', color: 0xc0392b, banner: '¡ZIGZAG ENTRE LOS PORTONES!' },
      { s: 527, label: 'ESPUMA LOCA', color: 0xe86fb0, banner: '¡AGARRATE QUE VIENE LA ESPUMA!' },
    ],
  },
  {
    id: 2,
    town: 'Unquillo',
    tagline: 'Primeras curvas, el puente del arroyo, ripio y un badén con agua.',
    length: 700,
    seed: 1952,
    standardMs: 40000,
    minMs: 29000,
    roadHalf: 6,
    grade: { base: 0.095, a2: 0.03, a3: 0.02 },
    curves: [
      { s0: 110, s1: 190, k: 1 / 90 },
      { s0: 190, s1: 270, k: -1 / 90 },
      { s0: 480, s1: 545, k: -1 / 70 },
      { s0: 560, s1: 625, k: 1 / 75 },
    ],
    gravel: [{ s0: 335, s1: 470 }],
    mountain: [],
    bridge: { s0: 292, s1: 316 },
    badenes: [420],
    grids: [],
    rampChance: 0.5,
    patterns: [
      ['hayRow', 0.2],
      ['barrelZig', 0.38],
      ['coneSlalom', 0.52],
      ['puddles', 0.72],
      ['smoke', 0.82],
      ['tires', 0.92],
      ['edgeBarrels', 1],
    ],
    gap: [15, 22],
    look: {
      sky: ['#3a83c8', '#93c8ec', '#e9e6c0', '#d9d8a0'],
      fog: 0xe3e2c0,
      sun: 0xfff0c8,
      sunI: 2.5,
      hemi: 1.35,
      grass: 0x7f9a45,
      hills: [0x7d98b8, 0x7f9e6a],
      hillH: [40, 26],
    },
    arches: [
      { s: 280, label: 'EL PUENTE', color: 0x2a3f6b, banner: '¡CRUZANDO EL ARROYO!' },
      { s: 326, label: 'RIPIO', color: 0x8a6a45, banner: '¡TIERRA Y PIEDRITAS: OJO QUE PATINA!' },
    ],
  },
  {
    id: 3,
    town: 'Río Ceballos',
    tagline: 'Camino de sierra: ripio, curvas cerradas, guardaganados y doble rampa.',
    length: 800,
    seed: 1938,
    standardMs: 47000,
    minMs: 34000,
    roadHalf: 5,
    grade: { base: 0.1, a2: 0.03, a3: 0.025 },
    curves: [
      { s0: 60, s1: 110, k: 1 / 55 },
      { s0: 140, s1: 200, k: -1 / 45 },
      { s0: 240, s1: 295, k: 1 / 40 },
      { s0: 325, s1: 375, k: -1 / 32 },
      { s0: 470, s1: 530, k: 1 / 45 },
      { s0: 560, s1: 610, k: -1 / 40 },
      { s0: 650, s1: 700, k: 1 / 35 },
      { s0: 735, s1: 775, k: -1 / 50 },
    ],
    gravel: [{ s0: 90, s1: 820 }],
    mountain: [
      { s0: 30, s1: 415, wall: -1 },
      { s0: 445, s1: 900, wall: 1 },
    ],
    badenes: [],
    grids: [175, 590],
    doubleRamp: 425,
    rampChance: 0.45,
    patterns: [
      ['rocks', 0.25],
      ['humps', 0.4],
      ['hayRow', 0.55],
      ['puddles', 0.68],
      ['barrelZig', 0.8],
      ['tires', 0.92],
      ['smoke', 1],
    ],
    gap: [13, 20],
    look: {
      sky: ['#3d7fc0', '#8fc0e6', '#e8dcc0', '#e2c9a0'],
      fog: 0xe6dac0,
      sun: 0xffe6b8,
      sunI: 2.6,
      hemi: 1.25,
      grass: 0x8e9550,
      hills: [0x7f93b0, 0x8a9a6c],
      hillH: [52, 34],
    },
    arches: [{ s: 405, label: 'DOBLE RAMPA', color: 0xf6c343, banner: '¡DOS VECES A VOLAR!' }],
  },
  {
    id: 4,
    town: 'Villa Allende',
    tagline: 'La final al atardecer: sierra con horquilla y el pueblo con todo junto.',
    length: 960,
    seed: 1982,
    standardMs: 55000,
    minMs: 40000,
    roadHalf: 5.5,
    grade: { base: 0.095, a2: 0.03, a3: 0.02 },
    curves: [
      { s0: 70, s1: 130, k: -1 / 45 },
      { s0: 170, s1: 220, k: 1 / 40 },
      { s0: 260, s1: 340, k: -1 / 30 },
      { s0: 380, s1: 420, k: 1 / 45 },
      { s0: 520, s1: 580, k: 1 / 80 },
      { s0: 630, s1: 690, k: -1 / 80 },
    ],
    gravel: [{ s0: 60, s1: 440 }],
    mountain: [{ s0: 20, s1: 445, wall: 1 }],
    chicane: { start: 560, gates: 3, gap: 12 },
    slalom: { start: 680, gates: 4, gap: 13 },
    bigJump: 800,
    foam: 898,
    badenes: [],
    grids: [230],
    rampChance: 0.5,
    patterns: [
      ['hayRow', 0.18],
      ['rocks', 0.32],
      ['tires', 0.48],
      ['barrelZig', 0.62],
      ['coneSlalom', 0.74],
      ['humps', 0.84],
      ['puddles', 0.94],
      ['smoke', 1],
    ],
    gap: [12, 19],
    look: {
      sky: ['#2f4680', '#b4708a', '#f2a35e', '#f6c27a'],
      fog: 0xf0b88c,
      sun: 0xffb27a,
      sunI: 2.2,
      hemi: 1.05,
      grass: 0x9c9a55,
      hills: [0x6a6f9a, 0x8a7f78],
      hillH: [44, 28],
    },
    arches: [
      { s: 548, label: 'CHICANA', color: 0x222222, banner: '¡ENTRE LAS CUBIERTAS!' },
      { s: 668, label: 'SLALOM', color: 0xc0392b, banner: '¡ZIGZAG ENTRE LOS FARDOS!' },
      { s: 785, label: 'SALTO FINAL', color: 0xf6c343, banner: '¡VOLVÉ A VOLAR!' },
      { s: 887, label: 'ESPUMA LOCA', color: 0xe86fb0, banner: '¡LA ÚLTIMA Y A LA BANDERA!' },
    ],
  },
];

export const levelById = (id: number): LevelDef => LEVELS.find((l) => l.id === id) ?? LEVELS[0];
