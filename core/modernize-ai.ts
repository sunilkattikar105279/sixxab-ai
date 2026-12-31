// SIXXAB Modernize: Rewrite Studio and test-case drafting through Claude. It works only from what the visitor pastes
// (code, a database schema or a plain description). The answer is a draft for an engineer to review: the business
// functions it found, a target design, starter code, migration steps, test cases and what it could not see.
// Nothing is stored, sent or deployed from here.
import type { ModelClient, TextBlock } from './types.js';

export const TARGETS = {
  ts: 'TypeScript on Node.js with PostgreSQL',
  py: 'Python with FastAPI and PostgreSQL',
  net: 'C# on .NET 8 with SQL Server or PostgreSQL',
  saas: 'Replace with ready-made software (shortlist, data move and setup steps instead of code)',
} as const;
export type Target = keyof typeof TARGETS;

export type Checked<T> = ({ ok: true } & T) | { ok: false; status: number; error: string };

const SECRET = /(-----BEGIN [A-Z ]*PRIVATE KEY-----|\bpassword\s*[:=]\s*\S{4,}|\b(api[_-]?key|secret|token)\s*[:=]\s*['"]?[A-Za-z0-9_\-]{16,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,})/i;
const clean = (v: unknown, max: number): string => String(v ?? '').replace(/\u0000/g, '').slice(0, max);

export interface RewriteAsk { name: string; purpose: string; from: string; target: Target; source: string }

export function checkRewrite(b: Record<string, unknown>): Checked<{ ask: RewriteAsk }> {
  const source = clean(b.source, 14_000).trim();
  const name = clean(b.name, 80).trim() || 'The system';
  const target = (Object.keys(TARGETS) as Target[]).includes(b.target as Target) ? (b.target as Target) : 'ts';
  if (source.length < 40) return { ok: false, status: 400, error: 'Paste some code, a database schema or a description of what the system does (at least a few lines).' };
  if (SECRET.test(source)) return { ok: false, status: 400, error: 'This looks like it holds a password or key. Please remove passwords, keys and tokens, then try again.' };
  return { ok: true, ask: { name, purpose: clean(b.purpose, 300).trim(), from: clean(b.from, 120).trim(), target, source } };
}

export function checkCases(b: Record<string, unknown>): Checked<{ functions: string[] }> {
  const list = Array.isArray(b.functions) ? b.functions : String(b.functions ?? '').split('\n');
  const functions = list.map((f) => clean(f, 160).trim()).filter(Boolean).slice(0, 15);
  if (!functions.length) return { ok: false, status: 400, error: 'List at least one business function, one per line.' };
  return { ok: true, functions };
}

const RULES = `You are the Rewrite Studio of SIXXAB Modernize, helping engineers modernize a small or mid-size business's old system.
You see only what was pasted. Never claim to have seen, run or tested anything else. Mark anything you guess as a guess.
Keep the same business functions and rules; do not add features. Prefer simple, well-known libraries. Never include real credentials.
Answer with ONE JSON object and nothing else, in this shape:
{"functions":[{"name":"","rule":""}],"design":"","files":[{"path":"","language":"","code":""}],"migration":[""],"tests":[{"id":"T1","fn":"","given":"","when":"","then":""}],"unknowns":[""]}
- functions: every business function and rule you can find in the paste, in plain words.
- design: the target design in under 120 words.
- files: at most 4 short starter files that show the core of the rewrite (models, one service, one endpoint, one migration). Keep each under 80 lines.
- migration: ordered steps to move data and switch over safely, with a rollback step.
- tests: 6 to 12 side-by-side cases that prove the new system does what the old one did.
- unknowns: what you could not see and an engineer must check.`;

export interface RewriteDraft {
  functions: { name: string; rule: string }[];
  design: string;
  files: { path: string; language: string; code: string }[];
  migration: string[];
  tests: { id: string; fn: string; given: string; when: string; then: string }[];
  unknowns: string[];
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Pulls the JSON object out of the model's answer and keeps only the expected fields, cut to size. */
export function parseDraft(raw: string): RewriteDraft {
  const start = raw.indexOf('{'); const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON in answer');
  const o = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  const rec = (x: unknown) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {});
  return {
    functions: arr(o.functions).slice(0, 30).map((f) => ({ name: str(rec(f).name, 120), rule: str(rec(f).rule, 400) })).filter((f) => f.name),
    design: str(o.design, 1500),
    files: arr(o.files).slice(0, 4).map((f) => ({ path: str(rec(f).path, 120), language: str(rec(f).language, 30), code: str(rec(f).code, 6000) })).filter((f) => f.code),
    migration: arr(o.migration).slice(0, 15).map((s) => str(s, 300)).filter(Boolean),
    tests: arr(o.tests).slice(0, 20).map((t, i) => ({ id: str(rec(t).id, 12) || `T${i + 1}`, fn: str(rec(t).fn, 120), given: str(rec(t).given, 300), when: str(rec(t).when, 300), then: str(rec(t).then, 300) })),
    unknowns: arr(o.unknowns).slice(0, 15).map((s) => str(s, 300)).filter(Boolean),
  };
}

const textOf = (content: { type: string }[]) => content.filter((b): b is TextBlock => b.type === 'text').map((b) => b.text).join('\n');

export async function draftRewrite(model: ModelClient, ask: RewriteAsk): Promise<RewriteDraft> {
  const user = `System: ${ask.name}\nWhat it does for the business: ${ask.purpose || '(not given)'}\nRuns on today: ${ask.from || '(not given)'}\nTarget: ${TARGETS[ask.target]}\n\nPasted material (code, schema or description):\n<<<\n${ask.source}\n>>>`;
  const res = await model.complete({ tier: 'worker', system: RULES, messages: [{ role: 'user', content: user }], maxTokens: 6000 });
  return parseDraft(textOf(res.content));
}

export async function draftCasesAi(model: ModelClient, functions: string[]): Promise<RewriteDraft['tests']> {
  const system = 'You design side-by-side test cases that prove a rebuilt business system does what the old one did. Answer with ONE JSON object {"tests":[{"id":"","fn":"","given":"","when":"","then":""}]} and nothing else. For each function give a normal case, an edge case and a refusal case. Use plain business language.';
  const res = await model.complete({ tier: 'worker', system, messages: [{ role: 'user', content: `Business functions:\n${functions.map((f) => `- ${f}`).join('\n')}` }], maxTokens: 3000 });
  return parseDraft(textOf(res.content)).tests;
}
