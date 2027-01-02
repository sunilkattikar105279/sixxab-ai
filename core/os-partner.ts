// Business OS phase 3 (Partners): white-label partner mode for agencies, consultants and CxO Network members.
// A partner (on the Partner plan, trial or paid) sets its brand (name, logo, colour, support email, domain), its plan
// line-up and its usage markup, and gets a join code. A business that joins with the code becomes the partner's
// client: its pages say "Built with <partner>", its trial emails come from the partner's name, and the partner sees
// it in its client list. The starter kit: each partner's first 3 clients get a 60-day AI Team trial instead of 14.
// Revenue share: the partner earns a share of what its clients pay SIXXAB; payouts are an admin's audited action.
// Codes are claimed with an audit event whose id comes from the code, so no one else can take or change one.
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import { OsError, stableId } from './os-errors.js';
import { hasModule, loadAccess, OS_PLANS, type OsAccess } from './os-plans.js';
import { WALLET_RATES } from './os-revenue.js';

export const PARTNER_EVENTS = ['os.partner.profile', 'os.partner.code', 'os.partner.member', 'os.partner.seat', 'os.partner.payout', 'os.partner.share'];
export const CLIENT_EVENT = 'os.partner.client';
export const LEAVE_EVENT = 'os.partner.left';
/** Proposed default share of client payments that goes to the partner; an admin can set another per partner. */
export const DEFAULT_SHARE_PCT = 20;
export const STARTER_SEATS = 3, STARTER_DAYS = 60, STARTER_PLAN = 'team';
const CODE_RE = /^[A-Z0-9]{6,12}$/;
const HEX = /^#[0-9a-f]{6}$/i;

export interface PartnerProfile { brand: string; logoUrl: string; color: string; supportEmail: string; domain: string; website: string; markupPct: number; offer: string[] }
export interface PartnerState { profile: PartnerProfile | null; code: string | null; seatsUsed: number; clients: { orgId: string; at: string; starter: boolean }[]; sharePct: number; payouts: { at: string; month: string; amount: number; currency: string }[] }

const t = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const https = (v: unknown) => { const s = t(v, 500); if (!s) return ''; try { const u = new URL(s); return u.protocol === 'https:' ? u.toString() : ''; } catch { return ''; } };

export function cleanProfile(input: Record<string, unknown>): PartnerProfile {
  const brand = t(input.brand, 60);
  if (brand.length < 2) throw new OsError('Give your brand a name');
  const logoUrl = https(input.logoUrl), website = https(input.website);
  if (input.logoUrl && !logoUrl) throw new OsError('The logo must be an https link to an image');
  if (input.website && !website) throw new OsError('Your website must be an https address');
  const color = HEX.test(String(input.color ?? '')) ? String(input.color).toLowerCase() : '#0f766e';
  const supportEmail = t(input.supportEmail, 200);
  if (supportEmail && !/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(supportEmail)) throw new OsError('Check the support email');
  const domain = t(input.domain, 100).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (domain && !/^([a-z0-9-]{1,63}\.)+[a-z]{2,}$/.test(domain)) throw new OsError('Enter a domain like app.youragency.com');
  const markupPct = Math.round(Number(input.markupPct ?? 0));
  if (!(markupPct >= 0 && markupPct <= 200)) throw new OsError('Usage markup is 0% to 200%');
  const offer = (Array.isArray(input.offer) ? input.offer : ['employee', 'team']).map(String).filter((id) => ['free', 'employee', 'team'].includes(id));
  if (!offer.length) throw new OsError('Offer at least one plan');
  return { brand, logoUrl, color, supportEmail, domain, website, markupPct, offer: [...new Set(offer)] };
}

export function computePartner(events: Pick<AuditEvent, 'action' | 'at' | 'detail'>[]): PartnerState {
  const s: PartnerState = { profile: null, code: null, seatsUsed: 0, clients: [], sharePct: DEFAULT_SHARE_PCT, payouts: [] };
  for (const e of events) {
    const d = e.detail;
    if (e.action === 'os.partner.profile') s.profile = d.profile as PartnerProfile;
    else if (e.action === 'os.partner.code') s.code = String(d.code);
    else if (e.action === 'os.partner.member') {
      s.clients = s.clients.filter((c) => c.orgId !== d.clientOrg);
      if (d.left !== true) s.clients.push({ orgId: String(d.clientOrg), at: e.at, starter: d.starter === true });
    } else if (e.action === 'os.partner.seat') s.seatsUsed++;
    else if (e.action === 'os.partner.share') s.sharePct = Number(d.pct);
    else if (e.action === 'os.partner.payout') s.payouts.push({ at: e.at, month: String(d.month), amount: Number(d.amount), currency: String(d.currency) });
  }
  return s;
}

