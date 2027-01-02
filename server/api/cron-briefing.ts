// GET /api/cron-briefing → Vercel Cron: build every company's morning briefing, then let the sales autopilot
// prepare up to 3 drafts for companies that switched it on (drafts only: nothing is sent), and run the weekly
// prospect search where it is on (prospects wait for the owner's tick). It also sends booked prospects the day-before and
// final reminders where the owner switched reminders on, the Business OS trial emails, and the Meta feedback loop's events for SIXXAB's own workspace.
// It is also the post scheduler: GET /api/cron-briefing?only=posts sends the scheduled social posts whose time has come
// (each one scheduled by the owner's own press), and nothing else. A GitHub Actions job calls that every 10 minutes,
// because Vercel Hobby runs a cron only once a day; the daily run sends any post the 10-minute job has missed.
// The same 10-minute call also runs the AI call-backs (core/calls.ts): it reads the result of each call in progress and places
// the ones now due, only for businesses that switched AI call-backs on, inside calling hours and never to a do-not-call number.
// GET /api/cron-briefing?only=local is the Homsaya morning run (server/flow-run.ts), at about 6 am in India: it drafts the workflow
// steps due that day, and nothing else. Each business's own AI limit and stop switch hold.
// Protected by CRON_SECRET.
import { buildBriefing } from '../../core/briefing.js';
import { runAutofind, runAutopilot } from '../../core/autopilot.js';
import { loadCrm } from '../../core/crm.js';
import { AnthropicClient, modelsFromEnv } from '../../core/model.js';
import { depsFor, handle, HttpError, json, store } from '../context.js';
import { dueNurture, dueReminders, loadAppt } from '../../core/appointments.js';
import { isHealthcare, loadBusinessProfile } from '../../core/profile.js';
import { feedMeta, sendApptMail, sendNurture } from '../appointments-send.js';
import { publishDue, type PublishEnv } from '../../core/publishing.js';
import { runMorning } from '../flow-run.js';
import { sweepLocal } from '../routes/local.js';
import { findHome } from '../routes/network.js';
import { runAllCallbacks, type CallEnv } from '../../core/calls.js';
import { sendTrialMail } from '../routes/os.js';

/** 6:00 to 6:59 am in India; the same as in vercel.json. */
const LOCAL_SCHEDULE = '30 0 * * *';

