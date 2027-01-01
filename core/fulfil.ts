// The Homsaya autopilot (docs/local.md): what happens to an order after it is placed, with no one at SIXXAB touching it. It follows
// fixed rules the owner can read and switch off. It uses no AI, so it can never invent a price, a provider or a promise.
//   placed → price confirmed from the catalogue → offered to the best provider → taken → on the way → started with the customer's
//   code → finished → paid and rated. A provider who declines or does not answer is passed over and the next one is asked.
import { onceId } from './bills.js';
import { AREAS, type BusinessId } from './local.js';
import { basketTotal } from './local-catalog.js';
import type { Job, LocalState, Partner } from './local-desk.js';

/** Hours of the day in India that an order can be booked for. */
export const WINDOWS = ['9 am to 12 pm', '12 pm to 3 pm', '3 pm to 6 pm', '6 pm to 9 pm'] as const;
export const WINDOW_HOURS: Record<(typeof WINDOWS)[number], [number, number]> = { '9 am to 12 pm': [9, 12], '12 pm to 3 pm': [12, 15], '3 pm to 6 pm': [15, 18], '6 pm to 9 pm': [18, 21] };
export const PROBLEMS = ['late', 'quality', 'money', 'safety', 'other'] as const;
export type Problem = (typeof PROBLEMS)[number];
/** A person at SIXXAB looks at these at once. The rest go to the provider first. */
export const PERSON_NOW: readonly Problem[] = ['money', 'safety', 'other'];
export const BOOK_DAYS = 30, NOTICE_HOURS = 2, MAX_CODE_TRIES = 5, REPORT_DAYS = 7, /** Letters in one question to the support agent. */ ASK_MAX = 400;
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, INDIA = 5.5 * HOUR;
/** A provider has an hour to answer. Hours between 9 pm and 8 am do not count. */
const ANSWER = HOUR, WAKE = 8, SLEEP = 21;
const MIN_RATED = 5, LOW_STARS = 3, MAX_NO_SHOWS = 3, ANSWER_WAIT = 2 * DAY;

/** A time on a day in India, as milliseconds. */
export const indiaTime = (day: string, hour: number): number => Date.parse(`${day}T00:00:00Z`) + hour * HOUR - INDIA;
const indiaDate = (ms: number) => new Date(ms + INDIA).toISOString().slice(0, 10), indiaHour = (ms: number) => new Date(ms + INDIA).getUTCHours();
export const answerBy = (at: string): number => {
  const t = Date.parse(at), h = indiaHour(t), end = t + ANSWER;
  if (h >= WAKE && h < SLEEP && indiaHour(end) < SLEEP && indiaDate(end) === indiaDate(t)) return end;
  const left = h >= WAKE && h < SLEEP ? end - indiaTime(indiaDate(t), SLEEP) : ANSWER; // what is left of the hour runs on from the next morning
  return indiaTime(indiaDate(h >= WAKE ? t + DAY : t), WAKE) + left;
};
/** Is this day and window still bookable? */
export const bookable = (day: string, window: string, now = Date.now()): boolean => {
  const h = Object.prototype.hasOwnProperty.call(WINDOW_HOURS, window) ? WINDOW_HOURS[window as keyof typeof WINDOW_HOURS] : null;
  return Boolean(h) && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && indiaTime(day, h![0]) >= now + NOTICE_HOURS * HOUR && indiaTime(day, 0) <= now + BOOK_DAYS * DAY;
};

/** When the provider being asked must answer. An offer made overnight for the morning ends early enough to ask someone else. */
export const offerEnds = (j: { on?: string; slot: string; offer: { at: string } | null }): number => {
  const at = Date.parse(j.offer!.at), end = answerBy(j.offer!.at), starts = windowStart(j), early = starts - HOUR / 2;
  return Math.min(end, early > at + HOUR / 4 ? early : Math.max(starts, at + HOUR / 4));
};
export const windowStart = (j: { on?: string; slot: string }): number => indiaTime(j.on!, WINDOW_HOURS[j.slot as keyof typeof WINDOW_HOURS]?.[0] ?? 9);
export const openJob = (j: Job) => j.stage !== 'done' && j.stage !== 'stopped';
/** The day is fixed and the address is known, so the autopilot may run it. */
export const booked = (j: Job): j is Job & { on: string } => typeof j.on === 'string';
export const priced = (j: Job) => Boolean(j.lines?.length) && !basketTotal(j.lines!).quote;
export const areasOf = (p: Partner): string[] => p.areas ?? [p.area];
export const perDay = (p: Partner): number => p.perDay ?? Math.min(200, p.people * 4);

export interface Standing { stars: number | null; rated: number; done: number; noShows: number; /** Why no more work is offered, or null. */ held: 'stars' | 'noshow' | null }
/** How a provider has done, from finished work only. */
export function standing(s: LocalState, p: Partner, now = Date.now()): Standing {
  const done = s.jobs.filter((j) => j.partnerId === p.id && j.stage === 'done'), marks = done.flatMap((j) => (j.stars ? [j.stars] : [])), stars = marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : null;
  const noShows = s.noShows.filter((n) => n.partnerId === p.id && now - Date.parse(n.at) < 30 * DAY).length;
  return { stars, rated: marks.length, done: done.length, noShows, held: noShows >= MAX_NO_SHOWS ? 'noshow' : marks.length >= MIN_RATED && stars! < LOW_STARS ? 'stars' : null };
}
const load = (s: LocalState, p: Partner, day: string) => s.jobs.filter((j) => openJob(j) && j.on === day && (j.partnerId === p.id || j.offer?.partnerId === p.id)).length;
/** The best provider who can do this order: in the area, free that day, in good standing and not asked already. */
export function bestProvider(s: LocalState, j: Job & { on: string }, now = Date.now()): Partner | null {
  const fit = s.partners.filter((p) => p.status === 'approved' && p.biz === j.biz && p.userId !== j.userId && areasOf(p).includes(j.area) && !j.tried.includes(p.id) && !(p.awayUntil && j.on <= p.awayUntil) && load(s, p, j.on) < perDay(p) && !standing(s, p, now).held);
  const score = (p: Partner) => (standing(s, p, now).stars ?? 4) * 10 - (load(s, p, j.on) / perDay(p)) * 15;
  return fit.sort((a, b) => score(b) - score(a) || a.at.localeCompare(b.at))[0] ?? null;
}

