// Sends a transactional email through Resend's HTTP API (POST https://api.resend.com/emails) with fetch only: no SDK,
// so API functions keep zero runtime dependencies. Off until RESEND_API_KEY is set in Vercel. MAIL_FROM sets the sender
// once a domain is verified in Resend; until then Resend's test sender (onboarding@resend.dev) is used, which delivers
// only to the email address the Resend account was opened with. Never throws: a failed alert must not fail the action
// that triggered it.
import type { Mail } from '../core/notify.js';

export const RESEND_URL = 'https://api.resend.com/emails';
export const DEFAULT_FROM = 'SIXXAB CxO Network <onboarding@resend.dev>';
export const MAIL_TIMEOUT_MS = 5_000;

export interface MailResult { sent: boolean; detail: string }

export function mailEnabled(env: Record<string, string | undefined>): boolean {
  return Boolean(env.RESEND_API_KEY?.trim());
}

/** from: a sender name and address for this email, in place of MAIL_FROM (for example a business's own name on its reminders). */
export async function sendMail(mail: Mail, env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch, from?: string): Promise<MailResult> {
  const key = env.RESEND_API_KEY?.trim();
  if (!key) return { sent: false, detail: 'RESEND_API_KEY is not set, so no email was sent' };
  if (!mail.to.length) return { sent: false, detail: 'No recipients' };
  try {
    const res = await fetchImpl(RESEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: from ?? (env.MAIL_FROM?.trim() || DEFAULT_FROM), to: mail.to, subject: mail.subject, text: mail.text, ...(mail.replyTo ? { reply_to: mail.replyTo } : {}), ...(mail.attachments?.length ? { attachments: mail.attachments.slice(0, 3) } : {}), ...(mail.headers && Object.keys(mail.headers).length ? { headers: mail.headers } : {}) }),
      signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
    });
    const body = await res.text().catch(() => '');
    if (!res.ok) return { sent: false, detail: `Resend ${res.status}: ${body.slice(0, 200)}` };
    let id = '';
    try { id = String((JSON.parse(body) as { id?: unknown }).id ?? ''); } catch { /* the id is only for the log */ }
    return { sent: true, detail: id ? `Resend ${id}` : 'sent' };
  } catch (e) {
    return { sent: false, detail: e instanceof Error ? e.message : String(e) };
  }
}
