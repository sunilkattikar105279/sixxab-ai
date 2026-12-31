// SIXXAB Modernize: the Test Lab. Experiment-led testing for a rebuild or a move: the old and the new system run the
// same cases, and each experiment passes only when it meets the threshold agreed with the client before the run.
// Pure functions shared by the browser tool and the tests. It compares results the team pastes or uploads; it does
// not call anyone's systems.

export type Metric = 'parity' | 'latency' | 'errors' | 'cost';

export interface Experiment {
  id: string;
  name: string;
  /** "If we switch X to the new system, then Y stays the same or gets better." */
  hypothesis: string;
  metric: Metric;
  /** parity: minimum share of cases that match (0..1). latency: max new/old ratio of the 95th percentile.
   *  errors: max error rate of the new system (0..1). cost: max new/old ratio of cost per run. */
  threshold: number;
  /** A guardrail case id that must always match, whatever the overall rate (e.g. totals on an invoice). */
  guardrails: string[];
}

export interface TestCase { id: string; fn: string; kind: 'happy' | 'empty' | 'boundary' | 'invalid' | 'permission' | 'volume'; given: string; when: string; then: string }

/** Draft cases for each business function, from a fixed pattern. A person edits them with the client's own data. */
export function draftCases(functions: string[]): TestCase[] {
  const out: TestCase[] = [];
  functions.map((f) => f.trim()).filter(Boolean).slice(0, 40).forEach((fn, i) => {
    const p = `F${i + 1}`;
    out.push(
      { id: `${p}-1`, fn, kind: 'happy', given: `A normal, complete request for "${fn}"`, when: 'It runs on the old and the new system', then: 'Both give the same result, fields and totals' },
      { id: `${p}-2`, fn, kind: 'empty', given: `"${fn}" with required fields left empty`, when: 'It runs on both', then: 'Both refuse it with a clear message and save nothing' },
      { id: `${p}-3`, fn, kind: 'boundary', given: `"${fn}" at its limits (largest amount, longest name, first and last day of a month)`, when: 'It runs on both', then: 'Both give the same result; no rounding or date drift' },
      { id: `${p}-4`, fn, kind: 'invalid', given: `"${fn}" with wrong data (bad email, negative amount, unknown customer)`, when: 'It runs on both', then: 'Both refuse it the same way' },
      { id: `${p}-5`, fn, kind: 'permission', given: `A user without the right role tries "${fn}"`, when: 'It runs on the new system', then: 'It is refused and the attempt is logged' },
    );
  });
  return out;
}

export interface RunRecord { id: string; output: unknown; ms?: number; error?: boolean; cost?: number }

/** Reads one run per line as JSON: {"id":"F1-1","output":{...},"ms":120,"error":false}. */
export function parseRuns(jsonl: string, max = 5000): { runs: RunRecord[]; problems: string[] } {
  const runs: RunRecord[] = []; const problems: string[] = [];
  jsonl.replace(/\r/g, '').split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    if (runs.length >= max) { if (runs.length === max) problems.push(`Only the first ${max} runs were read.`); return; }
    try {
      const o = JSON.parse(line) as Record<string, unknown>;
      const id = String(o.id ?? '').trim();
      if (!id) { problems.push(`Line ${i + 1} has no "id".`); return; }
      runs.push({ id: id.slice(0, 80), output: o.output, ms: typeof o.ms === 'number' ? o.ms : undefined, error: o.error === true, cost: typeof o.cost === 'number' ? o.cost : undefined });
    } catch { problems.push(`Line ${i + 1} is not valid JSON.`); }
  });
  return { runs, problems };
}

export interface CompareOptions { ignore: string[]; tolerance: number }

/** Lists the paths where two outputs differ. Numbers within the tolerance count as equal; ignored keys are skipped. */
export function diffPaths(a: unknown, b: unknown, opt: CompareOptions, path = ''): string[] {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= opt.tolerance ? [] : [path || '(value)'];
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    const norm = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
    return norm(a) === norm(b) ? [] : [path || '(value)'];
  }
  if (Array.isArray(a) !== Array.isArray(b)) return [path || '(value)'];
  const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
  const out: string[] = [];
  for (const k of keys) {
    if (opt.ignore.includes(k)) continue;
    out.push(...diffPaths((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], opt, path ? `${path}.${k}` : k));
    if (out.length > 20) break;
  }
  return out;
}

const p95 = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)];
};

export interface CaseResult { id: string; match: boolean; diffs: string[]; missing?: 'old' | 'new' }
export interface ExperimentResult { id: string; name: string; metric: Metric; value: number | null; threshold: number; pass: boolean; reason: string }
export interface LabResult {
  cases: CaseResult[];
  matched: number;
  compared: number;
  parity: number;
  experiments: ExperimentResult[];
  decision: 'go' | 'no-go' | 'not enough data';
  summary: string;
}

