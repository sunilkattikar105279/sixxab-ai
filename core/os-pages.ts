// One-click presence: simple, fast website pages the website-builder agent (or the owner) writes, published at
// sixxab.ai/w/<slug>. A page is a list of sections rendered to plain HTML with no scripts, so it passes the site's
// strict Content Security Policy and loads instantly on a phone. Publishing is a person's action in the app and is
// audited. An address belongs to the first business to publish at it: the claim is an audit event whose id is derived
// from the address, so it can be saved only once and no agent or other business can write or take it over.
import { OsError, stableId } from './os-errors.js';
import { newId, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import type { Review } from './os-reviews.js';
import { SOURCE_NAME } from './os-reviews.js';

export const PAGE_EVENTS = ['os.page', 'os.page.status'];
export const CLAIM_EVENT = 'os.page.claim';
/** Addresses one business may hold beyond its page allowance (renames), so free accounts can't hoard addresses. */
export const EXTRA_CLAIMS = 3;
export const SECTION_KINDS = ['hero', 'services', 'about', 'reviews', 'faq', 'cta'] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];
export interface SectionItem { title: string; text: string }
export interface Section { kind: SectionKind; heading: string; body: string; items: SectionItem[] }
export interface PageContent { title: string; description: string; sections: Section[] }
/** The draft being edited; `live` is what the public sees, fixed when the owner last pressed Publish. */
export interface Page extends PageContent { id: string; slug: string; status: 'draft' | 'published'; updatedAt: string; publishedAt: string | null; live: PageContent | null; changed: boolean }

export const PAGE_LIMITS = { sections: 12, items: 12, heading: 120, body: 1_200, itemTitle: 80, itemText: 400, title: 80, description: 160 };
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED = new Set(['app', 'api', 'admin', 'login', 'audit', 'pricing', 'sixxab', 'support', 'help', 'www', 'static', 'assets']);
const claimId = (slug: string) => stableId(`os.page.claim:${slug}`);

/** Which business holds a page address, if any. */
async function claimOwner(store: Store, slug: string): Promise<string | null> {
  if (!store.auditById) throw new Error('This store cannot look up page addresses');
  const e = await store.auditById(await claimId(slug));
  return e && e.action === CLAIM_EVENT ? e.orgId : null;
}

const t = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');
}

export function cleanPage(input: Record<string, unknown>, prev?: Page): Page {
  const slug = t(input.slug ?? prev?.slug, 40).toLowerCase();
  if (!SLUG_RE.test(slug) || RESERVED.has(slug)) throw new OsError('The page address needs 3 to 40 letters, numbers or dashes');
  const title = t(input.title ?? prev?.title, PAGE_LIMITS.title);
  if (!title) throw new OsError('Give the page a title');
  const raw = Array.isArray(input.sections) ? input.sections : prev?.sections ?? [];
  const sections: Section[] = raw.slice(0, PAGE_LIMITS.sections).map((s: Record<string, unknown>) => ({
    kind: (SECTION_KINDS as readonly string[]).includes(String(s.kind)) ? (s.kind as SectionKind) : 'about',
    heading: t(s.heading, PAGE_LIMITS.heading), body: t(s.body, PAGE_LIMITS.body),
    items: (Array.isArray(s.items) ? s.items : []).slice(0, PAGE_LIMITS.items).map((i: Record<string, unknown>) => ({ title: t(i.title, PAGE_LIMITS.itemTitle), text: t(i.text, PAGE_LIMITS.itemText) })).filter((i) => i.title || i.text),
  }));
  return { id: prev?.id ?? newId(), slug, title, description: t(input.description ?? prev?.description, PAGE_LIMITS.description), sections, status: prev?.status ?? 'draft', updatedAt: new Date().toISOString(), publishedAt: prev?.publishedAt ?? null, live: prev?.live ?? null, changed: false };
}

const content = (p: PageContent): PageContent => ({ title: p.title, description: p.description, sections: p.sections });
const same = (a: PageContent | null, b: PageContent) => Boolean(a) && JSON.stringify(a) === JSON.stringify(content(b));

