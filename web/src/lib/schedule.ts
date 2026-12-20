// Mesma logica do app (src/services/professionalSchedule.ts)
import type { Business, Professional, ProfDay } from './types';

export const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const parseDateKey = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
export const todayKey = () => toDateKey(new Date());

export const parseDurationMin = (d: unknown, fallback = 60): number => {
  if (typeof d === 'number') return d > 0 ? Math.round(d) : fallback;
  const s = String(d || '').toLowerCase().trim();
  if (!s) return fallback;
  const hm = s.match(/^(\d+):(\d{2})$/);
  if (hm) return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10) || fallback;
  const h = s.match(/^(\d+(?:[.,]\d+)?)\s*h(?:ora)?s?\s*(\d+)?/);
  if (h) {
    const total = Math.round(parseFloat(h[1].replace(',', '.')) * 60) + (h[2] ? parseInt(h[2], 10) : 0);
    return total > 0 ? total : fallback;
  }
  const n = s.match(/(\d+)/);
  return n && parseInt(n[1], 10) > 0 ? parseInt(n[1], 10) : fallback;
};

export const formatDuration = (d: unknown): string => {
  const min = parseDurationMin(d, 0);
  if (!min) return '';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${pad2(m)}` : `${h}h`;
};

/** Janela de trabalho do profissional na data (null = nao atende). */
export const resolveDayWindow = (
  prof: Professional | null | undefined,
  businessWH: Business['workingHours'],
  date: string,
): ProfDay | null => {
  if (prof && Array.isArray(prof.blockedDates) && prof.blockedDates.includes(date)) return null;
  const dayKey = DAY_KEYS[parseDateKey(date).getDay()];
  const schedule = prof?.schedule;
  if (schedule && Object.prototype.hasOwnProperty.call(schedule, dayKey)) {
    const s = schedule[dayKey];
    if (!s || !s.start || !s.end) return null;
    return s;
  }
  const d = businessWH && businessWH[dayKey];
  if (!d || d.open === false || !d.start || !d.end) return null;
  return { start: d.start, end: d.end };
};

/** Proximos dias (hoje + 2 meses). */
export const bookingDays = (): string[] => {
  const out: string[] = [];
  const base = new Date();
  const end = new Date(base.getFullYear(), base.getMonth() + 2, base.getDate());
  for (let d = new Date(base.getFullYear(), base.getMonth(), base.getDate()); d <= end; d.setDate(d.getDate() + 1)) {
    out.push(toDateKey(d));
  }
  return out;
};