export interface Act { key: string[]; action: 'local.stage' | 'local.offer' | 'local.pass' | 'local.flag'; detail: Record<string, unknown> & { id: string } }
/** What the rules say to do now. Each act has a key, so two people loading the app at once cannot do it twice. */
export function settle(s: LocalState, now = Date.now(), /** Services with no outside provider. */ own: readonly BusinessId[] = []): Act[] {
  return s.jobs.flatMap((j): Act[] => {
    if (!booked(j) || !openJob(j)) return [];
    const n = String(j.turn);
    if (j.offer && now > offerEnds(j)) return [{ key: ['pass', j.id, n], action: 'local.pass', detail: { id: j.id, partnerId: j.offer.partnerId, why: 'late', summary: 'A provider did not answer in time' } }];
    if (!s.auto.on || j.offer) return [];
    if (j.stage === 'new' && priced(j)) return [{ key: ['price', j.id], action: 'local.stage', detail: { id: j.id, stage: 'quoted', quote: basketTotal(j.lines!).total, summary: 'Price confirmed from the catalogue' } }];
    if (j.stage !== 'quoted' || j.partnerId || !(priced(j) || j.agreed) || !s.open.includes(j.biz) || own.includes(j.biz)) return [];
    const over = now > windowStart(j), p = over ? null : bestProvider(s, j, now), why = over ? 'over' : 'none';
    if (!p) return j.flag === why ? [] : [{ key: [why, j.id, n], action: 'local.flag', detail: { id: j.id, why, summary: over ? 'No one came or was found in time' : 'No provider is free' } }];
    return [{ key: ['offer', j.id, n], action: 'local.offer', detail: { id: j.id, partnerId: p.id, summary: 'Offered an order to a provider' } }];
  });
}
export const actId = (home: string, a: Act) => onceId(home, 'autopilot', ...a.key);

export type Attention = { kind: 'price' | 'provider' | 'stuck' | 'problem' | 'code' | 'team' | 'refund' | 'yes'; id: string } | { kind: 'approve' | 'held'; id: string };
/** The only things the owner has to look at. `own` are services SIXXAB's own team does. */
export function attention(s: LocalState, own: readonly BusinessId[], now = Date.now()): Attention[] {
  const rank: Attention['kind'][] = ['problem', 'refund', 'code', 'stuck', 'provider', 'price', 'team', 'yes', 'approve', 'held'];
  const jobs = s.jobs.flatMap((j): Attention[] => {
    const i = j.issue; if (i && i.state !== 'closed' && (PERSON_NOW.includes(i.kind) || i.kind === 'late' || now - Date.parse(i.at) > ANSWER_WAIT)) return [{ kind: 'problem', id: j.id }];
    if (j.paid && !j.refunded && (j.stage === 'stopped' || j.cash !== null)) return [{ kind: 'refund', id: j.id }];
    if (!booked(j) || !openJob(j)) return [];
    if (j.misses >= MAX_CODE_TRIES && j.step !== 'started') return [{ kind: 'code', id: j.id }];
    if (j.stage === 'new' && (!priced(j) || !s.auto.on)) return [{ kind: 'price', id: j.id }];
    const p = s.partners.find((x) => x.id === j.partnerId);
    if (j.stage === 'active' && (now > indiaTime(j.on, 24) + DAY / 2 || (p && p.status !== 'approved'))) return [{ kind: 'stuck', id: j.id }];
    if (j.stage === 'quoted' && !j.offer && !j.partnerId && (priced(j) || j.agreed)) return [{ kind: own.includes(j.biz) ? 'team' : 'provider', id: j.id }];
    if (j.stage === 'quoted' && !priced(j) && !j.agreed && now - Date.parse(j.quotedAt ?? j.at) > DAY) return [{ kind: 'yes', id: j.id }];
    return own.includes(j.biz) && j.stage === 'active' && !j.partnerId ? [{ kind: 'team', id: j.id }] : [];
  });
  const people = s.partners.flatMap((p): Attention[] => (p.status === 'pending' ? [{ kind: 'approve', id: p.id }] : p.status === 'approved' && standing(s, p, now).held ? [{ kind: 'held', id: p.id }] : []));
  return [...jobs, ...people].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind));
}
/** How much ran by itself: orders no person at SIXXAB had to touch. */
export function ownerSums(s: LocalState) {
  const all = s.jobs.filter(booked), done = all.filter((j) => j.stage === 'done'), marks = done.flatMap((j) => (j.stars ? [j.stars] : []));
  return { orders: all.length, open: all.filter(openJob).length, done: done.length, byItself: done.filter((j) => !j.touched).length, value: done.reduce((n, j) => n + (j.quote ?? 0), 0), stars: marks.length ? Math.round((marks.reduce((a, b) => a + b, 0) / marks.length) * 10) / 10 : null, providers: s.partners.filter((p) => p.status === 'approved').length };
}
export const AREA_LIST: readonly string[] = AREAS;