export function computePages(events: Pick<AuditEvent, 'action' | 'at' | 'detail'>[]): Page[] {
  const pages = new Map<string, Page>();
  for (const e of events) {
    if (e.action === 'os.page') {
      const p = e.detail.page as Page;
      const old = pages.get(p.id);
      pages.set(p.id, { ...p, status: old?.status ?? 'draft', publishedAt: old?.publishedAt ?? null, live: old?.live ?? null, updatedAt: e.at, changed: false });
    } else if (e.action === 'os.page.status') {
      const p = pages.get(String(e.detail.id));
      if (!p) continue;
      const on = e.detail.status === 'published';
      pages.set(p.id, { ...p, status: on ? 'published' : 'draft', publishedAt: on ? e.at : p.publishedAt, live: on ? (e.detail.live as PageContent) ?? content(p) : p.live });
    }
  }
  return [...pages.values()].map((p) => ({ ...p, changed: p.status === 'published' && !same(p.live, p) })).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export const loadPages = async (store: Store, orgId: string): Promise<Page[]> => computePages(await store.listAuditByActions(orgId, PAGE_EVENTS));

const ev = (orgId: string, by: string, action: string, detail: Record<string, unknown>): AuditEvent => ({ id: newId(), orgId, at: new Date().toISOString(), actor: by, action, taskId: null, detail });

/** Saves a page draft. maxPages: the plan's page allowance. */
export async function savePage(store: Store, orgId: string, input: Record<string, unknown>, by: string, maxPages: number): Promise<Page> {
  const pages = await loadPages(store, orgId);
  const prev = input.id ? pages.find((p) => p.id === input.id) : undefined;
  if (input.id && !prev) throw new OsError('Page not found');
  if (!prev && pages.length >= maxPages) throw new OsError(`Your plan includes ${maxPages} page${maxPages === 1 ? '' : 's'}. Upgrade for more.`);
  const page = cleanPage(input, prev);
  if (pages.some((p) => p.slug === page.slug && p.id !== page.id)) throw new OsError('You already have a page at that address');
  if (prev?.status === 'published' && prev.slug !== page.slug) throw new OsError('Take the page down before changing its address');
  const owner = await claimOwner(store, page.slug);
  if (owner && owner !== orgId) throw new OsError('That page address is taken. Please pick another.');
  await store.audit(ev(orgId, by, 'os.page', { page, summary: `Page "${page.title}" saved` }));
  return (await loadPages(store, orgId)).find((p) => p.id === page.id)!;
}

/** A person publishes or unpublishes a page. Publishing claims its address for this business. */
export async function setPageStatus(store: Store, orgId: string, id: string, publish: boolean, by: string, maxPages = 1): Promise<Page> {
  const page = (await loadPages(store, orgId)).find((p) => p.id === id);
  if (!page) throw new OsError('Page not found');
  if (publish) {
    if (!page.sections.length) throw new OsError('Add at least one section before publishing');
    const owner = await claimOwner(store, page.slug);
    if (owner && owner !== orgId) throw new OsError('That page address is taken. Please pick another.');
    if (!owner) {
      const held = (await store.listAuditByActions(orgId, [CLAIM_EVENT])).length;
      if (held >= maxPages + EXTRA_CLAIMS) throw new OsError('You have used all your page addresses. Publish at an address you already have.');
      const claimed = await store.auditOnce({ id: await claimId(page.slug), orgId, at: new Date().toISOString(), actor: by, action: CLAIM_EVENT, taskId: null, detail: { slug: page.slug, summary: `Page address /w/${page.slug} claimed` } });
      if (!claimed && (await claimOwner(store, page.slug)) !== orgId) throw new OsError('That page address is taken. Please pick another.');
    }
  }
  await store.audit(ev(orgId, by, 'os.page.status', { id, status: publish ? 'published' : 'draft', ...(publish ? { live: content(page) } : {}), summary: `Page "${page.title}" ${publish ? 'published' : 'taken down'}` }));
  return (await loadPages(store, orgId)).find((p) => p.id === id)!;
}

/** The published page at a public address, with the business that owns it. */
export async function findPublished(store: Store, slug: string): Promise<{ orgId: string; page: Page } | null> {
  if (!SLUG_RE.test(slug)) return null;
  const orgId = await claimOwner(store, slug);
  if (!orgId) return null;
  const page = (await loadPages(store, orgId)).find((p) => p.slug === slug && p.status === 'published');
  // The public sees the version that was published, never a draft saved since.
  return page ? { orgId, page: { ...page, ...(page.live ?? {}) } } : null;
}

// ---------- Rendering ----------

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const para = (s: string) => s.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const safeHref = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : ''; } catch { return u.startsWith('/') && !u.startsWith('//') ? u : ''; } };

const STYLE = `*{box-sizing:border-box}body{margin:0;font:17px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f1f33;background:#fff}
main{max-width:60rem;margin:0 auto;padding:0 1.25rem}section{padding:3rem 0;border-top:1px solid #e6ece9}section:first-child{border:0}
.hero{padding:4rem 0 3rem}.hero h1{font-size:clamp(2rem,6vw,3.2rem);line-height:1.1;margin:0 0 1rem;font-weight:650}.hero p{font-size:1.2rem;color:#38475a;max-width:40rem}
h2{font-size:1.6rem;margin:0 0 1rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));gap:1rem}.card{border:1px solid #e0e7e4;border-radius:14px;padding:1.1rem}
.card h3{margin:0 0 .4rem;font-size:1.05rem}.card p{margin:0;color:#38475a}.btns{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.25rem}
.btn{display:inline-flex;align-items:center;min-height:48px;padding:.7rem 1.3rem;border-radius:999px;background:#0f766e;color:#fff;text-decoration:none;font-weight:650}
.btn.alt{background:#fff;color:#0f766e;border:1.5px solid #0f766e}.stars{color:#b7791f;letter-spacing:2px}.src{color:#5c6b7a;font-size:.85rem}
details{border-bottom:1px solid #e6ece9;padding:.8rem 0}summary{font-weight:600;cursor:pointer}footer{padding:2rem 0 3rem;color:#5c6b7a;font-size:.85rem}
@media (prefers-color-scheme:dark){body{background:#0e1512;color:#e8efec}.hero p,.card p{color:#b5c2bd}.card,section,details{border-color:#24302b}.btn.alt{background:transparent}}`;

