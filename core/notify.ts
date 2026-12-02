// Admin alerts for the CxO Network: the email a SIXXAB admin gets when someone applies. Pure: this file only builds the
// message and decides who gets it; server/mail.ts sends it (through Resend, only when RESEND_API_KEY is set). The alert
// goes to the admins alone (NETWORK_ALERT_EMAILS, else ADMIN_EMAILS), never to the applicant or anyone else.
import { SENIORITY_LABEL, type Member } from './network.js';

/** attachments: base64 content, for example a calendar file on a booking confirmation. */
export interface Mail { to: string[]; subject: string; text: string; replyTo?: string; attachments?: { filename: string; content: string }[]; headers?: Record<string, string> }

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
const MAX_RECIPIENTS = 5;

/** Who gets application alerts: NETWORK_ALERT_EMAILS when set, else ADMIN_EMAILS. Valid addresses only, deduped, at most 5. */
export function alertRecipients(env: Record<string, string | undefined>): string[] {
  const raw = env.NETWORK_ALERT_EMAILS?.trim() || env.ADMIN_EMAILS || '';
  const seen = new Set<string>();
  for (const e of raw.split(',').map((s) => s.trim().toLowerCase())) if (EMAIL.test(e)) seen.add(e);
  return [...seen].slice(0, MAX_RECIPIENTS);
}

const ACRONYMS: Record<string, string> = { ai: 'AI', llm: 'LLM', crm: 'CRM', hr: 'HR', cxo: 'CxO', devops: 'DevOps', qa: 'QA' };
/** "ai-strategy" → "AI strategy", the same wording the admin console shows. */
export const niceTerm = (s: string) => s.split('-').map((w, i) => ACRONYMS[w] ?? (i === 0 ? w.replace(/^./, (c) => c.toUpperCase()) : w)).join(' ');

const CHANNELS: Record<string, string> = { linkedin: 'LinkedIn', whatsapp: 'WhatsApp', x: 'X', twitter: 'X', facebook: 'Facebook', instagram: 'Instagram', email: 'Email', copy: 'Copied link' };
export const channelName = (s: string) => CHANNELS[s] ?? (s === 'direct' || !s ? 'Direct or unknown' : s.replace(/^./, (c) => c.toUpperCase()));

/** One line, no control characters, capped: what a person typed is shown as plain text, never as markup or headers. */
const line = (v: unknown, max = 160) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** The alert for a new application, or null when nobody is set to receive it. */
export function applicationEmail(m: Member, to: string[], adminUrl: string): Mail | null {
  if (!to.length) return null;
  const name = line(m.name, 80) || 'Someone';
  const level = SENIORITY_LABEL[m.seniority] ?? niceTerm(m.seniority);
  const ref = m.ref;
  const via = ref?.source ? `${channelName(ref.source)}${ref.campaign ? ` (campaign ${line(ref.campaign, 60)})` : ''}` : 'Direct or unknown (no share link)';
  const where = [line(m.country, 40), m.hoursPerWeek ? `${m.hoursPerWeek} h/week` : ''].filter(Boolean).join(' · ');
  const rows: [string, string][] = [
    ['Email', line(m.email, 120) || 'not given'],
    ['Headline', line(m.headline)],
    ['Level', level],
    ['Experience', `${m.yearsExperience || 0} years`],
    ['Skills', m.skills.map(niceTerm).join(', ')],
    ['Industries', m.industries.map(niceTerm).join(', ')],
    ['Country and hours', where],
    ['Asks', m.hourlyRateUsd > 0 ? `$${m.hourlyRateUsd} an hour` : ''],
    ['Wants to be a partner', m.partnerInterest ? 'yes' : ''],
    ['Came from', via],
    ['LinkedIn', line(m.linkedin, 200)],
    ['Resume', m.resume ? `${line(m.resume.name, 120)} (open it from Members in Network admin)` : 'none uploaded'],
  ];
  const text = [
    `${name} applied to the SIXXAB CxO Network.`,
    '',
    ...rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    '',
    `Review it: ${adminUrl}`,
    'It waits in Network admin, under Members, until you activate or decline it.',
    '',
    'You get this email because your address is a SIXXAB admin. Replying goes to the applicant.',
  ].join('\n');
  const replyTo = EMAIL.test(m.email ?? '') ? m.email.trim() : undefined;
  return { to, subject: line(`New CxO Network application: ${name} (${level})`, 140), text, ...(replyTo ? { replyTo } : {}) };
}
