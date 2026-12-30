import { money, shortDate } from '../../money';
import { accountStatusLabel, type AccountStatus } from '@/lib/connected-apps';
import type { Money, ProductAccount } from '@/lib/product-accounts';

const tones: Record<AccountStatus, string> = { free: 'is-closed', trial: 'is-open', active: 'is-active', past_due: 'is-overdue', paused: 'is-paused', cancelled: 'is-expired' };
export const AccountBadge = ({ status }: { status: AccountStatus }) => <span className={`state-badge ${tones[status]}`}>{accountStatusLabel[status]}</span>;

/** "£29 / month", "Pay as you go", or a dash when the product hasn't said. */
export function accountPrice(account: ProductAccount): string {
  if (account.billing === 'usage') return 'Pay as you go';
  if (account.amount === null) return '—';
  return `${money(account.amount, account.currency)}${account.billing === 'month' ? ' / month' : account.billing === 'year' ? ' / year' : ''}`;
}

/** What happens next with their money, in a few words. */
export function accountNext(account: ProductAccount): { text: string; late?: boolean } {
  if (account.status === 'cancelled') return { text: account.cancelled_at ? `Cancelled ${shortDate(account.cancelled_at)}` : 'Cancelled' };
  if (account.balance !== null && account.balance < 0) return { text: `Owes ${money(-account.balance, account.currency)}`, late: true };
  if (account.status === 'past_due') return { text: account.next_payment_at ? `Due ${shortDate(account.next_payment_at)}` : 'Payment due', late: true };
  if (account.status === 'trial' && account.trial_ends_at) return { text: `Trial ends ${shortDate(account.trial_ends_at)}` };
  if (account.next_payment_at) return { text: `Next payment ${shortDate(account.next_payment_at)}` };
  if (account.balance) return { text: `${money(account.balance, account.currency)} credit left` };
  return { text: '—' };
}

export const moneyList = (amounts: Money[]) => (amounts.length ? amounts.map(item => money(item.amount, item.currency)).join(' + ') : money(0));
