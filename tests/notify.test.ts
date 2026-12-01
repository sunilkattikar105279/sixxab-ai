// CxO Network application alerts: who gets them, what they say, and that sending never fails an application.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { saveMember } from '../core/network.js';
import { alertRecipients, applicationEmail, channelName, niceTerm } from '../core/notify.js';
import { DEFAULT_FROM, RESEND_URL, mailEnabled, sendMail } from '../server/mail.js';

const ADMIN_URL = 'https://cxo.sixxab.com/cxo?tab=admin';

async function applicant(profile: Record<string, unknown> = {}, ref?: unknown) {
  const store = new MemoryStore();
  return saveMember(store, 'org-network', 'u1', 'asha@example.com', {
    name: 'Asha Rao', headline: 'Head of Data', seniority: 'senior', skills: ['ai-strategy', 'crm', 'cloud-devops'], industries: ['professional-services'],
    yearsExperience: 14, hourlyRateUsd: 150, country: 'IN', hoursPerWeek: 15, partnerInterest: true, linkedin: 'https://www.linkedin.com/in/asha', ...profile,
  }, ref);
}

test('alerts go to NETWORK_ALERT_EMAILS when set, else the admins, valid and deduped', () => {
  assert.deepEqual(alertRecipients({ ADMIN_EMAILS: ' Owner@Sixxab.ai, owner@sixxab.ai,not-an-email ' }), ['owner@sixxab.ai']);
  assert.deepEqual(alertRecipients({ ADMIN_EMAILS: 'owner@sixxab.ai', NETWORK_ALERT_EMAILS: 'desk@sixxab.ai' }), ['desk@sixxab.ai']);
  assert.deepEqual(alertRecipients({}), []);
  assert.equal(alertRecipients({ ADMIN_EMAILS: Array.from({ length: 9 }, (_, i) => `a${i}@x.io`).join(',') }).length, 5);
});

test('the alert names the applicant, level, skills and channel, and links to the admin console', async () => {
  const m = await applicant({}, { source: 'linkedin', medium: 'social', campaign: 'cxo_pilot' });
  const mail = applicationEmail(m, ['owner@sixxab.ai'], ADMIN_URL)!;
  assert.equal(mail.subject, 'New CxO Network application: Asha Rao (Senior leader)');
  assert.deepEqual(mail.to, ['owner@sixxab.ai']);
  assert.equal(mail.replyTo, 'asha@example.com');
  for (const s of ['Asha Rao applied', 'Email: asha@example.com', 'Level: Senior leader', 'Skills: AI strategy, CRM, Cloud DevOps', 'Industries: Professional services',
    'Country and hours: IN · 15 h/week', 'Asks: $150 an hour', 'Wants to be a partner: yes', 'Came from: LinkedIn (campaign cxo_pilot)', `Review it: ${ADMIN_URL}`]) {
    assert.ok(mail.text.includes(s), `missing "${s}"`);
  }
});

test('an application without a share link says so, and empty fields are left out', async () => {
  const m = await applicant({ partnerInterest: false, hourlyRateUsd: 0, headline: '', linkedin: '' });
  const mail = applicationEmail(m, ['owner@sixxab.ai'], ADMIN_URL)!;
  assert.ok(mail.text.includes('Came from: Direct or unknown (no share link)'));
  assert.ok(!mail.text.includes('Wants to be a partner'));
  assert.ok(!mail.text.includes('Asks:'));
  assert.ok(!mail.text.includes('Headline:'));
});

test('typed text cannot break the subject line', async () => {
  const m = await applicant({ name: 'Eve\r\nBcc: all@example.com' });
  const mail = applicationEmail(m, ['owner@sixxab.ai'], ADMIN_URL)!;
  assert.ok(!/[\r\n]/.test(mail.subject));
});

test('no recipients means no alert', async () => {
  assert.equal(applicationEmail(await applicant(), [], ADMIN_URL), null);
});

test('labels match the admin console wording', () => {
  assert.equal(niceTerm('llm-apps'), 'LLM apps');
  assert.equal(channelName('whatsapp'), 'WhatsApp');
  assert.equal(channelName('direct'), 'Direct or unknown');
});

test('sendMail is off without a key and never calls out', async () => {
  let called = false;
  const fake = (async () => { called = true; return new Response('{}'); }) as typeof fetch;
  const r = await sendMail({ to: ['owner@sixxab.ai'], subject: 's', text: 't' }, {}, fake);
  assert.equal(r.sent, false);
  assert.equal(called, false);
  assert.equal(mailEnabled({ RESEND_API_KEY: ' ' }), false);
});

test('sendMail posts to Resend with the key, sender and reply-to', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const fake = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ id: 'em_1' }), { status: 200 }); }) as unknown as typeof fetch;
  const r = await sendMail({ to: ['owner@sixxab.ai'], subject: 'Hi', text: 'Body', replyTo: 'asha@example.com' }, { RESEND_API_KEY: 're_test' }, fake);
  assert.deepEqual(r, { sent: true, detail: 'Resend em_1' });
  assert.equal(seen!.url, RESEND_URL);
  assert.equal((seen!.init.headers as Record<string, string>).authorization, 'Bearer re_test');
  const body = JSON.parse(String(seen!.init.body));
  assert.deepEqual(body, { from: DEFAULT_FROM, to: ['owner@sixxab.ai'], subject: 'Hi', text: 'Body', reply_to: 'asha@example.com' });
  await sendMail({ to: ['owner@sixxab.ai'], subject: 'Hi', text: 'Body' }, { RESEND_API_KEY: 're_test', MAIL_FROM: 'SIXXAB <alerts@sixxab.ai>' }, fake);
  assert.equal(JSON.parse(String(seen!.init.body)).from, 'SIXXAB <alerts@sixxab.ai>');
});

test('a Resend error or a network failure is reported, never thrown', async () => {
  const refused = (async () => new Response('{"message":"invalid key"}', { status: 401 })) as typeof fetch;
  const down = (async () => { throw new Error('fetch failed'); }) as typeof fetch;
  const a = await sendMail({ to: ['o@x.io'], subject: 's', text: 't' }, { RESEND_API_KEY: 'k' }, refused);
  const b = await sendMail({ to: ['o@x.io'], subject: 's', text: 't' }, { RESEND_API_KEY: 'k' }, down);
  assert.equal(a.sent, false);
  assert.match(a.detail, /^Resend 401/);
  assert.deepEqual(b, { sent: false, detail: 'fetch failed' });
});
