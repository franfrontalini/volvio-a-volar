// Constantes del juego. Todo lo "tuneable" vive acá.

export const TRACK_SEED = 207; // C-207 :)
export const TRACK_LENGTH = 600; // metros desde la largada (s=0) hasta la bandera
export const TRACK_EXTRA = 140; // pista que sigue después de la llegada (frenado)
export const ROAD_HALF = 6; // media calle (12 m de ancho)
export const REAL_TIME_MS = 34000; // la bajada real del C-207

export const COLORS = {
  olive: 0x5f7a32,
  oliveDark: 0x435a22,
  sand: 0xc49a5c,
  celeste: 0x74acdf,
  white: 0xf6f6f2,
  sun: 0xf6c343,
  asphalt: 0x3a3b3f,
  red: 0xc0392b,
};

export type CarId = 'a4' | 'pava' | 'alfajor';

export interface CarStats {
  id: CarId;
  name: string;
  tagline: string;
  /** multiplicador de velocidad máxima */
  top: number;
  /** multiplicador de aceleración por pendiente */
  accel: number;
  /** velocidad lateral máxima (m/s) */
  steer: number;
  /** qué tan rápido responde el volante (1/s) */
  response: number;
  /** barras de 1 a 5 para el carrusel */
  bars: { vel: number; manejo: number };
}

export const CARS: readonly CarStats[] = [
  {
    id: 'a4',
    name: 'A-4 C-207',
    tagline: 'El original. Equilibrado, como un numeral de hierro.',
    top: 1.0,
    accel: 1.0,
    steer: 8.5,
    response: 9,
    bars: { vel: 4, manejo: 4 },
  },
  {
    id: 'pava',
    name: 'La Pava Turbo',
    tagline: 'Hierve rápido… y dobla como una pava.',
    top: 1.07,
    accel: 1.05,
    steer: 6.4,
    response: 5.5,
    bars: { vel: 5, manejo: 2 },
  },
  {
    id: 'alfajor',
    name: 'El Alfajor',
    tagline: 'Lento pero ágil. Relleno de dulce de leche.',
    top: 0.93,
    accel: 0.95,
    steer: 11,
    response: 13,
    bars: { vel: 2, manejo: 5 },
  },
] as const;

export const carById = (id: string): CarStats => CARS.find((c) => c.id === id) ?? CARS[0];

/** Física de la bajada. */
export const PHYS = {
  gravityGain: 3.15, // amplifica g*pendiente para que la bajada sea ágil
  drag: 0.0062, // resistencia ~ v^2
  startSpeed: 3.5,
  jumpGravity: 22,
  landingBoost: 1.07,
  edgeFriction: 0.9, // fracción de velocidad perdida por segundo raspando la valla
  carHalfW: 0.85,
  carHalfL: 1.7,
};

/** Validación anti-trampa básica (cliente). El SQL replica el mínimo. */
export const MIN_PLAUSIBLE_MS = 25000;
export const MAX_PLAUSIBLE_MS = 10 * 60 * 1000;
export const MAX_SUBMITS_PER_SESSION = 15;

/** Puntos: positivos por rampas y portones limpios, negativos por llevarte puesto algo. */
export const POINTS = {
  ramp: 100,
  gate: 50,
  hay: -50,
  barrel: -40,
  bale: -30,
  cone: -20,
} as const;
export const MIN_SCORE = -5000;
export const MAX_SCORE = 5000;
