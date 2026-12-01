// Tabla online vía la API REST de Supabase (PostgREST) con fetch: sin dependencias extra.
import type { CarId } from '../config';
import type { LevelId } from '../game/levels';
import type { LeaderboardEntry, LeaderboardService, SubmitResult } from './types';
import { sanitizeName, validateEntry } from './validate';

interface Row {
  level: LevelId | null;
  name: string;
  car: CarId;
  time_ms: number;
  score: number | null;
  created_at: string;
}

export class SupabaseLeaderboard implements LeaderboardService {
  readonly kind = 'online' as const;
  private base: string;

  constructor(
    url: string,
    private key: string,
  ) {
    this.base = `${url.replace(/\/$/, '')}/rest/v1/times`;
  }

  private headers(extra: Record<string, string> = {}): HeadersInit {
    return { apikey: this.key, Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json', ...extra };
  }

  async submit(entry: LeaderboardEntry): Promise<SubmitResult> {
    const e = { ...entry, name: sanitizeName(entry.name) };
    const err = validateEntry(e);
    if (err) return { ok: false, error: err };
    try {
      const res = await fetch(this.base, {
        method: 'POST',
        headers: this.headers({ Prefer: 'return=minimal' }),
        body: JSON.stringify({ level: e.level, name: e.name, car: e.car, time_ms: Math.round(e.timeMs), score: Math.round(e.score) }),
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return { ok: true, rank: await this.rankOf(e.level, e.timeMs) };
    } catch (x) {
      return { ok: false, error: String(x) };
    }
  }

  async top(level: LevelId, limit = 20): Promise<LeaderboardEntry[]> {
    const q = `select=level,name,car,time_ms,score,created_at&level=eq.${level}&order=time_ms.asc,created_at.asc&limit=${limit}`;
    const res = await fetch(`${this.base}?${q}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.json()) as Row[];
    return rows.map((r) => ({ level: r.level ?? level, name: r.name, car: r.car, timeMs: r.time_ms, score: r.score ?? 0, date: r.created_at }));
  }

  async rankOf(level: LevelId, timeMs: number): Promise<number | undefined> {
    try {
      const res = await fetch(`${this.base}?select=time_ms&level=eq.${level}&time_ms=lt.${Math.round(timeMs)}`, {
        method: 'HEAD',
        headers: this.headers({ Prefer: 'count=exact', Range: '0-0' }),
      });
      const range = res.headers.get('content-range'); // "0-0/123" o "*/0"
      const total = range ? Number(range.split('/')[1]) : NaN;
      return Number.isFinite(total) ? total + 1 : undefined;
    } catch {
      return undefined;
    }
  }
}
