// Invoices and payments due for a small business (docs/workflow.md). Each invoice is made from a case, numbered in order, and never
// edited: a mistake is cancelled by a credit note. Amounts are in paise.
// Numbers cannot repeat: each one decides the id of its log row, and the database takes an id only once.
// The customer's name, address and GSTIN never come here. The owner types them on the phone when printing.
import { STEPS, pack, type StepId } from './packs.js';
import { nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class BillError extends Error { constructor(message: string, public status = 400) { super(message); } }
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new BillError(message, status); }

export const BILL_EVENTS = ['bill.tax', 'bill.invoice', 'bill.paid', 'bill.credit', 'bill.advance', 'bill.refund'] as const;
/** GST rates an item may carry, in per cent: the main rates, nil, and 3% for jewellery. */
export const RATES = [0, 3, 5, 18, 40] as const;
export const DUE_DAYS = [0, 7, 15, 30] as const;
export const METHODS = ['upi', 'cash', 'bank', 'card'] as const;
export const CREDIT_REASONS = { wrong: 'Wrong details', returned: 'Goods returned', cancelled: 'Work cancelled' } as const;
/** From this value an invoice to someone without a GSTIN must carry their name and address (CGST Rule 46). */
export const NAME_NEEDED_PAISE = 5_000_000;
const MAX_TOTAL_PAISE = 10_000_000_000, MAX_PRICE = 10_000_000;

export type TaxStatus = 'none' | 'regular' | 'composition';
export interface TaxSettings { status: TaxStatus; prefix: string; /** Prices on the list already include GST. */ incl: boolean; days: number }
export const DEFAULT_TAX: TaxSettings = { status: 'none', prefix: 'INV', incl: true, days: 0 };
export interface BillLine { name: string; qty: number; price: number; hsn: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number }
export interface Payment { at: string; amount: number; method: (typeof METHODS)[number]; /** The receipt number, when it was taken as an advance. */ advance?: string }
export interface Invoice {
  id: string; kind: 'tax' | 'mixed' | 'supply' | 'bill'; composition: boolean; no: number; code: string; fy: string; series: 'real' | 'practice'; at: string; date: string; dueOn: string;
  caseId: string; caseNo: number; inter: boolean; b2b: boolean; lines: BillLine[]; taxable: number; cgst: number; sgst: number; igst: number; roundOff: number; total: number;
  payments: Payment[]; credit: { no: number; code: string; date: string; reason: keyof typeof CREDIT_REASONS } | null;
}
/** Money taken before there is an invoice. It counts on the case's invoice once that is made. A refund gives it back in full. */
export interface Advance { id: string; no: number; code: string; fy: string; series: 'real' | 'practice'; at: string; date: string; caseId: string; caseNo: number; amount: number; method: (typeof METHODS)[number]; kind: 'tax' | 'plain'; composition: boolean; rate: number; inter: boolean; taxable: number; cgst: number; sgst: number; igst: number; refund: { no: number; code: string; date: string } | null }
export interface BillState { tax: TaxSettings; invoices: Invoice[]; advances: Advance[] }

// ---------- dates, ids and sums ----------

