import i18n, { plural } from './i18n';

const tr = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts);

// USDC has 6 decimals — 1_000_000 wei = $1.00 USDC
export function formatUsdc(weiStr: string): string {
  const dollars = Math.floor(parseInt(weiStr, 10) / 1_000_000);
  if (dollars >= 10_000) return `$${(dollars / 1000).toFixed(0)}k`;
  if (dollars >= 1_000) {
    const formatted = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `$${formatted}`;
  }
  return `$${dollars}`;
}

export function usdcPercent(raisedWei: string, goalWei: string): number {
  const goal = parseInt(goalWei, 10);
  if (!goal) return 0;
  return Math.min(100, Math.round((parseInt(raisedWei, 10) / goal) * 100));
}

export function shortenAddress(addr: string): string {
  if (addr.length < 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function monthShort(d: Date): string {
  return i18n.t('time.monthsShort').split(',')[d.getMonth()];
}

// "Dec 2026" / "dic 2026"
export function formatMonthYear(isoDate: string): string {
  const d = new Date(isoDate);
  return i18n.t('time.monthYear', { month: monthShort(d), year: d.getFullYear() });
}

// "Dec 13, 2026" / "13 dic 2026"
export function formatDate(isoDate: string): string {
  const d = new Date(isoDate);
  return i18n.t('time.fullDate', { month: monthShort(d), day: d.getDate(), year: d.getFullYear() });
}

// Used on campaign cards (Changes1.txt items 1f/1g) to show how long until a
// campaign's deadline. Returns null when there's no deadline set at all (8 of
// 15 campaigns as of 2026-09-27) so callers can hide the line entirely rather
// than show a misleading date.
export function formatTimeLeft(deadline: string | null): string | null {
  if (!deadline) return null;
  const diffMs = new Date(deadline).getTime() - Date.now();
  if (diffMs <= 0) return i18n.t('time.deadlinePassed');
  const days = Math.ceil(diffMs / 86_400_000);
  if (days < 30) return plural(tr, 'time.daysLeft', days);
  const months = Math.round(days / 30.44);
  if (months < 12) return plural(tr, 'time.monthsLeft', months);
  const years = Math.round(days / 365.25);
  return plural(tr, 'time.yearsLeft', years);
}

export function formatTimeAgo(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return i18n.t('time.justNow');
  if (minutes < 60) return i18n.t('time.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return i18n.t('time.hoursAgo', { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return plural(tr, 'time.daysAgo', days);
  const weeks = Math.floor(days / 7);
  return plural(tr, 'time.weeksAgo', weeks);
}
