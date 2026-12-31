// POST /api/modernize: SIXXAB Modernize Rewrite Studio (no sign-in, nothing stored).
//   { action: 'rewrite', name, purpose, from, target: 'ts'|'py'|'net'|'saas', source } → 200 { draft }
//   { action: 'cases', functions: string[] }                                          → 200 { tests }
//   400 on a bad request or a paste that looks like it holds a password or key; 429 past the caps;
//   503 when ANTHROPIC_API_KEY is not set or the model fails (the page then keeps working without drafts).
// The Modernization Scan, Test Lab and Project Desk run in the browser and never call this route.
import { AnthropicClient, modelsFromEnv } from '../../core/model.js';
import { GuestLimiter } from '../../core/brandchat.js';
import { checkCases, checkRewrite, draftCasesAi, draftRewrite } from '../../core/modernize-ai.js';
import { handle, HttpError, json, readJson } from '../context.js';

const rewriteLimiter = new GuestLimiter(4, 120);
const casesLimiter = new GuestLimiter(8, 240);
const OFF = 'The Rewrite Studio is not switched on yet. The scan, Test Lab and Project Desk still work.';

export const POST = handle(async (request) => {
  const b = await readJson<Record<string, unknown>>(request, 20_000);
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (b.action === 'cases') {
    const c = checkCases(b);
    if (!c.ok) throw new HttpError(c.status, c.error);
    if (!casesLimiter.allow(visitor)) throw new HttpError(429, 'That is a lot of drafts for one hour. Please try again later.');
    if (!key) throw new HttpError(503, OFF);
    try { return json({ tests: await draftCasesAi(new AnthropicClient({ apiKey: key, models: modelsFromEnv(process.env) }), c.functions) }); }
    catch (e) { console.error('modernize cases failed', e instanceof Error ? e.message : e); throw new HttpError(503, 'The draft did not come back. Please try again in a minute.'); }
  }
  if (b.action !== 'rewrite') throw new HttpError(400, 'Unknown action');
  const c = checkRewrite(b);
  if (!c.ok) throw new HttpError(c.status, c.error);
  if (!rewriteLimiter.allow(visitor)) throw new HttpError(429, 'You have drafted several rewrites this hour. Please try again later, or book a call and we will do it with you.');
  if (!key) throw new HttpError(503, OFF);
  try { return json({ draft: await draftRewrite(new AnthropicClient({ apiKey: key, models: modelsFromEnv(process.env) }), c.ask) }); }
  catch (e) { console.error('modernize rewrite failed', e instanceof Error ? e.message : e); throw new HttpError(503, 'The draft did not come back. Please try again in a minute.'); }
});
