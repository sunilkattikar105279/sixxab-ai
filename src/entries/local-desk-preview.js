// Sample records for the private preview of the portal. Everything stays in this browser tab; nothing is sent or saved.
import { business } from '../../core/local.js';
import { CATALOG } from '../../core/local-catalog.js';
import { MemoryStore } from '../../core/store.js';
import { CHECKS, CHECK_NAME, consentText } from '../../core/sector-words.js';
import { BILL_ACTIONS, actBills, loadBills, viewBills } from '../../core/bills.js';
import { STAFF_ACTIONS, actStaff } from '../../core/staff.js';
import { actFlow, loadFlow, joinPilot, pilotOn, memberCode, prepareStep, startCase, viewFlow } from '../../core/workflow.js';
import { actLocal, checkRequest, loadLocal, runAutopilot, saveRequest, saveWant, viewLocal, viewWants } from '../../core/local-desk.js';
import { WINDOWS } from '../../core/fulfil.js';
import { addressNote, withPeople } from '../../core/local-people.js';

/** Stand-ins for what the agents write, so the preview needs no AI. */
const DRAFTS = {
  enquiry: 'Hello [NAME], thank you for asking about {name} in {area}.\n\nTo plan this well, which day suits you, and is there anything we should know before we come?\n\nYou pay nothing until you have seen and agreed the price.',
  visit: 'Times to offer: [CHECK] morning, [CHECK] evening or [CHECK] weekend.\n\nAsk: what goes wrong today, who decides, and when it must start.\nLook at: the place, the papers and anything unsafe.',
  quote: 'Hello [NAME], here is your quote for {name}.\n\n{lines}\n\nThis is the price from our list. Reply yes and we will send a payment link, or tell us what to change.',
  pay: 'Hello [NAME], your quote is agreed. Please pay here: [PAYMENT LINK]\n\n{lines}\n\nYou can pay by UPI, card or netbanking. We never ask for a PIN or an OTP.',
  deliver: '1. Confirm the day and the address with the customer.\n2. Do the work as quoted.\n3. Show the customer the result.\n4. Record: {proof}.',
  review: 'Hello [NAME], the work is finished. Did anything go wrong, or could anything be better? Please tell us honestly. A person reads every reply.',
  repeat: 'Hello [NAME], would you like us to come again next month? The price stays as on our list. No reply is needed if you do not.',
};
const IN = {
  hi: { enquiry: 'नमस्ते [NAME], {name} के बारे में पूछने के लिए धन्यवाद।\n\nआपको कौन सा दिन ठीक रहेगा? आने से पहले हमें कुछ जानना चाहिए?', visit: 'समय: [CHECK] सुबह, [CHECK] शाम या [CHECK] शनिवार-रविवार।\n\nपूछें: क्या चाहिए, कौन तय करेगा और कब शुरू करना है।', quote: 'नमस्ते [NAME], आपका कोटेशन:\n\n{lines}\n\nठीक लगे तो हाँ लिखें, या बताएँ क्या बदलना है।', pay: 'नमस्ते [NAME], कोटेशन तय हो गया है। कृपया यहाँ payment करें: [PAYMENT LINK]\n\n{lines}\n\nहम कभी PIN या OTP नहीं माँगते।', deliver: '1. ग्राहक से दिन पक्का करें।\n2. तय काम करें।\n3. ग्राहक को दिखाएँ।\n4. नोट करें: {proof}.', review: 'नमस्ते [NAME], काम पूरा हो गया। कुछ ग़लत हुआ या बेहतर हो सकता था? कृपया सच-सच बताएँ।', repeat: 'नमस्ते [NAME], क्या आप फिर से booking करना चाहेंगे? कीमत हमारी सूची के अनुसार रहेगी।' },
  mr: { enquiry: 'नमस्कार [NAME], {name} बद्दल विचारल्याबद्दल धन्यवाद.\n\nतुम्हाला कोणता दिवस सोयीचा आहे? येण्याआधी आम्हाला काही माहीत असायला हवे का?', visit: 'वेळ: [CHECK] सकाळ, [CHECK] संध्याकाळ किंवा [CHECK] शनिवार-रविवार.\n\nविचारा: काय हवे, कोण ठरवणार आणि कधी सुरू करायचे.', quote: 'नमस्कार [NAME], तुमचे कोटेशन:\n\n{lines}\n\nठीक वाटल्यास हो लिहा, किंवा काय बदलायचे ते सांगा.', pay: 'नमस्कार [NAME], कोटेशन ठरले आहे. कृपया येथे payment करा: [PAYMENT LINK]\n\n{lines}\n\nआम्ही कधीही PIN किंवा OTP मागत नाही.', deliver: '1. ग्राहकाकडून दिवस पक्का करा.\n2. ठरलेले काम करा.\n3. ग्राहकाला दाखवा.\n4. नोंद करा: {proof}.', review: 'नमस्कार [NAME], काम पूर्ण झाले. काही चुकले का, किंवा अजून चांगले होऊ शकले असते का? कृपया खरे सांगा.', repeat: 'नमस्कार [NAME], पुन्हा booking करायचे आहे का? किंमत आमच्या यादीप्रमाणेच राहील.' },
};
const sampleDraft = (c, p, lang) => (IN[lang] ?? DRAFTS)[c.step].replace('{name}', p.kind === 'business' ? c.lines[0].name.toLowerCase() : p.name).replace('{area}', c.area).replace('{lines}', c.lines.map((l) => `${l.qty} x ${l.name ?? CATALOG[p.id].find((i) => i.id === l.id).name[0]}: ${l.price === null ? '[PRICE]' : `₹${(l.price * l.qty).toLocaleString('en-IN')}`}`).join('\n') || '[PRICE]').replace('{proof}', p.proof.map((x) => x.label.toLowerCase()).join('; '));
const HOME = 'home', PEOPLE = { customer: { userId: 'sample-customer', label: 'Sample customer', admin: false }, partner: { userId: 'sample-partner', label: 'Sample partner', admin: false }, owner: { userId: 'sample-owner', label: 'Sample owner', admin: true }, business: { userId: 'sample-business', label: 'Sample business', admin: false } };
const SHOP_ORG = 'a1b2c3d4-0000-4000-8000-000000000001';
export async function samplePortal() {
  const store = new MemoryStore();
  let me = PEOPLE.customer, n = 0;
  const contacts = [], region = { region: 'in', open: true, checks: Object.fromEntries(CHECKS.map((c) => [c, true])) };
  const ask = async (who, b) => {
    const record = checkRequest(await loadLocal(store, HOME), who, b), id = `sample-${++n}`;
    contacts.unshift({ id, name: b.name || `Sample person ${n}`, phone: b.phone || '00000 00000', need: `${business(b.biz).name}, ${b.area}${addressNote(b.address)}`, erased_at: null });
    await saveRequest(store, HOME, who, b.action, record, id); await runAutopilot(store, HOME);
  };
  const act = async (who, b) => { await actLocal(store, HOME, who, b); await runAutopilot(store, HOME); }, state = () => loadLocal(store, HOME);
  const days = [1, 2, 3].map((d) => new Date(Date.now() + 5.5 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10)), other = { ...PEOPLE.customer, userId: 'sample-customer-2' }, second = { ...PEOPLE.partner, userId: 'sample-partner-2' };
  for (const biz of ['press', 'homewatch', 'water', 'career', 'maker']) await act(PEOPLE.owner, { action: 'open', biz, open: true });
  for (const [who, biz, name, people] of [[PEOPLE.partner, 'press', 'Sample Press Shop', 6], [second, 'homewatch', 'Sample Visitor', 2]]) { await ask(who, { action: 'partner', biz, area: 'Wakad', areas: ['Wakad', 'Pimple Saudagar', 'Hinjewadi'], people, perDay: 12, name }); await act(PEOPLE.owner, { action: 'partner_review', id: (await state()).partners.at(-1).id, status: 'approved' }); }
  await ask({ ...second, userId: 'sample-partner-3' }, { action: 'partner', biz: 'water', area: 'Pimple Saudagar', areas: ['Pimple Saudagar', 'Wakad'], people: 3, perDay: 2, name: 'Sample Tank Service' });
  const order = async (who, biz, area, day, slot, lines, name) => { await ask(who, { action: 'job', biz, area, on: days[day], slot: WINDOWS[slot], address: 'Flat 402, Sample Heights', lines, name }); return (await state()).jobs.at(-1); };
  const old = await order(PEOPLE.customer, 'press', 'Wakad', 0, 0, [{ id: 'everyday', qty: 20 }], 'Sample Customer'); // one finished, one booked, one being asked, one that needs the owner
  for (const b of [{ action: 'take' }, { action: 'begin', code: old.code }, { action: 'finish' }, { action: 'cash' }]) await act(PEOPLE.partner, { ...b, id: old.id });
  const next = await order(PEOPLE.customer, 'press', 'Wakad', 1, 0, [{ id: 'everyday', qty: 12 }, { id: 'saree', qty: 2 }], 'Sample Customer'); await act(PEOPLE.partner, { action: 'take', id: next.id });
  await order(other, 'press', 'Pimple Saudagar', 2, 2, [{ id: 'blazer', qty: 3 }], 'Sample Neighbour'); await order(other, 'water', 'Wakad', 2, 1, [{ id: 'meter', qty: 1 }], 'Sample Society');
  const seen = async () => { const s = await state(); return { ...await withPeople(viewLocal(s, me), s, async (ids) => contacts.filter((c) => ids.includes(c.id))), ...await viewWants(store, HOME, me) }; };
  await joinPilot(store, HOME, SHOP_ORG, { label: 'Sample business' }, { pack: 'own-salon', area: 'Wakad' }); await actFlow(store, HOME, PEOPLE.owner, { action: 'pilot', orgId: SHOP_ORG, on: true }, { jobs: [] });
  { // one finished sale, one on credit and one waiting for its invoice
    const who = { label: 'Sample business', business: { on: true, live: true } }, none = { jobs: [] }, step = (id, s, proof) => actFlow(store, SHOP_ORG, who, { action: 'approve', id, step: s, how: 'self', proof }, none), bill = async (b) => { const s = await loadFlow(store, SHOP_ORG); await actBills(store, SHOP_ORG, who.label, b, s.cases, s.items); };
    await bill({ action: 'tax', status: 'none', prefix: 'SAL', incl: true, days: 7 });
    for (const [item, qty] of [['i1', 2], ['i2', 1], ['i2', 2]]) { const c = await startCase(store, SHOP_ORG, who, { item, qty }, none); for (const s of ['enquiry', 'visit', 'quote']) await step(c.id, s); if (item === 'i1' || qty === 1) await bill({ action: 'invoice', id: c.id }); }
    const first = viewBills(await loadBills(store, SHOP_ORG), []).invoices.at(-1); await bill({ action: 'paid', id: first.id, amount: 600, method: 'upi' });
  }
  const seenFlow = async () => (me === PEOPLE.owner ? viewFlow(store, HOME, await loadLocal(store, HOME)) : viewFlow(store, SHOP_ORG, { jobs: [] }, new Date(), { on: await pilotOn(store, SHOP_ORG), live: true, code: memberCode(SHOP_ORG) }));
  return {
    roles: ['customer', 'partner', 'owner'], as: (k) => { me = PEOPLE[k]; },
    info: () => ({ regions: [region], consent: Object.fromEntries(['en', 'hi', 'mr'].map((l) => [l, consentText('Homsaya by SIXXAB', l)])) }),
    people: () => ({ regions: [region], checkNames: CHECK_NAME, contacts }),
    kit: (b) => {
      if (b.action === 'erase') Object.assign(contacts.find((c) => c.id === b.id), { name: null, phone: null, need: null, erased_at: 'now' });
      else { Object.assign(region.checks, b.checks); region.open = (b.open ?? region.open) && Object.values(region.checks).every(Boolean); }
    },
    flow: async () => (me === PEOPLE.owner || me === PEOPLE.business ? seenFlow() : null), bills: async () => loadBills(store, SHOP_ORG),
    flowPost: async (b) => {
      const own = me === PEOPLE.owner ? null : SHOP_ORG, at = own ?? HOME, local = own ? { jobs: [] } : await loadLocal(store, HOME), who = { label: me.label, ...(own ? { business: { on: await pilotOn(store, own), live: true } } : {}) };
      if (b.action === 'join') await joinPilot(store, HOME, SHOP_ORG, who, b);
      else if (b.action === 'start') await startCase(store, at, who, b, local);
      else if (b.action === 'prepare') await prepareStep(store, at, who, b, 0, async (_agent, started, c, p, lang) => { const taskId = `task-${++n}`; await started(taskId); await new Promise((r) => setTimeout(r, 700)); return { taskId, text: sampleDraft(c, p, lang) }; });
      else if (own && STAFF_ACTIONS.includes(b.action)) await actStaff(store, at, who.label, b, (await loadFlow(store, at)).cases.map((c) => c.id));
      else if (own && BILL_ACTIONS.includes(b.action)) { const s = await loadFlow(store, at); await actBills(store, at, who.label, b, s.cases, s.items); }
      else await actFlow(store, at, who, b, local);
      return { state: await seenFlow() };
    },
    get: seen,
    post: async (b) => {
      if (b.action === 'ask') { await new Promise((r) => setTimeout(r, 700)); return { answer: { text: 'This is a sample answer. In the live app the AI assistant reads your orders and our rules, and answers in your language.', act: b.id ? 'move' : null } }; }
      if (b.action === 'job' || b.action === 'partner') await ask(me, b); else if (b.action === 'want') await saveWant(store, HOME, me, b); else await act(me, b);
      return { state: await seen() };
    },
  };
}
