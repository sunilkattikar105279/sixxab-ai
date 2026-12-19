// The live business dashboard (Workspace > Live, admins only).
// GET /api/pulse → computePulse (core/pulse.ts): the customer journey, sales and marketing, business workflows and four
// color-coded trackers for sixxab.ai, brands.sixxab.ai, money.sixxab.com, school.sixxab.com and sunilkattikar.com.
// The tab asks again every 30 seconds; one answer is kept for 30 seconds per server instance, so an open tab costs about
// one slim CRM read a minute (a few MB for 20,000 leads). Read only: nothing here writes, sends or spends anything.
import { isAdmin } from '../../core/automation.js';
import { APPT_EVENTS, computeAppt } from '../../core/appointments.js';
import { LEAGUE_EVENTS, computeLeague } from '../../core/league.js';
import { NETWORK_EVENTS, computeNetwork } from '../../core/network.js';
import { paymentSetup } from '../../core/payments.js';
import { PULSE_ACTIONS, PULSE_DAYS, computePulse, crmFromEvents, type PulseCrm, type PulseView } from '../../core/pulse.js';
import { ensureSummary, upToDate } from '../../core/crm-table.js';
import { ALL_LINES } from '../../core/business-line.js';
import type { AuditEvent } from '../../core/types.js';
import type { SupabaseStore } from '../../core/supabase-store.js';
import { moneyStats } from '../money-stats.js';
import { handle, HttpError, json, requireUser } from '../context.js';
import { findHome } from './network.js';

const CACHE_MS = 30_000;
let cached: { orgId: string; at: number; view: PulseView } | null = null;

/** What the dashboard reads from the database: the platform's store in production, a fake in tests. */
export type PulseStore = Pick<SupabaseStore, 'listAuditAcrossOrgs' | 'listAuditByActions' | 'listTasks' | 'listApprovals' | 'listOrgIds'>;

/** The CRM picture: from the CRM contacts table when it is there (caught up first, the same way the CRM tab does, so a
 * quiet minute costs one small count), otherwise from the slim event read. */
export async function readPulseCrm(store: SupabaseStore, orgId: string, now = Date.now()): Promise<PulseCrm> {
  const up = await upToDate(store, orgId, now).catch(() => null);
  if (up?.ready) {
    const summary = await ensureSummary(up.t, orgId, up.state, now);
    const lines = Object.fromEntries(Object.entries(summary.counts).filter(([l]) => l !== ALL_LINES).map(([l, c]) => [l, { ...c.stages }]));
    const recent = await store.crmRecentRows(orgId, new Date(now - PULSE_DAYS * 86_400_000).toISOString());
    return { source: 'table', total: summary.total, openValue: summary.rest.totals.openValue, lines, recent };
  }
  return crmFromEvents(await store.crmSlim(orgId), now);
}

/** Reads everything the dashboard shows for the admin's workspace (orgId) and the network's home workspace. */
export async function buildPulse(store: PulseStore, readCrm: (orgId: string) => Promise<PulseCrm>, orgId: string, home: string | null, env: Record<string, string | undefined>, now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<PulseView> {
  const [crm, light, apptEvents, homeEvents, tasks, pending, orgIds, money] = await Promise.all([
    readCrm(orgId),
    store.listAuditAcrossOrgs(PULSE_ACTIONS),
    store.listAuditByActions(orgId, APPT_EVENTS),
    home ? store.listAuditByActions(home, [...NETWORK_EVENTS, ...LEAGUE_EVENTS]) : Promise.resolve([] as AuditEvent[]),
    store.listTasks(orgId, new Date(now - 14 * 86_400_000).toISOString()),
    store.listApprovals(orgId, 'pending'),
    store.listOrgIds(),
    moneyStats(env, now, fetchImpl),
  ]);
  const netEvents = homeEvents.filter((e) => NETWORK_EVENTS.includes(e.action));
  const leagueEvents = homeEvents.filter((e) => LEAGUE_EVENTS.includes(e.action));
  // Appointment and network events also feed the activity chart and the live feed; each event counts once.
  const seen = new Set<string>();
  const events = [...light, ...apptEvents, ...homeEvents].filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  return computePulse({
    now, crm, events,
    network: home ? computeNetwork(netEvents) : null,
    league: home ? computeLeague(leagueEvents) : null,
    appt: apptEvents.length ? computeAppt(apptEvents) : null,
    tasks, approvalsPending: pending.length, workspaces: orgIds.length,
    pay: paymentSetup(env), money,
  });
}

export const GET = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  if (!isAdmin(label, process.env.ADMIN_EMAILS)) throw new HttpError(403, 'Admins only');
  const now = Date.now();
  if (cached && cached.orgId === orgId && now - cached.at < CACHE_MS) return json(cached.view);
  const home = await findHome(store).catch(() => null);
  const view = await buildPulse(store, (o) => readPulseCrm(store, o, now), orgId, home, process.env, now);
  cached = { orgId, at: now, view };
  return json(view);
});