export const loadPartner = async (store: Store, orgId: string) => computePartner(await store.listAuditByActions(orgId, PARTNER_EVENTS));

const ev = (orgId: string, by: string, action: string, detail: Record<string, unknown>, id = newId()): AuditEvent => ({ id, orgId, at: nowIso(), actor: by, action, taskId: null, detail });

function needPartner(a: OsAccess): void {
  if (!hasModule(a, 'partner')) throw new OsError('Partner mode comes with the Partner plan. Start its free 14-day trial to set it up.');
}

/** A short code from the organisation id; claimed once so the public join link finds this partner. */
async function claimCode(store: Store, orgId: string, by: string): Promise<string> {
  for (let n = 0; n < 5; n++) {
    const code = (await stableId(`partner-code:${orgId}:${n}`)).replace(/-/g, '').slice(0, 8).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const owner = await codeOwner(store, code);
    if (owner === orgId) return code;
    if (owner) continue;
    if (await store.auditOnce(ev(orgId, by, 'os.partner.code', { code, summary: `Partner code ${code} claimed` }, await stableId(`os.partner.code:${code}`)))) return code;
  }
  throw new OsError('Please try again');
}

export async function codeOwner(store: Store, code: string): Promise<string | null> {
  if (!CODE_RE.test(code) || !store.auditById) return null;
  const e = await store.auditById(await stableId(`os.partner.code:${code}`));
  return e && e.action === 'os.partner.code' ? e.orgId : null;
}

/** A partner saves its brand and offer; the first save also claims its join code. */
export async function savePartnerProfile(store: Store, orgId: string, input: Record<string, unknown>, by: string): Promise<PartnerState> {
  needPartner(await loadAccess(store, orgId));
  const profile = cleanProfile(input);
  await store.audit(ev(orgId, by, 'os.partner.profile', { profile, summary: `Partner brand saved: ${profile.brand}` }));
  const s = await loadPartner(store, orgId);
  if (!s.code) await claimCode(store, orgId, by);
  return loadPartner(store, orgId);
}

/** The partner a business belongs to, if any. */
export async function partnerOf(store: Store, clientOrg: string): Promise<{ orgId: string; profile: PartnerProfile | null } | null> {
  const link = (await store.listAuditByActions(clientOrg, [CLIENT_EVENT, LEAVE_EVENT])).at(-1);
  if (!link || link.action === LEAVE_EVENT) return null;
  const orgId = String(link.detail.partnerOrg);
  return { orgId, profile: (await loadPartner(store, orgId)).profile };
}

/**
 * A business joins a partner with its code, once. If the partner still has starter seats and the business has not used
 * a trial, it gets the 60-day AI Team trial. The partner can't join itself.
 */
export async function joinPartner(store: Store, clientOrg: string, code: string, by: string, startTrial: (days: number) => Promise<unknown>): Promise<{ partner: string; starter: boolean }> {
  const c = t(code, 12).toUpperCase();
  const partnerOrg = await codeOwner(store, c);
  if (!partnerOrg) throw new OsError('That partner code isn\'t valid');
  if (partnerOrg === clientOrg) throw new OsError('You can\'t join your own partner account');
  if (await partnerOf(store, clientOrg)) throw new OsError('This business already works with a partner');
  const p = await loadPartner(store, partnerOrg);
  if (!p.profile) throw new OsError('This partner hasn\'t finished setting up yet');
  const partnerAccess = await loadAccess(store, partnerOrg);
  if (!hasModule(partnerAccess, 'partner')) throw new OsError('This partner\'s account isn\'t active. Ask them for a new link.');
  // One partner link per business, ever open at a time: the id comes from the business and how many times it has joined.
  const joins = (await store.listAuditByActions(clientOrg, [CLIENT_EVENT])).length;
  const linked = await store.auditOnce(ev(clientOrg, by, CLIENT_EVENT, { partnerOrg, code: c, summary: `Joined partner ${p.profile.brand}` }, await stableId(`os.partner.client:${clientOrg}:${joins}`)));
  if (!linked) throw new OsError('This business is already joining a partner');
  // Starter seats only for a paying partner, and only for a business that has never had a trial or a plan. Each of the 3
  // seats is its own claim, so two joins at the same moment can't both take the last one.
  const access = await loadAccess(store, clientOrg);
  let starter = false;
  if (partnerAccess.status === 'active' && !access.trialUsed && access.status !== 'active') {
    for (let n = 0; n < STARTER_SEATS && !starter; n++) starter = await store.auditOnce(ev(partnerOrg, by, 'os.partner.seat', { clientOrg, seat: n, summary: `Starter seat ${n + 1} used` }, await stableId(`os.partner.seat:${partnerOrg}:${n}`)));
  }
  await store.audit(ev(partnerOrg, by, 'os.partner.member', { clientOrg, starter, summary: `New client joined${starter ? ' (starter seat)' : ''}` }));
  if (starter) await startTrial(STARTER_DAYS);
  return { partner: p.profile.brand, starter };
}

