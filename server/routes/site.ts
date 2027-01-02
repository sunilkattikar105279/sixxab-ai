// Public business pages made in the Business OS: sixxab.ai/w/<slug> (vercel.json rewrites to ?route=site&slug=<slug>).
// Plain HTML with no scripts that run, so it passes the site's strict CSP and opens fast on any phone.
// Only published pages show; the page's buttons use the business's booking link, phone and lead form.
import { findPublished, renderPage, esc } from '../../core/os-pages.js';
import { loadReviews } from '../../core/os-reviews.js';
import { isHealthcare, loadBusinessProfile } from '../../core/profile.js';
import { loadLeads, formUrl } from '../../core/leads.js';
import { loadAccess } from '../../core/os-plans.js';
import { bookingLink } from '../../core/os-links.js';
import { partnerOf } from '../../core/os-partner.js';
import type { Store } from '../../core/store.js';
import { handle, store } from '../context.js';

const html = (body: string, status = 200, cache = 'public, max-age=60, s-maxage=300') =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache } });

const notFound = () => html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found</title></head><body style="font:17px system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1>Page not found</h1><p>This page may have moved. ${esc('Try the business\'s main website.')}</p></body></html>`, 404, 'no-store');

export async function showSite(request: Request, s: Store): Promise<Response> {
  const url = new URL(request.url);
  const slug = (url.searchParams.get('slug') ?? url.pathname.split('/').pop() ?? '').toLowerCase();
  const found = await findPublished(s, slug);
  if (!found) return notFound();
  const [profile, booking, leads, access, partner] = await Promise.all([loadBusinessProfile(s, found.orgId), bookingLink(s, found.orgId), loadLeads(s, found.orgId), loadAccess(s, found.orgId), partnerOf(s, found.orgId)]);
  const reviews = await loadReviews(s, found.orgId, isHealthcare(profile));
  const canonical = `${url.origin.replace(/^http:\/\/(?!localhost)/, 'https://')}/w/${found.page.slug}`;
  // Free pages stay out of search until the business is on a trial or a paid plan; every page can be reported.
  const indexable = access.status === 'trial' || access.status === 'active';
  return html(renderPage(found.page, {
    business: profile?.name?.trim() || found.page.title, bookingUrl: booking?.url,
    leadFormUrl: leads.form?.on ? formUrl(leads.form) : undefined, reviews: reviews.shown, indexable, builtWith: partner?.profile ? { name: partner.profile.brand, url: partner.profile.website } : undefined, reportTo: process.env.CONTACT_EMAIL?.trim() || 'support@sunilkattikar.com',
  }, canonical));
}

export const GET = handle((request) => showSite(request, store()));