/** The calendar day in India. */
export const indiaDay = (at: string | number): string => new Date(new Date(at).getTime() + 19_800_000).toISOString().slice(0, 10);
/** The Indian financial year, April to March, as 2627. */
export const yearOf = (day: string): string => { const y = Number(day.slice(0, 4)), from = Number(day.slice(5, 7)) >= 4 ? y : y - 1; return `${from % 100}`.padStart(2, '0') + `${(from + 1) % 100}`.padStart(2, '0'); };
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** A row id made from what may exist only once. */
export async function onceId(...parts: (string | number)[]): Promise<string> {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')))).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x80; h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
export interface Priced { name: string; qty: number; price: number; hsn: string; rate: number }
/** Works out the tax on each line and rounds the bill to a whole rupee. Prices are whole rupees. */
export function addUp(lines: Priced[], charge: boolean, incl: boolean, inter: boolean) {
  const out = lines.map((l): BillLine => {
    const gross = l.price * l.qty * 100, rate = charge ? l.rate : 0, taxable = charge && incl ? Math.round((gross * 100) / (100 + rate)) : gross;
    const half = inter ? 0 : Math.round((taxable * rate) / 200);
    return { ...l, rate, taxable, cgst: half, sgst: half, igst: inter ? Math.round((taxable * rate) / 100) : 0 };
  });
  const sum = (k: 'taxable' | 'cgst' | 'sgst' | 'igst') => out.reduce((n, l) => n + l[k], 0), exact = sum('taxable') + sum('cgst') + sum('sgst') + sum('igst'), total = Math.round(exact / 100) * 100;
  return { lines: out, taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), roundOff: total - exact, total };
}
const kindOf = (status: TaxStatus, rates: number[]): Invoice['kind'] => (status === 'none' ? 'bill' : status === 'composition' || rates.every((r) => r === 0) ? 'supply' : rates.some((r) => r === 0) ? 'mixed' : 'tax');
export const paidOn = (i: Invoice): number => i.payments.reduce((n, p) => n + p.amount, 0);
export const owed = (i: Invoice): number => (i.credit ? 0 : Math.max(0, i.total - paidOn(i)));

// ---------- the log ----------

/** Reads invoices first, then credit notes, then payments, so clocks that differ a little cannot hide a row. Every saved payment
 *  counts, also on an invoice cancelled at the same moment: the owner has that money and must settle it. */
export function computeBills(events: AuditEvent[]): BillState {
  const of = (action: (typeof BILL_EVENTS)[number]) => events.filter((e) => e.action === action), detail = (e: AuditEvent) => e.detail as Record<string, any>;
  const refunds = new Map(of('bill.refund').reverse().map((e) => [detail(e).id, detail(e).refund as Advance['refund']]));
  const advances = of('bill.advance').map((e): Advance => ({ ...detail(e).record, id: e.id, at: e.at, refund: refunds.get(e.id) ?? null })), held = advances.filter((a) => !a.refund);
  const credits = new Map(of('bill.credit').reverse().map((e) => [detail(e).id, detail(e).credit as Invoice['credit']])), paid = of('bill.paid');
  return {
    advances, tax: (of('bill.tax').at(-1)?.detail.tax as TaxSettings | undefined) ?? DEFAULT_TAX,
    invoices: of('bill.invoice').map((e) => ({ ...detail(e).record, id: e.id, at: e.at, credit: credits.get(e.id) ?? null, payments: [...(credits.has(e.id) ? [] : held.filter((a) => a.caseId === detail(e).record.caseId).map((a) => ({ at: a.at, amount: a.amount, method: a.method, advance: a.code }))), ...paid.filter((p) => detail(p).id === e.id).map((p) => ({ at: p.at, amount: detail(p).amount, method: detail(p).method }))] })),
  };
}
export const loadBills = async (store: Store, org: string): Promise<BillState> => computeBills(await store.listAuditByActions(org, [...BILL_EVENTS]));
/** The invoice a case stands on: its newest one that was not cancelled. */
export const invoiceFor = (b: BillState, caseId: string): Invoice | undefined => b.invoices.filter((i) => i.caseId === caseId && !i.credit).at(-1);

/** Advances a case still holds that are not on an invoice. */
export const heldFor = (b: BillState, caseId: string): number => (invoiceFor(b, caseId) ? 0 : b.advances.filter((a) => a.caseId === caseId && !a.refund).reduce((n, a) => n + a.amount, 0));
/** What the payment step stands on: an invoice with money due, an advance with no invoice yet, or neither. */
export const payState = (b: BillState, caseId: string): 'due' | 'part' | 'none' => { const i = invoiceFor(b, caseId); return i ? (owed(i) > 0 ? 'due' : 'none') : heldFor(b, caseId) > 0 ? 'part' : 'none'; };

// ---------- what an owner may do ----------

