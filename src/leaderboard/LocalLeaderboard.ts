import { load, save } from '../util/storage';
import type { LeaderboardEntry, LeaderboardService, SubmitResult } from './types';
import { sanitizeName, validateEntry } from './validate';

const KEY = 'vav.leaderboard.v1';
const KEEP = 100;

export class LocalLeaderboard implements LeaderboardService {
  readonly kind = 'local' as const;

  private all(): LeaderboardEntry[] {
    const list = load<LeaderboardEntry[]>(KEY, []);
    return Array.isArray(list)
      ? list.filter((e) => e && typeof e.timeMs === 'number').map((e) => ({ ...e, score: e.score ?? 0 }))
      : [];
  }

  async submit(entry: LeaderboardEntry): Promise<SubmitResult> {
    const e = { ...entry, name: sanitizeName(entry.name) };
    const err = validateEntry(e);
    if (err) return { ok: false, error: err };
    const list = this.all();
    list.push(e);
    list.sort((a, b) => a.timeMs - b.timeMs);
    save(KEY, list.slice(0, KEEP));
    return { ok: true, rank: list.indexOf(e) + 1 };
  }

  async top(limit = 20): Promise<LeaderboardEntry[]> {
    return this.all().slice(0, limit);
  }

  async rankOf(timeMs: number): Promise<number> {
    return this.all().filter((e) => e.timeMs < timeMs).length + 1;
  }
}
