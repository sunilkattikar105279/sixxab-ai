// Checks what people type before any SIXXAB Bazaar rule runs. Every refusal is worded for the person reading it.
import { BazaarError } from './bazaar-store.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@,;"<>|]{1,80}@[^\s@,;"<>|]{1,100}\.[a-z]{2,24}$/;
// Every seller in the trade reads the product line, so it must not carry a person's contact details.
export const CONTACT = /\S+@\S+\.\S+|(?:\d[\s().-]?){10,}/;
export const DAY = 864e5;
const YEAR = 366 * DAY;


export const text = (v: unknown, what: string, min: number, max: number): string => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (s.length < min || s.length > max) throw new BazaarError(`${what}: use ${min} to ${max} characters`);
  return s;
};
export const id = (v: unknown): string => { if (typeof v !== 'string' || !UUID.test(v)) throw new BazaarError('Not found', 404); return v; };
export const num = (v: unknown, what: string, min: number, max: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw new BazaarError(`${what}: use ${min} to ${max}`);
  return n;
};
export const oneOf = (v: unknown, list: string[], what: string): string => { if (typeof v !== 'string' || !list.includes(v)) throw new BazaarError(`Choose a ${what}`); return v; };
/** A day from yesterday (it may still be yesterday somewhere) up to a year ahead; `back` allows older days. */
export function day(v: unknown, what: string, back = 2): string {
  const t = typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) throw new BazaarError(`${what}: pick a date`);
  if (t < Date.now() - back * DAY || t > Date.now() + YEAR) throw new BazaarError(`${what}: pick a date within ${back > 366 ? 'the last few years' : 'a year'}`);
  return v as string;
}
export const emails = (v: unknown): string[] => {
  const out = [...new Set(text(v, 'Emails', 5, 1000).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  if (out.length > 10 || out.some((e) => !EMAIL.test(e))) throw new BazaarError('Add 1 to 10 valid emails');
  return out;
};
/** Text of several lines, kept as written. */
export function lines(v: unknown, what: string, min: number, max: number): string {
  const s = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '';
  if (s.length < min || s.length > max) throw new BazaarError(`${what}: use ${min} to ${max} characters`);
  return s;
}
export const today = (add = 0) => new Date(Date.now() + add * DAY).toISOString().slice(0, 10);