type Input = Record<string, unknown>;
export interface BillCase { id: string; no: number; sample: boolean; pack: string; step: StepId | 'closed' | 'stopped'; lines: { id: string; qty: number; price: number | null; name?: string }[] }
export interface BillItem { id: string; name: string; hsn?: string; rate?: number }
const BUSY = 'Someone else saved at the same moment. Please look and try again.';
/** Saves a row that may exist only once. */
async function once(store: Store, org: string, actor: string, action: (typeof BILL_EVENTS)[number], id: string, detail: Input) { need(await store.auditOnce({ id, orgId: org, at: nowIso(), actor, action, taskId: null, detail }), BUSY, 409); }
const nextNo = (a: { no: number }[]): number => Math.max(0, ...a.map((x) => x.no)) + 1;
const quoted = (c: BillCase): boolean => c.step !== 'stopped' && (c.step === 'closed' || STEPS.indexOf(c.step) >= STEPS.indexOf('pay'));

/** Whether a case can have an invoice now: its quote is agreed and it has none. */
export const canInvoice = (c: BillCase, b: BillState): boolean => pack(c.pack)?.kind === 'business' && quoted(c) && !invoiceFor(b, c.id);

export async function actBills(store: Store, org: string, label: string, b: Input, cases: BillCase[], items: BillItem[], today = indiaDay(Date.now())): Promise<void> {
  const s = await loadBills(store, org);
  const find = (): Invoice => { const i = s.invoices.find((x) => x.id === b.id); need(i, 'That invoice was not found', 404); return i; };
  if (b.action === 'tax') {
    const t = { status: b.status, prefix: String(b.prefix ?? '').trim().toUpperCase(), incl: b.incl === true, days: Number(b.days) } as TaxSettings;
    need(['none', 'regular', 'composition'].includes(t.status), 'Pick your GST status'); need(/^[A-Z]{2,4}$/.test(t.prefix), 'Use 2 to 4 letters before the number'); need((DUE_DAYS as readonly number[]).includes(t.days), 'Pick when payment is due');
    need(s.tax.prefix === t.prefix || !s.invoices.some((i) => i.series === 'real' && i.fy === yearOf(today)), 'These letters stay the same until the next financial year, so your numbers have no gap', 409);
    await store.audit({ id: globalThis.crypto.randomUUID(), orgId: org, at: nowIso(), actor: label, action: 'bill.tax', taskId: null, detail: { tax: t, summary: 'Invoice settings saved' } }); return;
  }
  if (b.action === 'invoice') {
    const c = cases.find((x) => x.id === b.id); need(c, 'That case was not found', 404); need(quoted(c), 'Agree the quote first', 409); need(!invoiceFor(s, c.id), 'This case already has an invoice', 409);
    const typed = (b.prices ?? {}) as Record<string, unknown>, regular = s.tax.status === 'regular', inter = b.inter === true;
    need(!(inter && s.tax.status === 'composition'), 'A composition business cannot sell to another state');
    need(c.lines.length, 'This case has no items');
    const lines = c.lines.map((l): Priced => {
      const item = items.find((i) => i.name === l.name), price = l.price ?? Number(typed[l.id]);
      need(Number.isInteger(price) && price >= 0 && price <= MAX_PRICE && (l.price !== null || price > 0), `Add the agreed price of ${l.name}`);
      need(!regular || item?.rate !== undefined, `Set the GST rate of ${l.name} in your price list first`); need(!regular || item?.hsn, `Add the HSN or SAC code of ${l.name} in your price list first`);
      return { name: l.name ?? l.id, qty: l.qty, price, hsn: item?.hsn ?? '', rate: item?.rate ?? 0 };
    });
    const sums = addUp(lines, regular, s.tax.incl, inter); need(sums.total > 0 && sums.total <= MAX_TOTAL_PAISE, 'The total must be more than zero'); need(heldFor(s, c.id) <= sums.total, 'The advance is more than this bill. Give it back and take a smaller one', 409);
    const fy = yearOf(today), series = c.sample ? 'practice' : 'real', no = nextNo(s.invoices.filter((i) => i.fy === fy && i.series === series));
    const code = series === 'practice' ? `PRACTICE-${no}` : `${s.tax.prefix}/${fy}/${String(no).padStart(4, '0')}`;
    await once(store, org, label, 'bill.invoice', await onceId(org, 'invoice', series, fy, no), { record: { ...sums, kind: kindOf(s.tax.status, lines.map((l) => l.rate)), composition: s.tax.status === 'composition', no, code, fy, series, date: today, dueOn: addDays(today, s.tax.days), caseId: c.id, caseNo: c.no, inter, b2b: b.b2b === true }, summary: `Invoice ${code}` }); return;
  }
  if (b.action === 'paid') {
    const i = find(), rupees = Number(b.amount), amount = Math.round(rupees * 100); need(!i.credit, 'This invoice was cancelled', 409); need(owed(i) > 0, 'This invoice is already paid', 409);
    need(Number.isFinite(rupees) && amount > 0 && Math.abs(amount - rupees * 100) < 1e-6 * Math.max(1, amount), 'Add the amount you received'); need(amount <= owed(i), 'That is more than is still due');
    const method = METHODS.find((m) => m === b.method); need(method, 'Pick how it was paid');
    await once(store, org, label, 'bill.paid', await onceId(org, 'paid', i.id, i.payments.filter((p) => !p.advance).length), { id: i.id, amount, method, summary: `Payment noted on ${i.code}` }); return;
  }
  if (b.action === 'credit') {
    const i = find(); need(!i.credit, 'This invoice is already cancelled', 409); need(Object.prototype.hasOwnProperty.call(CREDIT_REASONS, String(b.reason)), 'Pick why');
    const fy = yearOf(today), no = Math.max(0, ...s.invoices.flatMap((x) => (x.credit && x.series === i.series && yearOf(x.credit.date) === fy ? [x.credit.no] : []))) + 1;
    const code = i.series === 'practice' ? `PRACTICE-CN-${no}` : `CN/${fy}/${String(no).padStart(4, '0')}`;
    await once(store, org, label, 'bill.credit', await onceId(org, 'credit', i.series, fy, no), { id: i.id, credit: { no, code, date: today, reason: b.reason }, summary: `Credit note ${code} for ${i.code}` }); return;
  }
  if (b.action === 'advance') {
    const c = cases.find((x) => x.id === b.id); need(c, 'That case was not found', 404); need(quoted(c), 'Agree the quote first', 409); need(!invoiceFor(s, c.id), 'This case has an invoice. Note the payment there', 409);
    const rupees = Number(b.amount), amount = rupees * 100, regular = s.tax.status === 'regular', inter = b.inter === true, method = METHODS.find((m) => m === b.method); need(Number.isInteger(rupees) && rupees > 0 && rupees <= MAX_PRICE, 'Add the advance in whole rupees'); need(method, 'Pick how it was paid');
    need(!(inter && s.tax.status === 'composition'), 'A composition business cannot sell to another state');
    const rates = c.lines.map((l) => items.find((i) => i.name === l.name)?.rate); need(!regular || rates.every((r) => r !== undefined), 'Set the GST rate of each item in your price list first');
    if (c.lines.length && c.lines.every((l) => l.price !== null)) need(heldFor(s, c.id) + amount <= addUp(c.lines.map((l, n) => ({ name: '', qty: l.qty, price: l.price!, hsn: '', rate: rates[n] ?? 0 })), regular, s.tax.incl, inter).total, 'That is more than the whole bill');
    const rate = regular ? Math.max(...(rates as number[])) : 0, t = addUp([{ name: '', qty: 1, price: rupees, hsn: '', rate }], regular, true, inter), fy = yearOf(today), series = c.sample ? 'practice' : 'real', no = nextNo(s.advances.filter((a) => a.fy === fy && a.series === series));
    const code = series === 'practice' ? `PRACTICE-RV-${no}` : `RV/${fy}/${String(no).padStart(4, '0')}`;
    await once(store, org, label, 'bill.advance', await onceId(org, 'advance', series, fy, no), { record: { no, code, fy, series, date: today, caseId: c.id, caseNo: c.no, amount, method, kind: regular ? 'tax' : 'plain', composition: s.tax.status === 'composition', rate, inter, taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst }, summary: `Advance ${code}` }); return;
  }
  if (b.action === 'refund') {
    const a = s.advances.find((x) => x.id === b.id); need(a, 'That advance was not found', 404); need(!a.refund, 'This advance was already given back', 409); need(!invoiceFor(s, a.caseId), 'This advance is on an invoice. Cancel the invoice first', 409);
    const fy = yearOf(today), no = nextNo(s.advances.flatMap((x) => (x.refund && x.series === a.series && yearOf(x.refund.date) === fy ? [x.refund] : []))), code = a.series === 'practice' ? `PRACTICE-RF-${no}` : `RF/${fy}/${String(no).padStart(4, '0')}`;
    await once(store, org, label, 'bill.refund', await onceId(org, 'refund', a.series, fy, no), { id: a.id, refund: { no, code, date: today }, summary: `Refund ${code} of ${a.code}` }); return;
  }
  throw new BillError('Unknown action');
}
export const BILL_ACTIONS: readonly string[] = ['tax', 'invoice', 'paid', 'credit', 'advance', 'refund'];

