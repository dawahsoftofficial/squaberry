// Prices and UK-time helpers for the onboarding screens (safe for client and server components).

export function money(pence: number | null | undefined, currency = 'GBP'): string {
  if (pence == null) return 'Agreed price';
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency, minimumFractionDigits: pence % 100 ? 2 : 0 }).format(pence / 100);
}

export function price(pence: number | null | undefined, billing: string | null | undefined, currency = 'GBP'): string {
  if (pence == null) return 'Agreed price';
  const amount = money(pence, currency);
  return billing === 'month' ? `${amount} / month` : billing === 'year' ? `${amount} / year` : `${amount} one-off`;
}

export const billingLabel = (billing: string | null | undefined) => (billing === 'month' ? 'Monthly' : billing === 'year' ? 'Yearly' : billing === 'one_off' ? 'One-off' : '');

const zone = 'Europe/London';

export function shortDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: zone }).format(new Date(value));
}

export function meetingTime(value: Date | string | null | undefined): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: zone }).format(new Date(value));
}

/** Whole days from today (UK) to a date; negative is in the past. */
export function daysUntil(value: Date | string): number {
  const day = (d: Date) => {
    const [y, m, dd] = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d).split('-').map(Number);
    return Date.UTC(y, m - 1, dd);
  };
  return Math.round((day(new Date(value)) - day(new Date())) / 86_400_000);
}

export function inDays(value: Date | string): string {
  const n = daysUntil(value);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** "YYYY-MM-DD" and "HH:MM" in UK time → the UTC instant. */
export function londonToUtc(date: string, time: string): Date | null {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  if (![y, m, d, h, mi].every(Number.isFinite)) return null;
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess));
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const asLondon = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(guess - (asLondon - guess));
}

/** A UTC instant as UK-time "YYYY-MM-DD" (for date inputs). */
export function londonDateInput(value: Date | string | null | undefined): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(value));
}
