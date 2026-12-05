// POST /api/brandchat { messages: [{ role: 'user'|'assistant', text }], profile?: { category, stage, budget, markets }, lang?: 'hi'|'mr' }
//   → 200 { answer }   one answer from the Brand Co-founder for a visitor on brands.sixxab.ai (no sign-in)
//   → 402 after the free questions (sign up to keep going), 429 past the caps, 503 when the model is not set up.
// Nothing is stored; the page falls back to its own short answers on any error.
import { AnthropicClient, modelsFromEnv } from '../../core/model.js';
import { checkGuestChat, guestAnswer, GuestLimiter } from '../../core/brandchat.js';
import { handle, HttpError, json, readJson } from '../context.js';

const limiter = new GuestLimiter();

export const POST = handle(async (request) => {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new HttpError(503, 'The co-founder chat is not set up yet');
  const checked = checkGuestChat(await readJson(request, 12_000));
  if (!checked.ok) throw new HttpError(checked.status, checked.error);
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (!limiter.allow(visitor)) throw new HttpError(429, 'Lots of questions just now. Please try again in a while.');
  const model = new AnthropicClient({ apiKey: key, models: modelsFromEnv(process.env) });
  return json({ answer: await guestAnswer(model, checked.messages, checked.profile, checked.lang) });
});