// ---------- what an owner sees ----------

/** The newest invoices, and every older one that still has money due. */
const SHOWN = 200;
export function viewBills(b: BillState, cases: BillCase[], today = indiaDay(Date.now())) {
  const real = b.invoices.filter((i) => i.series === 'real'), onlyPractice = !real.length && !b.advances.some((a) => a.series === 'real'), use = onlyPractice ? b.invoices : real, month = today.slice(0, 7), sum = (a: number[]) => a.reduce((n, x) => n + x, 0);
  return {
    tax: b.tax, waiting: cases.filter((c) => canInvoice(c, b)).map((c) => ({ id: c.id, no: c.no, sample: c.sample, lines: c.lines, held: heldFor(b, c.id) })),
    advances: b.advances.map((a) => ({ ...a, free: !a.refund && !invoiceFor(b, a.caseId) })).filter((a, n, all) => a.free || n >= all.length - SHOWN).reverse(),
    invoices: b.invoices.filter((i, n) => owed(i) > 0 || n >= b.invoices.length - SHOWN).map((i) => ({ ...i, owed: owed(i), overdue: owed(i) > 0 && i.dueOn < today })).reverse(), more: b.invoices.length > SHOWN,
    totals: { due: sum(use.map(owed)), overdue: sum(use.filter((i) => i.dueOn < today).map(owed)), received: sum([...use.flatMap((i) => i.payments.filter((p) => !p.advance && indiaDay(p.at).startsWith(month)).map((p) => p.amount)), ...b.advances.filter((a) => !a.refund && (a.series === 'real' || onlyPractice) && a.date.startsWith(month)).map((a) => a.amount)]), practice: onlyPractice },
  };
}
export type BillView = ReturnType<typeof viewBills>;
export async function overdueBills(store: Store, org: string, now = new Date()): Promise<string[]> {
  return (await loadBills(store, org)).invoices.filter((i) => i.series === 'real' && owed(i) > 0 && i.dueOn < indiaDay(now.getTime())).map((i) => `Overdue: ${i.code}, ₹${(owed(i) / 100).toLocaleString('en-IN')} since ${i.dueOn}`);
}

