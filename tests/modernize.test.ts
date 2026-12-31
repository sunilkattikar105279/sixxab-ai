// SIXXAB Modernize: the scan, the Test Lab, Project Desk, the Rewrite Studio checks and the CRM line.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { SAMPLE_CSV, agingTech, parseInventory, reportText, scanPortfolio, scoreAsset, toAsset } from '../core/modernize.js';
import { DEFAULT_EXPERIMENTS, SAMPLE_NEW, SAMPLE_OLD, diffPaths, draftCases, parseRuns, runLab } from '../core/modernize-lab.js';
import { GATES, canPass, health, newProject, passGate, weeklyStatus, type Project } from '../core/modernize-pm.js';
import { checkCases, checkRewrite, draftRewrite, parseDraft, readDraft } from '../core/modernize-ai.js';
import { BUSINESS_LINES, businessLineOf } from '../core/business-line.js';

test('the sample inventory parses and scores every row', () => {
  const { assets, problems } = parseInventory(SAMPLE_CSV);
  assert.equal(assets.length, 8);
  assert.deepEqual(problems, []);
  const p = scanPortfolio(assets);
  assert.equal(p.scored.length, 8);
  assert.ok(p.monthlyCostNow > p.monthlyCostAfter, 'the moves save money');
  assert.ok(p.paybackMonths !== null && p.paybackMonths > 0);
  assert.ok(p.waves.length >= 2);
  assert.ok(p.flags.some((f) => f.includes('Sensitive data on aging technology')));
});

test('moves follow the rules a reviewer expects', () => {
  const s = (row: Record<string, unknown>) => scoreAsset(toAsset(row)).move;
  assert.equal(s({ name: 'Intranet', kind: 'app', low_use: 'yes', criticality: 1 }), 'retire');
  assert.equal(s({ name: 'Scheduler', kind: 'app', tech: 'Classic ASP', custom_code: 'yes', age_years: 14, incidents: 3 }), 'rebuild');
  assert.equal(s({ name: 'Quotes', kind: 'process', tech: 'Excel' }), 'rebuild');
  assert.equal(s({ name: 'CRM', kind: 'app', tech: 'Old desktop CRM', age_years: 12, incidents: 2, custom_code: 'no' }), 'replace');
  assert.equal(s({ name: 'Files', kind: 'server', tech: 'Windows Server 2012', age_years: 11 }), 'replatform');
  assert.equal(s({ name: 'Email', kind: 'app', tech: 'Microsoft 365', age_years: 2 }), 'retain');
});

test('aging technology is spotted but never certain', () => {
  assert.equal(agingTech('SQL Server 2012 Standard'), 'SQL Server 2016 or older');
  assert.equal(agingTech('PostgreSQL 16'), null);
  const a = scoreAsset(toAsset({ name: 'X', tech: 'VB6', kind: 'app' }));
  assert.match(a.reasons[0], /check the exact version/);
});

test('inventory input is cleaned and bounded', () => {
  const a = toAsset({ name: '<script>x</script>', monthly_cost: '$1,200', criticality: 9, users: -4 });
  assert.ok(!a.name.includes('<'));
  assert.equal(a.monthlyCost, 1200);
  assert.equal(a.criticality, 5);
  assert.equal(a.users, 0);
  assert.equal(parseInventory('foo,bar\n1,2').assets.length, 0);
  const quoted = parseInventory('name,tech\n"Billing, old","PHP 5.6"');
  assert.equal(quoted.assets[0].name, 'Billing, old');
});

test('the report says it is an estimate and that nothing was read from systems', () => {
  const r = reportText(scanPortfolio(parseInventory(SAMPLE_CSV).assets), 'Acme');
  assert.match(r, /estimate/);
  assert.match(r, /Nothing was read from your systems/);
});

test('Test Lab: the sample runs fail parity on a one-cent tax difference', () => {
  const r = runLab(parseRuns(SAMPLE_OLD).runs, parseRuns(SAMPLE_NEW).runs, DEFAULT_EXPERIMENTS);
  assert.equal(r.compared, 4);
  assert.equal(r.matched, 3);
  assert.equal(r.decision, 'no-go');
  assert.ok(r.cases.find((c) => c.id === 'F1-3')?.diffs.includes('tax'));
  assert.equal(r.experiments.find((e) => e.id === 'E2')?.pass, true, 'the new system is faster');
  assert.equal(r.experiments.find((e) => e.id === 'E4')?.pass, true, 'and cheaper');
});

test('Test Lab: identical runs pass, guardrails block, missing data is not a go', () => {
  const old = parseRuns(SAMPLE_OLD).runs;
  const same = old.map((r) => ({ ...r, ms: (r.ms ?? 0) / 2, cost: (r.cost ?? 0) / 2 }));
  assert.equal(runLab(old, same, DEFAULT_EXPERIMENTS).decision, 'go');
  const guarded = [{ ...DEFAULT_EXPERIMENTS[0], threshold: 0.5, guardrails: ['F1-3'] }];
  const r = runLab(old, parseRuns(SAMPLE_NEW).runs, guarded);
  assert.equal(r.decision, 'no-go');
  assert.match(r.experiments[0].reason, /Guardrail broken: F1-3/);
  assert.equal(runLab([], [], DEFAULT_EXPERIMENTS).decision, 'not enough data');
});

