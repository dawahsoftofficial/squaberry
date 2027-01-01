'use server';

import { requireAdmin } from '@/lib/auth';
import { MAX_RATE, reportCurrencies } from '@/lib/report-sums';
import { setProjectRate } from '@/lib/work-report';

/** Keeps a project's hourly rate, so it's there for its next report. */
export async function saveRateAction(projectId: number, pence: number | null, currency: string): Promise<boolean> {
  await requireAdmin('reports');
  if (!Number.isInteger(projectId) || projectId < 1) return false;
  if (pence !== null && !(Number.isInteger(pence) && pence >= 0 && pence <= MAX_RATE)) return false;
  if (!(reportCurrencies as readonly string[]).includes(currency)) return false;
  await setProjectRate(projectId, pence, currency);
  return true;
}
