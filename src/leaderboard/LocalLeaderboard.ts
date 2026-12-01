import { load, save } from '../util/storage';
import type { LevelId } from '../game/levels';
import type { LeaderboardEntry, LeaderboardService, SubmitResult } from './types';
import { sanitizeName, validateEntry } from './validate';

const KEY = 'vav.leaderboard.v1';
const KEEP_PER_LEVEL = 100;

export class LocalLeaderboard implements LeaderboardService {
  readonly kind = 'local' as const;

  private all(): LeaderboardEntry[] {
    const list = load<LeaderboardEntry[]>(KEY, []);
    return Array.isArray(list)
      ? list.filter((e) => e && typeof e.timeMs === 'number').map((e) => ({ ...e, score: e.score ?? 0, level: e.level ?? 1 })) // las viejas son de Mendiolaza
      : [];
  }

  async submit(entry: LeaderboardEntry): Promise<SubmitResult> {
    const e = { ...entry, name: sanitizeName(entry.name) };
    const err = validateEntry(e);
    if (err) return { ok: false, error: err };
    const list = this.all();
    list.push(e);
    list.sort((a, b) => a.timeMs - b.timeMs);
    const kept = list.filter((x, _i, arr) => arr.filter((y) => y.level === x.level).indexOf(x) < KEEP_PER_LEVEL);
    save(KEY, kept);
    return { ok: true, rank: list.filter((x) => x.level === e.level).indexOf(e) + 1 };
  }

  async top(level: LevelId, limit = 20): Promise<LeaderboardEntry[]> {
    return this.all()
      .filter((e) => e.level === level)
      .slice(0, limit);
  }

  async rankOf(level: LevelId, timeMs: number): Promise<number> {
    return this.all().filter((e) => e.level === level && e.timeMs < timeMs).length + 1;
  }
}