export const GET = handle(async (request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  const s = store();
  const key = process.env.ANTHROPIC_API_KEY;
  const model = key ? new AnthropicClient({ apiKey: key, models: modelsFromEnv(process.env) }) : undefined;
  const started = Date.now();
  // The schedule's own header is checked too: if the query were ever dropped, this must not become a second full daily run.
  if (new URL(request.url).searchParams.get('only') === 'local' || request.headers.get('x-vercel-cron-schedule') === LOCAL_SCHEDULE) {
    const home = key ? await findHome(s) : null; if (!home) return json({ local: null });
    return json({ local: await runMorning({ store: s, home, runtimeFor: async (org) => ({ ...(await depsFor(s, org, 'Morning run')), model: new AnthropicClient({ apiKey: key!, models: modelsFromEnv(process.env), timeoutMs: 45_000 }) }), budgetMs: 140_000, settleMs: 500 }) });
  }
  const orgs = await s.listOrgIds();
  const env = process.env as PublishEnv;
  const businessName = async (orgId: string) => (await loadBusinessProfile(s, orgId))?.name?.trim() || 'our team';
  if (new URL(request.url).searchParams.get('only') === 'posts') {
    const calls = await runAllCallbacks(s, orgs, process.env as CallEnv, fetch, businessName, 60_000).catch((e) => { console.error('call-backs failed', e); return null; });
    // Homsaya orders whose provider did not answer in time go to the next one.
    const home = await findHome(s), homsaya = home ? await sweepLocal(s, home, new URL(request.url).origin).catch((e) => { console.error('homsaya sweep failed', e); return null; }) : null;
    return json({ homsaya, posts: await publishDue(s, orgs, env, { budgetMs: 280_000 - (Date.now() - started) }), calls });
  }
  const calls = await runAllCallbacks(s, orgs, process.env as CallEnv, fetch, businessName, 60_000).catch((e) => { console.error('call-backs failed', e); return null; });
  { const home = await findHome(s); if (home) await sweepLocal(s, home, new URL(request.url).origin).catch((e) => { console.error('homsaya sweep failed', e); }); } // also here, in case the ten-minute job stops
  // Appointment reminders and the Meta feedback loop first: they are quick, and a reminder must not wait on the briefings.
  let reminders = 0, metaSent = 0, followUps = 0;
  for (const orgId of orgs) {
    try {
      const state = await loadAppt(s, orgId);
      const due = dueReminders(state, new Date());
      if (!due.length && !state.home && !state.funnel?.followUp?.on) continue;
      const profile = await loadBusinessProfile(s, orgId);
      const business = profile?.name?.trim() || 'our team';
      const crm = due.length || state.funnel?.followUp?.on ? await loadCrm(s, orgId) : null;
      if (crm && due.length) {
        for (const { appt, kind } of due.slice(0, 50)) {
          const c = crm.contacts.find((x) => x.id === appt.contactId);
          if (!c) continue;
          if ((await sendApptMail(s, orgId, state, c, appt, kind, { business })).sent) reminders++;
        }
      }
      // Follow-up emails: at most 50 per business per day, after the reminders.
      if (crm && state.funnel?.followUp?.on) {
        for (const d of dueNurture(state, crm, new Date()).slice(0, 50)) if ((await sendNurture(s, orgId, state, d, { business })).sent) followUps++;
      }
      if (state.home) metaSent += (await feedMeta(s, orgId, { healthcare: isHealthcare(profile), limit: 500 }))?.sent ?? 0;
    } catch (e) {
      console.error('appointments failed', orgId, e);
    }
  }
  // Business OS trial emails (4 days left, last day, ended): one per business per stage, only when email is set up.
  let trialMails = 0;
  for (const orgId of orgs) {
    if (Date.now() - started > 60_000) break; // the rest go out tomorrow; briefings must still run
    try { if (await sendTrialMail(s, orgId, 'https://sixxab.ai')) trialMails++; } catch (e) { console.error('trial email failed', orgId, e); }
  }
  let ok = 0;
  for (const orgId of orgs) {
    try {
      await buildBriefing(s, orgId, new Date(), model);
      ok++;
    } catch (e) {
      console.error('briefing failed', orgId, e);
    }
  }
  let drafted = 0;
  if (key) {
    for (const orgId of orgs) {
      if (Date.now() - started > 150_000) break; // leave room inside the 300-second limit
      try {
        if (!(await loadCrm(s, orgId)).flowOrg.autopilot?.on) continue;
        drafted += (await runAutopilot(await depsFor(s, orgId, 'Sales autopilot'), orgId, 3)).ran.length;
      } catch (e) {
        console.error('autopilot failed', orgId, e);
      }
    }
  }
  let searched = 0;
  if (key) {
    for (const orgId of orgs) {
      if (Date.now() - started > 170_000) break; // one search takes up to about two minutes
      try {
        if (!(await loadCrm(s, orgId)).flowOrg.autofind?.on) continue;
        const r = await runAutofind(await depsFor(s, orgId, 'Weekly prospect search'), orgId);
        if (r.status === 'done') searched++;
      } catch (e) {
        console.error('weekly prospect search failed', orgId, e);
      }
    }
  }
  // The backstop, last and in the time left: only posts at least 20 minutes late, which the 10-minute job has missed.
  const posts = await publishDue(s, orgs, env, { minLateMs: 20 * 60_000, budgetMs: 285_000 - (Date.now() - started) }).catch((e) => { console.error('post scheduler failed', e); return null; });
  return json({ orgs: orgs.length, trialMails, built: ok, autopilotDrafts: drafted, prospectSearches: searched, reminders, followUps, metaSent, posts, calls });
});
