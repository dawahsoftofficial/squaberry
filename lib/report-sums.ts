import { hoursOf } from './task-meta';

// The sums, dates and CSV for work reports. No server-only code: the report page works them out as you tick
// tasks and type hours.

export const reportCurrencies = ['GBP', 'EUR', 'USD', 'PKR'] as const;
export const MAX_RATE = 100_000_00; // in pence, an hour

export type ReportLine = { id: number; day: string; title: string; notes: string; person: string; /** Null when nobody has said. */ hours: number | null; amount: number | null };

/** Worked out from the hours as printed, so a client multiplying them gets the same answer. */
export const amountFor = (minutes: number | null, rate: number | null) => (minutes === null || rate === null ? null : Math.round(hoursOf(minutes) * rate));

/** £360.00, not £360: a column of amounts lines up. */
export const exactMoney = (pence: number, currency: string) => new Intl.NumberFormat('en-GB', { style: 'currency', currency, minimumFractionDigits: 2 }).format(pence / 100);

export function totals(lines: ReportLine[]): { hours: number; amount: number } {
  return {
    hours: Math.round(lines.reduce((sum, line) => sum + (line.hours ?? 0), 0) * 100) / 100,
    amount: lines.reduce((sum, line) => sum + (line.amount ?? 0), 0),
  };
}

const part = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
export const dayText = (day: string) => (day ? part(day, { day: 'numeric', month: 'short' }) : '');
export const fullDay = (day: string) => part(day, { day: 'numeric', month: 'long', year: 'numeric' });

/** "December 2026" for a whole month, otherwise "3 to 18 December 2026" or "28 December 2026 to 4 January 2027". */
export function periodText(from: string, to: string): string {
  if (from === to) return fullDay(from);
  const lastOfMonth = new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)), 0)).getUTCDate();
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  if (sameMonth && from.endsWith('-01') && Number(to.slice(8)) === lastOfMonth) return part(from, { month: 'long', year: 'numeric' });
  if (sameMonth) return `${Number(from.slice(8))} to ${fullDay(to)}`;
  return `${from.slice(0, 4) === to.slice(0, 4) ? part(from, { day: 'numeric', month: 'long' }) : fullDay(from)} to ${fullDay(to)}`;
}

/** A cell that a spreadsheet won't run as a formula, whatever someone called their task. */
function cell(value: string | number): string {
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export type ReportColumns = { notes: boolean; people: boolean; hours: boolean; cost: boolean };

export function reportCsv(lines: ReportLine[], columns: ReportColumns, currency: string): string {
  const sum = totals(lines);
  const row = (day: string, title: string, notes: string, person: string, hours: string | number, amount: string) => [
    day, title, ...(columns.notes ? [notes] : []), ...(columns.people ? [person] : []), ...(columns.hours ? [hours] : []), ...(columns.cost ? [amount] : []),
  ].map(cell).join(',');
  const pounds = (pence: number | null) => (pence === null ? '' : (pence / 100).toFixed(2));
  return [
    row('Finished', 'Task', 'Details', 'Who', 'Hours', `Amount (${currency})`),
    ...lines.map(line => row(line.day, line.title, line.notes, line.person, line.hours ?? '', pounds(line.amount))),
    ...(columns.hours || columns.cost ? [row('', 'Total', '', '', sum.hours, pounds(sum.amount))] : []),
  ].join('\r\n');
}
