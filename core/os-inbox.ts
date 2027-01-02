// The unified inbox: every enquiry and conversation in one list, whatever the channel: calls, WhatsApp, email,
// website chat, lead forms and walk-ins (all land in the CRM through /api/inbound and /l/<form>) plus support tickets.
// One thread per person, newest first, with what needs an answer at the top. Reading only: replies go out through
// the existing agents and approvals, never from here.
import type { Contact } from './crm.js';
import type { Ticket } from './support.js';
import { CHANNEL_LABEL, INBOUND_SOURCES } from './channels.js';

export type InboxChannel = 'call' | 'whatsapp' | 'email' | 'chat' | 'form' | 'walk-in' | 'social' | 'support' | 'other';
export interface InboxThread {
  id: string; kind: 'lead' | 'ticket'; name: string; channel: InboxChannel; channelLabel: string;
  preview: string; lastAt: string; needsReply: boolean; waitingMinutes: number | null; stage: string; contact: string;
}
export interface Inbox { threads: InboxThread[]; needsReply: number; byChannel: Record<string, number>; slowest: number | null }

const SOURCE_CHANNEL: Record<string, InboxChannel> = { phone: 'call', whatsapp: 'whatsapp', email: 'email', website: 'form', 'walk-in': 'walk-in', social: 'social', ads: 'form', referral: 'other', event: 'other' };
const LABEL: Record<InboxChannel, string> = { ...CHANNEL_LABEL, social: 'Social', support: 'Support ticket', other: 'Other' } as Record<InboxChannel, string>;

/** How core/leads.ts records a repeat enquiry from someone already in the CRM. */
export const REPEAT_PREFIX = 'Asked again through the ';

const preview = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 140);

export function buildInbox(contacts: Contact[], tickets: Ticket[], now = Date.now(), limit = 200): Inbox {
  const threads: InboxThread[] = [];
  for (const c of contacts) {
    if (!(INBOUND_SOURCES as readonly string[]).includes(c.source)) continue;
    // The latest time they reached out: the first enquiry, or a repeat one (recorded as an "Asked again" note).
    const again = c.history.filter((h) => h.text.startsWith(REPEAT_PREFIX)).map((h) => h.at).sort().at(-1);
    const enquiryAt = again && again > c.createdAt ? again : c.createdAt;
    const needsReply = c.lastTouch ? enquiryAt > c.lastTouch : c.stage === 'lead';
    // Won and lost deals stay out unless they have written again since the last answer.
    if ((c.stage === 'won' || c.stage === 'lost') && !needsReply) continue;
    const channel = /chat/i.test(c.sourceDetail) ? 'chat' : SOURCE_CHANNEL[c.source] ?? 'other';
    const last = c.history[0];
    const lastAt = last?.at ?? c.updatedAt;
    threads.push({ id: c.id, kind: 'lead', name: c.name, channel, channelLabel: LABEL[channel], preview: preview(last?.text || c.notes || c.nextStep || ''),
      lastAt, needsReply, waitingMinutes: needsReply ? Math.max(0, Math.round((now - Date.parse(enquiryAt)) / 60_000)) : null, stage: c.stage, contact: c.phone || c.email });
  }
  for (const t of tickets) {
    if (t.status === 'resolved') continue;
    const lastAt = t.notes?.at(-1)?.at ?? t.createdAt;
    threads.push({ id: t.id, kind: 'ticket', name: t.customer, channel: 'support', channelLabel: LABEL.support, preview: preview(t.subject), lastAt,
      needsReply: t.status === 'open', waitingMinutes: t.status === 'open' ? Math.max(0, Math.round((now - Date.parse(lastAt)) / 60_000)) : null, stage: t.status, contact: t.contact ?? '' });
  }
  threads.sort((a, b) => (a.needsReply !== b.needsReply ? (a.needsReply ? -1 : 1) : a.lastAt < b.lastAt ? 1 : -1));
  const byChannel: Record<string, number> = {};
  for (const t of threads) byChannel[t.channel] = (byChannel[t.channel] ?? 0) + 1;
  const waits = threads.filter((t) => t.needsReply && t.waitingMinutes != null).map((t) => t.waitingMinutes as number);
  return { threads: threads.slice(0, limit), needsReply: threads.filter((t) => t.needsReply).length, byChannel, slowest: waits.length ? Math.max(...waits) : null };
}