export interface RenderContext { business: string; phone?: string; bookingUrl?: string; leadFormUrl?: string; reviews?: Review[]; poweredBy?: boolean; indexable?: boolean; reportTo?: string; builtWith?: { name: string; url: string } }

function actions(ctx: RenderContext): string {
  const b: string[] = [];
  const book = ctx.bookingUrl ? safeHref(ctx.bookingUrl) : '';
  const form = ctx.leadFormUrl ? safeHref(ctx.leadFormUrl) : '';
  const phone = (ctx.phone ?? '').replace(/[^\d+]/g, '');
  if (book) b.push(`<a class="btn" href="${esc(book)}">Book a time</a>`);
  if (phone.length >= 7) b.push(`<a class="btn${book ? ' alt' : ''}" href="tel:${esc(phone)}">Call ${esc(ctx.phone ?? '')}</a>`);
  if (form) b.push(`<a class="btn alt" href="${esc(form)}">Send a message</a>`);
  return b.length ? `<div class="btns">${b.join('')}</div>` : '';
}

function section(s: Section, ctx: RenderContext, first: boolean): string {
  const h = s.heading ? (first && s.kind === 'hero' ? `<h1>${esc(s.heading)}</h1>` : `<h2>${esc(s.heading)}</h2>`) : '';
  const items = s.items.length ? `<div class="grid">${s.items.map((i) => `<div class="card">${i.title ? `<h3>${esc(i.title)}</h3>` : ''}${i.text ? `<p>${esc(i.text)}</p>` : ''}</div>`).join('')}</div>` : '';
  switch (s.kind) {
    case 'hero': return `<section class="hero">${h}${para(s.body)}${actions(ctx)}</section>`;
    case 'faq': return `<section>${h}${para(s.body)}${s.items.map((i) => `<details><summary>${esc(i.title)}</summary>${para(i.text)}</details>`).join('')}</section>`;
    case 'cta': return `<section>${h}${para(s.body)}${actions(ctx)}</section>`;
    case 'reviews': {
      const rs = (ctx.reviews ?? []).slice(0, 9);
      if (!rs.length) return '';
      return `<section>${h || '<h2>What customers say</h2>'}${para(s.body)}<div class="grid">${rs.map((r) => `<div class="card"><div class="stars" aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div><p>${esc(r.text)}</p><p class="src">${esc(r.author)} · ${esc(SOURCE_NAME[r.source])}${r.url && safeHref(r.url) ? ` · <a href="${esc(safeHref(r.url))}" rel="nofollow noopener">see it</a>` : ''}</p></div>`).join('')}</div></section>`;
    }
    default: return `<section>${h}${para(s.body)}${items}</section>`;
  }
}

export function renderPage(page: Page, ctx: RenderContext, canonical: string): string {
  const body = page.sections.map((s, i) => section(s, ctx, i === 0)).join('');
  const faq = page.sections.filter((s) => s.kind === 'faq').flatMap((s) => s.items);
  const ld = [{ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: ctx.business, url: canonical, ...(ctx.phone ? { telephone: ctx.phone } : {}) },
    ...(faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((i) => ({ '@type': 'Question', name: i.title, acceptedAnswer: { '@type': 'Answer', text: i.text } })) }] : [])];
  const ldJson = JSON.stringify(ld).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(page.title)}</title>${ctx.indexable === false ? '<meta name="robots" content="noindex">' : ''}${page.description ? `<meta name="description" content="${esc(page.description)}">` : ''}<link rel="canonical" href="${esc(canonical)}"><meta property="og:title" content="${esc(page.title)}"><script type="application/ld+json">${ldJson}</script><style>${STYLE}</style></head><body><main>${body}<footer>© ${esc(ctx.business)}${ctx.poweredBy === false ? '' : ctx.builtWith ? ` · Built with ${ctx.builtWith.url && safeHref(ctx.builtWith.url) ? `<a href="${esc(safeHref(ctx.builtWith.url))}">${esc(ctx.builtWith.name)}</a>` : esc(ctx.builtWith.name)}` : ' · Built with <a href="https://sixxab.ai">SIXXAB AI</a>'}${ctx.reportTo ? ` · <a href="mailto:${esc(ctx.reportTo)}?subject=${encodeURIComponent(`Report page ${canonical}`)}">Report this page</a>` : ''}</footer></main></body></html>`;
}
