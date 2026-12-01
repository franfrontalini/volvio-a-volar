import type { CarId } from '../config';
import type { LevelId } from '../game/levels';

export interface LeaderboardEntry {
  /** nivel (1 Mendiolaza … 4 Villa Allende) */
  level: LevelId;
  name: string;
  car: CarId;
  timeMs: number;
  /** puntos (rampas y portones suman, choques restan) */
  score: number;
  /** ISO 8601 */
  date: string;
}

export interface SubmitResult {
  ok: boolean;
  /** posición 1-based en la tabla (si se pudo calcular) */
  rank?: number;
  error?: string;
}

export interface LeaderboardService {
  readonly kind: 'local' | 'online';
  submit(entry: LeaderboardEntry): Promise<SubmitResult>;
  top(level: LevelId, limit?: number): Promise<LeaderboardEntry[]>;
  /** posición que tendría este tiempo en ese nivel */
  rankOf(level: LevelId, timeMs: number): Promise<number | undefined>;
}
