// Sample records for the private preview of the portal. Everything stays in this browser tab; nothing is sent or saved.
import { MemoryStore } from '../../core/store.js';
import { actLocal, checkRequest, loadLocal, saveRequest, viewLocal } from '../../core/local-desk.js';

const HOME = 'home', PEOPLE = { customer: { userId: 'sample-customer', label: 'Sample customer', admin: false }, partner: { userId: 'sample-partner', label: 'Sample partner', admin: false }, owner: { userId: 'sample-owner', label: 'Sample owner', admin: true } };
export async function samplePortal() {
  const store = new MemoryStore();
  let me = PEOPLE.customer, n = 0;
  const ask = async (who, b) => saveRequest(store, HOME, who, b.action, checkRequest(await loadLocal(store, HOME), who, b), `sample-${++n}`);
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
    get: async () => viewLocal(await loadLocal(store, HOME), me),
    post: async (b) => { if (b.action === 'job' || b.action === 'partner') await ask(me, b); else await act(me, b); return { state: viewLocal(await loadLocal(store, HOME), me) }; },
  };
}
