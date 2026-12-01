import { LocalLeaderboard } from './LocalLeaderboard';
import { SupabaseLeaderboard } from './SupabaseLeaderboard';
import type { LevelId } from '../game/levels';
import type { LeaderboardEntry, LeaderboardService, SubmitResult } from './types';
import { takeSubmitSlot } from './validate';

export type { LeaderboardEntry, LeaderboardService, SubmitResult } from './types';

/**
 * Online si hay variables de Supabase; si la red falla, cae a local.
 * El local siempre guarda una copia (para "tu mejor marca" offline).
 */
class ResilientLeaderboard implements LeaderboardService {
  readonly kind: 'local' | 'online';
  constructor(
    private local: LocalLeaderboard,
    private online: SupabaseLeaderboard | null,
  ) {
    this.kind = online ? 'online' : 'local';
  }

  async submit(entry: LeaderboardEntry): Promise<SubmitResult> {
    if (!takeSubmitSlot()) return { ok: false, error: 'Límite de envíos de esta sesión alcanzado.' };
    const localRes = await this.local.submit(entry);
    if (!this.online) return localRes;
    const res = await this.online.submit(entry);
    return res.ok ? res : { ...localRes, error: res.error };
  }

  async top(level: LevelId, limit = 20): Promise<LeaderboardEntry[]> {
    if (this.online) {
      try {
        return await this.online.top(level, limit);
      } catch {
        /* sin red: muestra la local */
      }
    }
    return this.local.top(level, limit);
  }

  async rankOf(level: LevelId, timeMs: number): Promise<number | undefined> {
    return (this.online && (await this.online.rankOf(level, timeMs))) || this.local.rankOf(level, timeMs);
  }
}

export function createLeaderboard(): LeaderboardService {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const online = url && key ? new SupabaseLeaderboard(url, key) : null;
  return new ResilientLeaderboard(new LocalLeaderboard(), online);
}