// ---------- checks the phone makes before printing ----------

/** Checks a GSTIN's shape and its last, check character. */
export function goodGstin(v: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v)) return false;
  const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', n = [...v.slice(0, 14)].reduce((s, ch, i) => { const x = A.indexOf(ch) * (i % 2 ? 2 : 1); return s + Math.floor(x / 36) + (x % 36); }, 0);
  return A[(36 - (n % 36)) % 36] === v[14];
}
export interface Party { name: string; address: string; gstin: string }
/** What is still missing before this invoice may be printed, as keys the page turns into words. */
export function missingForPrint(i: Pick<Invoice, 'kind' | 'b2b' | 'total'>, seller: Party, buyer: Party & { state: string }): string[] {
  const registered = i.kind !== 'bill', out: string[] = [];
  if (seller.name.trim().length < 2 || seller.address.trim().length < 8) out.push('seller');
  if (registered && !goodGstin(seller.gstin)) out.push('sellergstin');
  if ((i.b2b || (registered && i.total >= NAME_NEEDED_PAISE)) && (buyer.name.trim().length < 2 || buyer.address.trim().length < 8)) out.push('buyer');
  if (registered && i.b2b && !goodGstin(buyer.gstin)) out.push('buyergstin');
  if ((i.kind === 'tax' || i.kind === 'mixed') && buyer.state.trim().length < 3) out.push('state');
  return out;
}
/** Invoices for the accountant. A cell that starts like a formula is made plain text. */
export function billsCsv(rows: Invoice[], advances: Advance[] = []): string {
  const r = (p: number) => (p / 100).toFixed(2), cell = (v: string | number) => { const s = typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(2) : String(v), safe = /^[=+\-@\t\r]/.test(s) && typeof v === 'string' ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  const head = ['Document', 'Number', 'Date', 'Against invoice', 'Case', 'Buyer has GSTIN', 'Buyer GSTIN (add by hand)', 'Other state', 'Item', 'HSN/SAC', 'Quantity', 'GST rate %', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Bill total', 'Paid', 'Still due'];
  const NAME = { tax: 'Tax invoice', mixed: 'Invoice-cum-bill of supply', supply: 'Bill of supply', bill: 'Bill' };
  const list = rows.filter((i) => i.series === 'real').flatMap((i) => [
    ...i.lines.map((l, n) => [NAME[i.kind], i.code, i.date, '', `#${i.caseNo}`, i.b2b ? 'Yes' : 'No', '', i.inter ? 'Yes' : 'No', l.name, l.hsn, l.qty, l.rate, r(l.taxable), r(l.cgst), r(l.sgst), r(l.igst), n ? '' : r(i.total), n ? '' : r(paidOn(i)), n ? '' : r(owed(i))]),
    ...(i.credit ? i.lines.map((l, n) => ['Credit note', i.credit!.code, i.credit!.date, i.code, `#${i.caseNo}`, i.b2b ? 'Yes' : 'No', '', i.inter ? 'Yes' : 'No', l.name, l.hsn, l.qty, l.rate, ...[l.taxable, l.cgst, l.sgst, l.igst].map((x) => 0 - x / 100), n ? '' : 0 - i.total / 100, '', '']) : []),
  ]);
  /** The invoice carries the whole value and tax, so an advance set against it is taken out again. The columns then add up. */
  const usedOn = (a: Advance) => rows.find((i) => !i.credit && i.payments.some((p) => p.advance === a.code));
  const taken = advances.filter((a) => a.series === 'real').flatMap((a) => [
    ['Receipt voucher (advance)', a.code, a.date, '', `#${a.caseNo}`, '', '', a.inter ? 'Yes' : 'No', 'Advance', '', '', a.rate, r(a.taxable), r(a.cgst), r(a.sgst), r(a.igst), r(a.amount), r(a.amount), ''],
    ...(a.refund ? [['Refund voucher', a.refund.code, a.refund.date, a.code, `#${a.caseNo}`, '', '', a.inter ? 'Yes' : 'No', 'Advance returned', '', '', a.rate, ...[a.taxable, a.cgst, a.sgst, a.igst, a.amount, a.amount].map((x) => 0 - x / 100), '']] : []),
    ...[usedOn(a)].flatMap((i) => (i ? [['Advance set against invoice', a.code, i.date, i.code, `#${a.caseNo}`, '', '', a.inter ? 'Yes' : 'No', 'Advance adjusted', '', '', a.rate, ...[a.taxable, a.cgst, a.sgst, a.igst, a.amount, a.amount].map((x) => 0 - x / 100), '']] : [])),
  ]);
  return '\ufeff' + [head, ...list, ...taken].map((a) => a.map(cell).join(',')).join('\r\n') + '\r\n';
}
