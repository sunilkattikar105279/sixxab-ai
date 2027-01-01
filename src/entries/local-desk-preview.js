// Sample records for the private preview of the portal. Everything stays in this browser tab; nothing is sent or saved.
import { business } from '../../core/local.js';
import { MemoryStore } from '../../core/store.js';
import { CHECKS, CHECK_NAME, consentText } from '../../core/sector-words.js';
import { actLocal, checkRequest, loadLocal, saveRequest, viewLocal } from '../../core/local-desk.js';

const HOME = 'home', PEOPLE = { customer: { userId: 'sample-customer', label: 'Sample customer', admin: false }, partner: { userId: 'sample-partner', label: 'Sample partner', admin: false }, owner: { userId: 'sample-owner', label: 'Sample owner', admin: true } };
export async function samplePortal() {
  const store = new MemoryStore();
  let me = PEOPLE.customer, n = 0;
  const contacts = [], region = { region: 'in', open: true, checks: Object.fromEntries(CHECKS.map((c) => [c, true])) };
  const ask = async (who, b) => {
    const record = checkRequest(await loadLocal(store, HOME), who, b), id = `sample-${++n}`;
    contacts.unshift({ id, name: b.name || `Sample person ${n}`, phone: b.phone || '00000 00000', need: `${business(b.biz).name}, ${b.area}`, erased_at: null });
    await saveRequest(store, HOME, who, b.action, record, id);
  };
  const act = (who, b) => actLocal(store, HOME, who, b), jobs = async () => (await loadLocal(store, HOME)).jobs;
  for (const biz of ['press', 'water', 'waste', 'career']) await act(PEOPLE.owner, { action: 'open', biz, open: true });
  await ask(PEOPLE.partner, { action: 'partner', biz: 'press', area: 'Wakad', people: 6 });
  await act(PEOPLE.owner, { action: 'partner_review', id: (await loadLocal(store, HOME)).partners[0].id, status: 'approved' });
  await ask({ ...PEOPLE.partner, userId: 'sample-partner-2' }, { action: 'partner', biz: 'water', area: 'Pimple Saudagar', people: 3 });
  await ask(PEOPLE.customer, { action: 'job', biz: 'press', area: 'Pimple Saudagar', size: 60, slot: 'Evening' });
  await ask(PEOPLE.customer, { action: 'job', biz: 'water', area: 'Wakad', size: 240, slot: 'Weekend' });
  await ask({ ...PEOPLE.customer, userId: 'sample-customer-2' }, { action: 'job', biz: 'waste', area: 'Hinjewadi', size: 320, slot: 'Morning' });
  const [press, water] = await jobs();
  await act(PEOPLE.owner, { action: 'stage', id: press.id, stage: 'visit' }); await act(PEOPLE.owner, { action: 'stage', id: press.id, stage: 'quoted', quote: 900 });
  await act(PEOPLE.owner, { action: 'assign', id: press.id, partnerId: (await loadLocal(store, HOME)).partners[0].id }); await act(PEOPLE.owner, { action: 'stage', id: press.id, stage: 'active' });
  await act(PEOPLE.owner, { action: 'stage', id: water.id, stage: 'visit' });
  return {
    roles: Object.keys(PEOPLE), as: (k) => { me = PEOPLE[k]; },
    info: () => ({ regions: [region], consent: Object.fromEntries(['en', 'hi', 'mr'].map((l) => [l, consentText('Homsaya by SIXXAB', l)])) }),
    people: () => ({ regions: [region], checkNames: CHECK_NAME, contacts }),
    kit: (b) => {
      if (b.action === 'erase') Object.assign(contacts.find((c) => c.id === b.id), { name: null, phone: null, need: null, erased_at: 'now' });
      else { Object.assign(region.checks, b.checks); region.open = (b.open ?? region.open) && Object.values(region.checks).every(Boolean); }
    },
    get: async () => viewLocal(await loadLocal(store, HOME), me),
    post: async (b) => { if (b.action === 'job' || b.action === 'partner') await ask(me, b); else await act(me, b); return { state: viewLocal(await loadLocal(store, HOME), me) }; },
  };
}
