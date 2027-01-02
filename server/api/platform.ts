// One function for the account and admin endpoints, to stay within Vercel Hobby's 12-function limit.
// vercel.json rewrites /api/me, /api/admin, /api/governance, /api/billing, /api/raise, /api/crm, /api/support, /api/accounts,
// /api/marketing, /api/payments (provider webhooks), /api/inbound (calls, WhatsApp and email from the attendant) and /api/network
// (the CxO Network), /api/appointments (qualified appointments) and /api/calls (calling: consent, do not call, AI call-backs,
// JustCall), /api/pulse (the admins' live dashboard), /api/school (SIXXAB School cohorts), /api/estates (SIXXAB Estates), /api/agri (SIXXAB Agri price desk), /api/care (SIXXAB Health desks), /api/finserv (SIXXAB Finserv adviser desk), /api/tech (SIXXAB Tech), /api/campus (SIXXAB Campus desk), /api/sector (the shared sector back end), /api/bazaar (SIXXAB Bazaar desks), /api/local (SIXXAB Local jobs and partners), /api/flow (the workflow for every business pack), /api/helpdesk (Zabby, the support chat on every portal), /api/modernize (SIXXAB Modernize Rewrite Studio drafts), /api/os (the Business OS: plans and the 14-day trial, inbox, reviews, pages, editions) here with
// ?route=<name>, the public lead forms /l/<id> with ?route=leads, and the qualification funnels /q/<id> and
// /appointments/book (sixxab.ai's own Book a call) with ?route=funnel, the Free AI Business Audit /audit with ?route=audit and
// the Business OS pages /w/<slug> with ?route=site customer quotes /quote/<token> with ?route=quote, and the partner program /partners and
// partner invitations /join/<code> with ?route=partners.
// Each route module keeps its own auth checks (requireUser / requireAdmin).
import * as admin from '../routes/admin.js';
import * as billing from '../routes/billing.js';
import * as governance from '../routes/governance.js';
import * as me from '../routes/me.js';
import * as raise from '../routes/raise.js';
import * as crm from '../routes/crm.js';
import * as support from '../routes/support.js';
import * as accounts from '../routes/accounts.js';
import * as marketing from '../routes/marketing.js';
import * as payments from '../routes/payments.js';
import * as leads from '../routes/leads.js';
import * as inbound from '../routes/inbound.js';
import * as network from '../routes/network.js';
import * as appointments from '../routes/appointments.js';
import * as funnel from '../routes/funnel.js';
import * as calls from '../routes/calls.js';
import * as brandchat from '../routes/brandchat.js';
import * as practice from '../routes/practice.js';
import * as brandplans from '../routes/brandplans.js';
import * as brandhub from '../routes/brandhub.js';
import * as brandstore from '../routes/brandstore.js';
import * as brandhouse from '../routes/brandhouse.js';
import * as signals from '../routes/signals.js';
import * as pulse from '../routes/pulse.js';
import * as school from '../routes/school.js';
import * as estates from '../routes/estates.js';
import * as tech from '../routes/tech.js';
import * as campus from '../routes/campus.js';
import * as care from '../routes/care.js';
import * as agri from '../routes/agri.js';
import * as sector from '../routes/sector.js';
import * as bazaar from '../routes/bazaar.js';
import * as shop from '../routes/shop.js';
import * as local from '../routes/local.js';
import * as flow from '../routes/flow.js';
import * as helpdesk from '../routes/helpdesk.js';
import * as finserv from '../routes/finserv.js';
import * as modernize from '../routes/modernize.js';
import * as os from '../routes/os.js';
import * as audit from '../routes/audit.js';
import * as site from '../routes/site.js';
import * as quote from '../routes/quote.js';
import * as partners from '../routes/partners.js';
import { json } from '../context.js';

type Handler = (request: Request) => Promise<Response>;
const ROUTES: Record<string, { GET?: Handler; POST?: Handler; OPTIONS?: Handler }> = { admin, billing, governance, me, raise, crm, support, accounts, marketing, payments, leads, inbound, network, appointments, funnel, calls, brandchat, brandplans, brandhub, brandstore, brandhouse, practice, signals, pulse, school, estates, agri, tech, campus, care, sector, shop, bazaar, helpdesk, finserv, modernize, local, flow, os, audit, site, quote, partners };

function dispatch(method: 'GET' | 'POST' | 'OPTIONS'): Handler {
  return async (request) => {
    const url = new URL(request.url);
    // The rewrite adds ?route=; fall back to the path in case the original URL is passed through.
    const name = url.searchParams.get('route') ?? url.pathname.replace(/\/$/, '').split('/').pop() ?? '';
    const route = Object.prototype.hasOwnProperty.call(ROUTES, name) ? ROUTES[name] : undefined;
    if (!route) return json({ error: 'not found' }, 404);
    const handler = route[method];
    if (!handler) return json({ error: 'method not allowed' }, 405);
    return handler(request);
  };
}

export const GET = dispatch('GET');
export const POST = dispatch('POST');
export const OPTIONS = dispatch('OPTIONS');
