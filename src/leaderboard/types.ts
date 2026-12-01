import type { CarId } from '../config';

export interface LeaderboardEntry {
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
  top(limit?: number): Promise<LeaderboardEntry[]>;
  /** posición que tendría este tiempo */
  rankOf(timeMs: number): Promise<number | undefined>;
}
