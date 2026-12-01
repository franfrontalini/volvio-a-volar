// Progreso por nivel (en el dispositivo): estrellas, mejor tiempo y desbloqueo.
import { LEVELS, type LevelDef, type LevelId } from './game/levels';
import { load, save } from './util/storage';

const KEY = 'vav.progress.v1';
const OLD_BEST_KEY = 'vav.best'; // versión de un solo nivel

export interface LevelProgress {
  stars: number;
  bestMs: number | null;
  bestScore: number | null;
}

type Progress = Partial<Record<LevelId, LevelProgress>>;

function read(): Progress {
  const p = load<Progress | null>(KEY, null);
  if (p && typeof p === 'object') return p;
  // Migración: el mejor tiempo de la versión anterior es de Mendiolaza
  const old = load<{ timeMs: number } | null>(OLD_BEST_KEY, null);
  if (old && typeof old.timeMs === 'number') {
    return { 1: { stars: starsFor(LEVELS[0], old.timeMs, 0), bestMs: old.timeMs, bestScore: null } };
  }
  return {};
}

/** ⭐ llegar · ⭐⭐ bajar el estándar · ⭐⭐⭐ bajar el estándar con puntos positivos. */
export function starsFor(level: LevelDef, ms: number, score: number): number {
  const beat = ms < level.standardMs;
  return 1 + (beat ? 1 : 0) + (beat && score > 0 ? 1 : 0);
}

export function progressOf(id: LevelId): LevelProgress {
  return read()[id] ?? { stars: 0, bestMs: null, bestScore: null };
}

export function totalStars(): number {
  const p = read();
  return LEVELS.reduce((n, l) => n + (p[l.id]?.stars ?? 0), 0);
}

/** Se abre al terminar el anterior. */
export function isUnlocked(id: LevelId): boolean {
  return id === 1 || progressOf((id - 1) as LevelId).stars > 0;
}

export interface RecordResult {
  stars: number;
  /** estrellas que tenías antes en este nivel */
  prevStars: number;
  newBest: boolean;
  /** se abrió el nivel siguiente con esta carrera */
  unlocked: LevelDef | null;
}

export function recordRun(level: LevelDef, ms: number, score: number): RecordResult {
  const p = read();
  const prev = p[level.id] ?? { stars: 0, bestMs: null, bestScore: null };
  const stars = starsFor(level, ms, score);
  const next = LEVELS.find((l) => l.id === level.id + 1) ?? null;
  const wasUnlocked = next ? isUnlocked(next.id) : true;
  const newBest = prev.bestMs === null || ms < prev.bestMs;
  p[level.id] = {
    stars: Math.max(prev.stars, stars),
    bestMs: newBest ? Math.round(ms) : prev.bestMs,
    bestScore: Math.max(prev.bestScore ?? -Infinity, score),
  };
  save(KEY, p);
  return { stars, prevStars: prev.stars, newBest, unlocked: next && !wasUnlocked ? next : null };
}
