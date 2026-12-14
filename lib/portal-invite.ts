import 'server-only';
import { sendCustomerEmail } from './mail';
import { createPortalInvite, getClient, listPortalUsers, logActivity, portalUrl } from './onboarding';

/** Emails a portal user a one-time sign-in link (24 hours) to their Squaberry account. */
export async function sendPortalInviteEmail(userId: number, clientId: number, actor?: string): Promise<boolean> {
  const users = await listPortalUsers(clientId);
  const user = users.find(item => item.id === userId);
  const client = await getClient(clientId);
  if (!user || !client) return false;
  const token = await createPortalInvite(user.id);
  const first = user.name.trim().split(/\s+/)[0] || 'there';
  const host = portalUrl().replace(/^https?:\/\//, '');
  await sendCustomerEmail({
    to: { name: user.name, email: user.email },
    subject: 'Your Squaberry account is ready',
    heading: `Welcome aboard, ${first}`,
    paragraphs: [`Your Squaberry account for ${client.organisation} is ready. Follow your setup, see your invoices and reach the team, all in one place.`],
    button: { label: 'Open my account', url: `${portalUrl()}/auth?token=${encodeURIComponent(token)}` },
    fine: `This button signs you in once and works for 24 hours. After that, sign in at ${host} with this email address.`,
  });
  await logActivity({ clientId, actor, action: 'portal_invite', detail: user.email });
  return true;
}