/** Runs every experiment against the old and new runs and decides go or no-go. */
export function runLab(oldRuns: RunRecord[], newRuns: RunRecord[], plan: Experiment[], opt: CompareOptions = { ignore: ['timestamp', 'id', 'createdAt', 'updatedAt'], tolerance: 0.005 }): LabResult {
  const oldBy = new Map(oldRuns.map((r) => [r.id, r]));
  const newBy = new Map(newRuns.map((r) => [r.id, r]));
  const ids = [...new Set([...oldBy.keys(), ...newBy.keys()])];
  const cases: CaseResult[] = ids.map((id) => {
    const o = oldBy.get(id); const n = newBy.get(id);
    if (!o) return { id, match: false, diffs: [], missing: 'old' };
    if (!n) return { id, match: false, diffs: [], missing: 'new' };
    const diffs = diffPaths(o.output, n.output, opt);
    return { id, match: diffs.length === 0, diffs };
  });
  const comparedCases = cases.filter((c) => !c.missing);
  const matched = comparedCases.filter((c) => c.match).length;
  const parity = comparedCases.length ? matched / comparedCases.length : 0;
  const both = ids.filter((id) => oldBy.has(id) && newBy.has(id));

  const experiments: ExperimentResult[] = plan.map((e) => {
    let value: number | null = null; let pass = false; let reason = '';
    const broken = e.guardrails.filter((g) => { const c = cases.find((x) => x.id === g); return !c || !c.match; });
    if (e.metric === 'parity') {
      value = comparedCases.length ? parity : null;
      pass = value !== null && value >= e.threshold;
      reason = value === null ? 'No case ran on both systems.' : `${matched} of ${comparedCases.length} cases match (${Math.round(parity * 1000) / 10}%), needed ${Math.round(e.threshold * 1000) / 10}%.`;
    } else if (e.metric === 'latency') {
      const o = p95(both.map((id) => oldBy.get(id)?.ms).filter((x): x is number => typeof x === 'number'));
      const n = p95(both.map((id) => newBy.get(id)?.ms).filter((x): x is number => typeof x === 'number'));
      value = o && n ? Math.round((n / o) * 100) / 100 : null;
      pass = value !== null && value <= e.threshold;
      reason = value === null ? 'Add "ms" to the runs to measure speed.' : `The new system's slowest 5% take ${value}x the old (${n} ms vs ${o} ms), allowed ${e.threshold}x.`;
    } else if (e.metric === 'errors') {
      const n = newRuns.length ? newRuns.filter((r) => r.error).length / newRuns.length : null;
      value = n === null ? null : Math.round(n * 1000) / 1000;
      pass = value !== null && value <= e.threshold;
      reason = value === null ? 'No runs on the new system.' : `The new system failed ${Math.round((value ?? 0) * 1000) / 10}% of runs, allowed ${Math.round(e.threshold * 1000) / 10}%.`;
    } else {
      const sumOf = (m: Map<string, RunRecord>) => both.reduce((t, id) => t + (m.get(id)?.cost ?? 0), 0);
      const o = sumOf(oldBy); const n = sumOf(newBy);
      value = o > 0 ? Math.round((n / o) * 100) / 100 : null;
      pass = value !== null && value <= e.threshold;
      reason = value === null ? 'Add "cost" to the runs to compare cost.' : `The new system costs ${value}x the old per run, allowed ${e.threshold}x.`;
    }
    if (broken.length) { pass = false; reason += ` Guardrail broken: ${broken.join(', ')}.`; }
    return { id: e.id, name: e.name, metric: e.metric, value, threshold: e.threshold, pass, reason };
  });

  const measured = experiments.filter((x) => x.value !== null);
  const decision: LabResult['decision'] = !comparedCases.length || measured.length < experiments.length ? 'not enough data' : experiments.every((x) => x.pass) ? 'go' : 'no-go';
  const missing = cases.filter((c) => c.missing).length;
  const summary = decision === 'go'
    ? `All ${experiments.length} experiments passed on ${comparedCases.length} shared cases. A person still signs the cut-over.`
    : decision === 'no-go'
      ? `${experiments.filter((x) => !x.pass).length} of ${experiments.length} experiments failed. Fix the differences and run again.`
      : `Not enough data to decide: ${measured.length} of ${experiments.length} experiments could be measured${missing ? `, and ${missing} cases ran on only one system` : ''}.`;
  return { cases, matched, compared: comparedCases.length, parity, experiments, decision, summary };
}

/** The four experiments most rebuilds start with. The client agrees the thresholds before the first run. */
export const DEFAULT_EXPERIMENTS: Experiment[] = [
  { id: 'E1', name: 'Same results', hypothesis: 'The new system gives the same results as the old one for the agreed cases.', metric: 'parity', threshold: 0.98, guardrails: [] },
  { id: 'E2', name: 'No slower', hypothesis: 'The new system is no slower for users at its slowest 5%.', metric: 'latency', threshold: 1.2, guardrails: [] },
  { id: 'E3', name: 'Fewer failures', hypothesis: 'The new system fails on no more than 1% of runs.', metric: 'errors', threshold: 0.01, guardrails: [] },
  { id: 'E4', name: 'Cheaper to run', hypothesis: 'Each run costs no more than 80% of the old system.', metric: 'cost', threshold: 0.8, guardrails: [] },
];

export const SAMPLE_OLD = [
  '{"id":"F1-1","output":{"invoice":"INV-1001","total":1250.00,"tax":103.13,"status":"sent"},"ms":840,"cost":0.004}',
  '{"id":"F1-2","output":{"error":"Customer is required"},"ms":120,"cost":0.001}',
  '{"id":"F1-3","output":{"invoice":"INV-1002","total":99999.99,"tax":8250.00,"status":"sent"},"ms":910,"cost":0.004}',
  '{"id":"F2-1","output":{"job":"J-77","crew":"North","date":"2027-01-04"},"ms":1300,"cost":0.006}',
].join('\n');
export const SAMPLE_NEW = [
  '{"id":"F1-1","output":{"invoice":"INV-1001","total":1250.00,"tax":103.13,"status":"sent"},"ms":210,"cost":0.001}',
  '{"id":"F1-2","output":{"error":"Customer is required"},"ms":40,"cost":0.0005}',
  '{"id":"F1-3","output":{"invoice":"INV-1002","total":99999.99,"tax":8249.99,"status":"sent"},"ms":230,"cost":0.001}',
  '{"id":"F2-1","output":{"job":"J-77","crew":"North","date":"2027-01-04"},"ms":300,"cost":0.0015}',
].join('\n');
