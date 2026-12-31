// Backed by SIXXAB (working name): a founder on SIXXAB Brands applies to be considered for an angel investment from
// SIXXAB's founder. The application is saved to the founder's own business, with a snapshot of the progress the
// founder has marked, and shown to admins. Applying promises nothing: there are no amounts or terms here, nobody is
// messaged, and nothing is published. The founder must agree that their dashboard data may be reviewed for it.
import { newId, nowIso, type Store } from './store.js';
import { brandMilestones, type BrandMilestone } from './brandstart.js';
import { BACKED_STAGES, type BackedApplication, type BackedRecord, type BackedStage } from './brandbacked-shared.js';
export { BACKED_STAGES, type BackedApplication, type BackedRecord, type BackedStage };

export const BACKED_ACTION = 'brands.backed.applied';


const TEXT: Record<Exclude<keyof BackedApplication, 'stage' | 'costPrice' | 'sellPrice'>, { max: number; label: string; required: boolean }> = {
  brandName: { max: 80, label: 'Brand name', required: true },
  founderName: { max: 80, label: 'Your name', required: true },
  city: { max: 80, label: 'City and state', required: false },
  category: { max: 80, label: 'Category', required: true },
  product: { max: 400, label: 'What you make', required: true },
  sales: { max: 400, label: 'Sales so far', required: false },
  useOfMoney: { max: 600, label: 'What the money is for', required: true },
  licences: { max: 300, label: 'Licences you hold', required: false },
  links: { max: 300, label: 'Links', required: false },
};

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');
function price(v: unknown, label: string): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,₹\s]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new Error(`${label} should be a number in rupees.`);
  return Math.round(n * 100) / 100;
}

/** Checks a submitted form. Throws a plain-words error the founder can act on. */
export function checkBackedApplication(raw: unknown): BackedApplication {
  if (!raw || typeof raw !== 'object') throw new Error('Fill in the application first.');
  const src = raw as Record<string, unknown>;
  if (src.consent !== true) throw new Error('Tick the box to let your dashboard data be reviewed for this application.');
  const out = {} as BackedApplication;
  for (const [k, rule] of Object.entries(TEXT) as [keyof typeof TEXT, (typeof TEXT)[keyof typeof TEXT]][]) {
    const v = clean(src[k], rule.max);
    if (rule.required && !v) throw new Error(`${rule.label} is needed.`);
    out[k] = v;
  }
  const stage = src.stage;
  if (!BACKED_STAGES.some((s) => s.id === stage)) throw new Error('Pick where your brand is today.');
  out.stage = stage as BackedStage;
  out.costPrice = price(src.costPrice, 'Cost per unit');
  out.sellPrice = price(src.sellPrice, 'Selling price');
  return out;
}

/** Saves (or updates) this business's application. The newest one counts. */
export async function saveBackedApplication(store: Store, orgId: string, raw: unknown, by: string): Promise<BackedRecord> {
  const app = checkBackedApplication(raw);
  const snapshot = { milestones: await brandMilestones(store, orgId) };
  const at = nowIso();
  await store.audit({ id: newId(), orgId, at, actor: by, action: BACKED_ACTION, taskId: null, detail: { ...app, snapshot, consent: true, summary: `Applied to Backed by SIXXAB as ${app.brandName}` } });
  return { ...app, at, by, snapshot };
}

function fromEvent(e: { at: string; actor: string; detail: Record<string, unknown> }): BackedRecord | null {
  const d = e.detail;
  if (typeof d.brandName !== 'string') return null;
  const snap = (d.snapshot && typeof d.snapshot === 'object' ? d.snapshot : {}) as { milestones?: unknown };
  return {
    brandName: d.brandName, founderName: String(d.founderName ?? ''), city: String(d.city ?? ''), category: String(d.category ?? ''),
    stage: (BACKED_STAGES.some((s) => s.id === d.stage) ? d.stage : 'product') as BackedStage, product: String(d.product ?? ''),
    costPrice: typeof d.costPrice === 'number' ? d.costPrice : null, sellPrice: typeof d.sellPrice === 'number' ? d.sellPrice : null,
    sales: String(d.sales ?? ''), useOfMoney: String(d.useOfMoney ?? ''), licences: String(d.licences ?? ''), links: String(d.links ?? ''),
    at: e.at, by: e.actor, snapshot: { milestones: Array.isArray(snap.milestones) ? snap.milestones as BrandMilestone[] : [] },
  };
}

/** This business's latest application, or null. */
export async function loadBackedApplication(store: Store, orgId: string): Promise<BackedRecord | null> {
  const events = await store.listAuditByActions(orgId, [BACKED_ACTION]);
  for (let i = events.length - 1; i >= 0; i--) { const r = fromEvent(events[i]); if (r) return r; }
  return null;
}

/** Across businesses, for the admin console: the latest application of each business, newest first. */
export async function backedApplications(store: Store, orgIds: string[]): Promise<(BackedRecord & { orgId: string })[]> {
  const all = await Promise.all(orgIds.map(async (orgId) => { const r = await loadBackedApplication(store, orgId); return r ? { ...r, orgId } : null; }));
  return all.filter((r): r is BackedRecord & { orgId: string } => r !== null).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
