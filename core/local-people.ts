// Who sees whose name, phone and address on a Homsaya order. They live in the erasable contact table, never in the order itself.
// A customer and their provider see each other from the moment the order is taken until two days after it ends, or while work
// that is not right is being put right. A report about safety or money never brings a customer's details back. SIXXAB sees only the people behind something that needs a person.
import { booked } from './fulfil.js';
import type { Job, LocalState, LocalView } from './local-desk.js';
import type { Lang } from './sector-words.js';

export interface PersonRow { id: string; name: string | null; phone: string | null; need: string | null; erased_at: string | null }
const ADDRESS = 'Address: ', KEEP_MS = 2 * 86_400_000;
/** How an address is kept inside the contact row. */
export const addressNote = (address: unknown): string => (typeof address === 'string' ? `. ${ADDRESS}${address.replace(/[|\s]+/g, ' ').trim().slice(0, 160)} |` : '');
export const addressOf = (row: PersonRow): string => row.need?.split(ADDRESS)[1]?.split(' |')[0] ?? '';
/** Added to the consent a customer or provider gives, and saved with it. */
export const SHARE_TEXT: Record<'job' | 'partner', Record<Lang, string>> = {
  job: { en: 'The provider who accepts my order may see my name, phone and address to do the work.', hi: 'मेरा ऑर्डर स्वीकार करने वाले प्रदाता काम के लिए मेरा नाम, फ़ोन और पता देख सकते हैं।', mr: 'माझी ऑर्डर स्वीकारणारे सेवा देणारे कामासाठी माझे नाव, फोन आणि पत्ता पाहू शकतात.' },
  partner: { en: 'Customers whose orders I accept may see my name and phone.', hi: 'जिन ग्राहकों के ऑर्डर मैं स्वीकार करूँ, वे मेरा नाम और फ़ोन देख सकते हैं।', mr: 'मी ज्यांच्या ऑर्डर स्वीकारतो ते ग्राहक माझे नाव आणि फोन पाहू शकतात.' },
};
const shared = (j: Job, now: number) => booked(j) && Boolean(j.partnerId) && (j.stage === 'active' || (j.stage === 'done' && (now - Date.parse(j.doneAt ?? j.at) < KEEP_MS || (j.issue?.kind === 'quality' && j.issue.state !== 'closed'))));

/** Adds the people to a view that already holds only this person's own orders. `read` fetches contact rows by id. */
export async function withPeople(view: LocalView, s: LocalState, read: (ids: string[]) => Promise<PersonRow[]>, now = Date.now()) {
  const jobs = new Map(s.jobs.map((j) => [j.id, j])), partners = new Map(s.partners.map((p) => [p.id, p])), need = new Set((view.board?.attention ?? []).map((a) => a.id));
  const own = [...view.jobs, ...view.work].flatMap((j) => { const x = jobs.get(j.id)!; return shared(x, now) ? [x] : []; }), ok = new Set(own.map((j) => j.id)), watched = [...need].flatMap((id) => jobs.get(id) ?? []);
  const refs = [...own, ...watched].flatMap((j) => [j.ref, partners.get(j.partnerId ?? '')?.ref ?? '']).concat([...need].flatMap((id) => partners.get(id)?.ref ?? [])).filter(Boolean);
  if (!refs.length) return view;
  const rows = new Map((await read([...new Set(refs)])).filter((r) => !r.erased_at).map((r) => [r.id, r]));
  const person = (ref?: string) => { const r = rows.get(ref ?? ''); return r ? { name: r.name ?? '', phone: r.phone ?? '', address: addressOf(r) } : undefined; };
  const provider = (id: string) => { const x = person(partners.get(jobs.get(id)?.partnerId ?? '')?.ref); return x && { name: x.name, phone: x.phone }; };
  return { ...view,
    jobs: view.jobs.map((j) => (ok.has(j.id) ? { ...j, provider: provider(j.id) } : j)),
    work: view.work.map((j) => (ok.has(j.id) ? { ...j, customer: person(jobs.get(j.id)!.ref) } : j)),
    board: view.board && { ...view.board, attention: view.board.attention.map((a) => ({ ...a, customer: person(jobs.get(a.id)?.ref), provider: provider(a.id) ?? person(partners.get(a.id)?.ref) })) },
  };
}
