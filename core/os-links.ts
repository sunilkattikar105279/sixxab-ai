// The business's booking link for its pages, quotes and emails: its own booking page if it set one in Front Desk,
// otherwise its built-in SIXXAB booking page (the qualification funnel at /q/<id>, with open time slots).
import type { Store } from './store.js';
import { loadFrontDesk } from './frontdesk.js';
import { ensureFunnel, funnelUrl, loadAppt } from './appointments.js';

export async function bookingLink(store: Store, orgId: string): Promise<{ url: string; builtIn: boolean } | null> {
  const [fd, appt] = await Promise.all([loadFrontDesk(store, orgId), loadAppt(store, orgId)]);
  if (fd.settings.bookingUrl) return { url: fd.settings.bookingUrl, builtIn: false };
  return appt.funnel?.on ? { url: funnelUrl(appt.funnel), builtIn: true } : null;
}

/** Makes the built-in booking page if the business has none yet, and returns the link to use. */
export async function ensureBookingLink(store: Store, orgId: string, origin: string, by: string): Promise<{ url: string; builtIn: boolean }> {
  const have = await bookingLink(store, orgId);
  if (have) return have;
  const f = await ensureFunnel(store, orgId, origin, by);
  return { url: funnelUrl(f), builtIn: true };
}