test('Test Lab: diffs respect ignored fields and tolerance; bad lines are reported', () => {
  assert.deepEqual(diffPaths({ a: 1.001, at: 'x' }, { a: 1.002, at: 'y' }, { ignore: ['at'], tolerance: 0.01 }), []);
  assert.deepEqual(diffPaths({ a: [1, 2] }, { a: [1, 3] }, { ignore: [], tolerance: 0 }), ['a.1']);
  const { runs, problems } = parseRuns('{"id":"A"}\nnot json\n{"x":1}');
  assert.equal(runs.length, 1);
  assert.equal(problems.length, 2);
  assert.equal(draftCases(['Send an invoice', '']).length, 5);
});

test('Project Desk: gates need ticks, owners and a go from the Test Lab', () => {
  let p: Project = newProject('Rebuild', 'Acme', '2027-01-04');
  assert.ok(canPass(p).length > 0);
  for (const n of GATES[0].needs) p.ticks[n] = true;
  p = passGate(p);
  assert.equal(p.gate, 'G0');
  p.raid.push({ type: 'risk', text: 'Data owner unknown', owner: '', severity: 'high', open: true });
  for (const n of GATES[1].needs) p.ticks[n] = true;
  assert.ok(canPass(p).some((b) => b.includes('no owner')));
  assert.throws(() => passGate(p));
  p = { ...p, gate: 'G4', ticks: Object.fromEntries(GATES[5].needs.map((n) => [n, true])), raid: [] };
  assert.ok(canPass(p).some((b) => b.includes('Test Lab')));
  p.lab = 'go';
  assert.deepEqual(canPass(p), []);
});

test('Project Desk: health turns red when late, over budget and risky', () => {
  const base = newProject('Move', 'Acme', '2027-01-01');
  const good: Project = { ...base, due: '2027-03-01', budget: 40000, spent: 10000, done: 30 };
  assert.equal(health(good, '2027-01-20').rag, 'green');
  const bad: Project = { ...good, done: 10, spent: 35000, raid: [1, 2, 3].map((i) => ({ type: 'issue' as const, text: `i${i}`, owner: 'Pod', severity: 'high' as const, open: true })), lab: 'no-go' };
  assert.equal(health(bad, '2027-03-10').rag, 'red');
  assert.match(weeklyStatus(bad, '2027-03-10'), /RED/);
});

test('Rewrite Studio: refuses short pastes and secrets, parses drafts safely', () => {
  assert.equal(checkRewrite({ source: 'too short' }).ok, false);
  const secret = checkRewrite({ source: 'const db = connect({ host: "x", password: "hunter2-very-secret" }); // and more lines here to pass length' });
  assert.equal(secret.ok, false);
  const ok = checkRewrite({ source: 'CREATE TABLE Jobs (JobId INT PRIMARY KEY, CustomerId INT, Status VARCHAR(12));', target: 'nope' });
  assert.ok(ok.ok && ok.ask.target === 'ts');
  assert.equal(checkCases({ functions: [] }).ok, false);
  const d = parseDraft('Here you go: {"functions":[{"name":"Assign crews","rule":"8 hours max"}],"design":"d","files":[{"path":"a.ts","language":"ts","code":"x"}],"migration":["m"],"tests":[{"fn":"f"}],"unknowns":["u"],"extra":1}');
  assert.equal(d.functions[0].name, 'Assign crews');
  assert.equal(d.tests[0].id, 'T1');
  assert.throws(() => parseDraft('no json'));
});

test('the CRM line and the page are wired in', () => {
  assert.ok((BUSINESS_LINES as readonly string[]).includes('SIXXAB Modernize'));
  assert.equal(businessLineOf('Modernization: Regional distributor'), 'SIXXAB Modernize');
  assert.equal(businessLineOf('SIXXAB Modernize: Law firm'), 'SIXXAB Modernize');
  const vercel = fs.readFileSync('vercel.json', 'utf8');
  assert.match(vercel, /\|modernize\)/);
  const html = fs.readFileSync('content/modernize.html', 'utf8');
  for (const id of ['scan-run', 'rw-run', 'lab-run', 'pd-add']) assert.ok(html.includes(`id="${id}"`), id);
});

test('Rewrite Studio: reads the tool call, even when the code would break plain JSON', async () => {
  const input = { functions: [{ name: 'Assign crews', rule: 'At most 8 hours "per crew"' }], design: 'd', files: [{ path: 'a.ts', language: 'ts', code: 'const s = "x";\n' }], migration: ['m'], tests: [{ fn: 'f', given: 'g', when: 'w', then: 't' }], unknowns: [] };
  const res = { content: [{ type: 'text' as const, text: 'Here it is' }, { type: 'tool_use' as const, id: 't1', name: 'submit_draft', input }] };
  assert.equal(readDraft(res, 'submit_draft').files[0].code, 'const s = "x";\n');
  let sent: { tools?: { name: string }[] } = {};
  const model = { complete: async (req: { tools?: { name: string }[] }) => { sent = req; return { ...res, stopReason: 'tool_use' }; } };
  const ok = checkRewrite({ source: 'CREATE TABLE Jobs (JobId INT PRIMARY KEY, CustomerId INT, Status VARCHAR(12));' });
  assert.ok(ok.ok);
  const d = await draftRewrite(model as never, ok.ask);
  assert.equal(d.functions[0].name, 'Assign crews');
  assert.equal(sent.tools?.[0].name, 'submit_draft');
});
