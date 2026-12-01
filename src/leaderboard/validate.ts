import { CARS, MAX_PLAUSIBLE_MS, MAX_SCORE, MAX_SUBMITS_PER_SESSION, MIN_PLAUSIBLE_MS, MIN_SCORE } from '../config';
import { LEVELS } from '../game/levels';
import type { LeaderboardEntry } from './types';

/** Saca caracteres de control y de HTML, colapsa espacios y recorta a 16. */
export function sanitizeName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f<>"'`\\{}[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}

export function isValidName(name: string): boolean {
  const n = sanitizeName(name);
  return n.length >= 2 && n.length <= 16;
}

export function validateEntry(e: LeaderboardEntry): string | null {
  if (!isValidName(e.name)) return 'Nombre inválido (2 a 16 caracteres).';
  if (!CARS.some((c) => c.id === e.car)) return 'Auto inválido.';
  const lvl = LEVELS.find((l) => l.id === e.level);
  if (!lvl) return 'Nivel inválido.';
  const min = Math.max(MIN_PLAUSIBLE_MS, lvl.minMs);
  if (!Number.isFinite(e.timeMs) || e.timeMs < min || e.timeMs > MAX_PLAUSIBLE_MS) {
    return 'Tiempo no plausible.';
  }
  if (!Number.isInteger(e.score) || e.score < MIN_SCORE || e.score > MAX_SCORE) return 'Puntaje no plausible.';
  return null;
}

const SESSION_KEY = 'vav.submits';

/** Límite de envíos por sesión de navegador. */
export function takeSubmitSlot(): boolean {
  try {
    const n = Number(sessionStorage.getItem(SESSION_KEY) ?? '0');
    if (n >= MAX_SUBMITS_PER_SESSION) return false;
    sessionStorage.setItem(SESSION_KEY, String(n + 1));
    return true;
  } catch {
    return true;
  }
}
