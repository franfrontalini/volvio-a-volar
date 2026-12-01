/** 34000 ms -> "0:34.00" (mismo formato que los reels). */
export function formatTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const cs = Math.floor(safe / 10) % 100;
  const s = Math.floor(safe / 1000) % 60;
  const m = Math.floor(safe / 60000);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/** Diferencia firmada en segundos con 2 decimales. */
export function formatDiff(ms: number): string {
  const s = Math.abs(ms) / 1000;
  return s.toFixed(2).replace('.', ',');
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
}
