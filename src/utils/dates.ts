export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return toISODate(new Date());
}

export function addDaysISO(offsetDays: number, baseISO?: string): string {
  const base = baseISO ? parseISODate(baseISO) : new Date();
  base.setDate(base.getDate() + offsetDays);
  return toISODate(base);
}

export function parseISODate(iso: string): Date {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) {
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function diffDaysFromToday(iso: string): number {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return NaN;
  const today = parseISODate(getTodayISO());
  const target = parseISODate(iso);
  const ms = target.getTime() - today.getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const diff = diffDaysFromToday(iso);
  if (Number.isNaN(diff)) return '—';
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const d = parseISODate(iso);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function formatDueLabel(iso: string, status: 'paid' | 'unpaid'): string {
  if (status === 'paid') {
    return `Due ${formatShortDate(iso)}`;
  }
  const diff = diffDaysFromToday(iso);
  if (Number.isNaN(diff)) return 'Due —';
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  if (diff < 0) return `${Math.abs(diff)}d overdue`;
  return `Due in ${diff}d`;
}

export function formatFullDate(iso?: string): string {
  if (!iso) return '—';
  const d = parseISODate(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getTermDays(termMonths: 1 | 3 | 6 | 12): number {
  if (termMonths === 3) return 90;
  if (termMonths === 6) return 180;
  if (termMonths === 12) return 365;
  return 30;
}

export function formatTermLabel(termMonths: 1 | 3 | 6 | 12, short = false): string {
  if (short) return `${termMonths} mo`;
  return termMonths === 1 ? '1 Month' : `${termMonths} Months`;
}

export function computeBillValidity(
  termMonths: 1 | 3 | 6 | 12,
  currentDueDate?: string
): { validFrom: string; validTill: string } {
  const today = getTodayISO();
  // If customer pays before their due date, extend from their due date so no days are lost
  const validFrom =
    currentDueDate && diffDaysFromToday(currentDueDate) > 0
      ? currentDueDate
      : today;
  const validTill = addDaysISO(getTermDays(termMonths), validFrom);
  return { validFrom, validTill };
}

export function formatTimeAgo(timestamp: string): string {
  const t = new Date(timestamp).getTime();
  if (Number.isNaN(t)) return '—';
  const diffMs = Date.now() - t;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

export function formatExactDateTime(timestamp?: string): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} · ${timePart}`;
}
