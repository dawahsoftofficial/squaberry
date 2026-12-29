'use client';

import { useEffect } from 'react';

let sent = false;

/**
 * Tells the server which website a visitor came from: the ?ref= code on our footer links on clients'
 * sites, or the address the browser gives. Sent once per page load; nothing is stored in the browser.
 */
export default function VisitTracker() {
  useEffect(() => {
    if (sent) return;
    sent = true;
    const url = new URL(window.location.href);
    const ref = url.searchParams.get('ref') ?? '';
    let from = '';
    try { from = new URL(document.referrer).host; } catch { /* no referrer */ }
    if (!ref && (!from || from === url.host)) return;
    void fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Only the other site's address, not which page of it.
      body: JSON.stringify({ ref, referrer: from ? `https://${from}/` : '' }),
      keepalive: true,
    }).catch(() => undefined);
    if (ref) {
      // Take the code off the address bar, so a copied or bookmarked link isn't counted for that client.
      url.searchParams.delete('ref');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);
  return null;
}