/** A business leaves its partner (its own audited click); the partner stops seeing it. */
export async function leavePartner(store: Store, clientOrg: string, by: string): Promise<void> {
  const p = await partnerOf(store, clientOrg);
  if (!p) throw new OsError('This business isn\'t linked to a partner');
  await store.audit(ev(clientOrg, by, LEAVE_EVENT, { partnerOrg: p.orgId, summary: 'Left partner' }));
  await store.audit(ev(p.orgId, by, 'os.partner.member', { clientOrg, left: true, summary: 'A client left' }));
}

export interface ClientRow { orgId: string; business: string; plan: string; status: string; daysLeft: number; joinedAt: string; starter: boolean; paidThisMonth: number; currency: string }

/** The partner's client list with each client's plan, trial and what it paid this month. */
export async function partnerClients(store: Store, partnerOrg: string, nameOf: (orgId: string) => Promise<string>, month: string, limit = 100): Promise<ClientRow[]> {
  const p = await loadPartner(store, partnerOrg);
  const rows = (c: PartnerState['clients'][number], named: boolean) => Promise.all([loadAccess(store, c.orgId), store.listAuditByActions(c.orgId, ['os.payment']), named ? nameOf(c.orgId) : Promise.resolve('')]).then(([a, pays, business]) => {
    // Only payments made after the business joined count toward the partner's share.
    const live = pays.filter((e) => e.detail.mode === 'live' && e.at.startsWith(month) && e.at >= c.at);
    return { orgId: c.orgId, business, plan: a.plan.name, status: a.status, daysLeft: a.daysLeft, joinedAt: c.at, starter: c.starter,
      paidThisMonth: Math.round(live.reduce((n, e) => n + Number(e.detail.amount), 0) * 100) / 100, currency: String(live[0]?.detail.currency ?? 'USD') };
  });
  return Promise.all(p.clients.map((c, i) => rows(c, i < limit)));
}

/** What the partner has earned for a month: its share of its clients' live payments, by currency. */
/** Only an active (paying) partner earns. */
export function earnings(rows: ClientRow[], sharePct: number, partnerActive = true): Record<string, number> {
  if (!partnerActive) return {};
  const out: Record<string, number> = {};
  for (const r of rows) if (r.paidThisMonth > 0) out[r.currency] = Math.round(((out[r.currency] ?? 0) + (r.paidThisMonth * sharePct) / 100) * 100) / 100;
  return out;
}

/** Admins: set a partner's share, or record a payout that was made (the money itself moves outside this call). */
export async function setShare(store: Store, partnerOrg: string, pct: number, by: string): Promise<void> {
  const p = Math.round(Number(pct));
  if (!(p >= 0 && p <= 50)) throw new OsError('A revenue share is 0% to 50%');
  await store.audit(ev(partnerOrg, by, 'os.partner.share', { pct: p, summary: `Partner revenue share set to ${p}%` }));
}

export async function recordPayout(store: Store, partnerOrg: string, month: string, amount: number, currency: string, by: string): Promise<void> {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new OsError('Pick a month');
  if (!(amount > 0)) throw new OsError('Enter the amount paid');
  if (month >= new Date().toISOString().slice(0, 7)) throw new OsError('Pay out a month only after it ends');
  const saved = await store.auditOnce(ev(partnerOrg, by, 'os.partner.payout', { month, amount: Math.round(amount * 100) / 100, currency, summary: `Partner payout for ${month}: ${amount} ${currency}` }, await stableId(`os.partner.payout:${partnerOrg}:${month}:${currency}`)));
  if (!saved) throw new OsError('That month was already paid out');
}

/** The plans and usage prices a partner's client sees, with the partner's usage markup. */
export function partnerOffer(p: PartnerProfile) {
  return {
    plans: OS_PLANS.filter((x) => p.offer.includes(x.id)).map((x) => ({ id: x.id, name: x.name, usd: x.usd, inr: x.inr, features: x.features })),
    usage: Object.fromEntries(Object.entries(WALLET_RATES).map(([k, v]) => [k, Math.round(v * (1 + p.markupPct / 100) * 10_000) / 10_000])),
  };
}
