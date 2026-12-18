// CxO Signal Matcher (cxo.sixxab.com admin, "Signals & matches"): public company hiring and layoff signals, the members
// the matcher proposes for each hiring signal, and layoff companies as outplacement prospects. Admins only. Records live
// in the network home org as audit events (core/talent-signals.ts). The matcher is off until an admin turns it on, and
// nothing here emails, messages or calls anyone: Approve opens a CRM deal and a Practice need, and the offer still goes
// out only on the Offer press in Practice & coaching.
//
// GET  /api/signals → { settings, metrics, proposals, hiring, layoffs, vocab }
// POST /api/signals { action, ... } (each press is a person's decision)
//   import { kind: hiring | layoff, csv } · add { kind, signal } · settings { enabled?, minScore? }
//   · approve { signalId, memberId } · skip { signalId, memberId } · prospect { signalId } · status { signalId, status: new | dismissed }
import { isAdmin } from '../../core/automation.js';
import { NetworkError, loadNetwork } from '../../core/network.js';
import { loadPractice } from '../../core/practice.js';
import {
  SIGNAL_VOCAB, addOutplacementProspect, addSignal, adminSignals, approveMatch, importSignals, loadSignals, saveSignalSettings, setSignalStatus, skipMatch,
  type SignalKind,
} from '../../core/talent-signals.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';
import { claimHome } from './network.js';

async function admin(request: Request) {
  const { orgId, label, store } = await requireUser(request);
  if (!isAdmin(label, process.env.ADMIN_EMAILS)) throw new HttpError(403, 'Admins only');
  return { store, label, home: await claimHome(store, orgId, label) };
}

export const GET = handle(async (request) => {
  const { store, home } = await admin(request);
  const [state, net, practice] = await Promise.all([loadSignals(store, home), loadNetwork(store, home), loadPractice(store, home)]);
  return json({ ...adminSignals(state, net, practice), vocab: SIGNAL_VOCAB });
});

interface Body { action?: string; kind?: string; csv?: string; signal?: Record<string, unknown>; enabled?: boolean; minScore?: number; signalId?: string; memberId?: string; status?: string }

const kindOf = (k: unknown): SignalKind => {
  if (k !== 'hiring' && k !== 'layoff') throw new NetworkError('Pick hiring or layoff signals');
  return k;
};
const id = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v.trim()) throw new NetworkError(`Pick a ${what}`);
  return v.trim();
};

export const POST = handle(async (request) => {
  try {
    const b = await readJson<Body>(request, 400_000);
    const { store, label, home } = await admin(request);
    switch (b.action) {
      case 'import': return json({ ok: true, result: await importSignals(store, home, kindOf(b.kind), String(b.csv ?? ''), label) });
      case 'add': return json({ ok: true, signal: await addSignal(store, home, kindOf(b.kind), b.signal ?? {}, label) });
      case 'settings': return json({ ok: true, settings: await saveSignalSettings(store, home, { enabled: b.enabled, minScore: b.minScore }, label) });
      case 'approve': return json({ ok: true, ...(await approveMatch(store, home, id(b.signalId, 'signal'), id(b.memberId, 'member'), label)) });
      case 'skip': await skipMatch(store, home, id(b.signalId, 'signal'), id(b.memberId, 'member'), label); return json({ ok: true });
      case 'prospect': return json({ ok: true, ...(await addOutplacementProspect(store, home, id(b.signalId, 'signal'), label)) });
      case 'status':
        if (b.status !== 'new' && b.status !== 'dismissed') throw new NetworkError('A signal can only be dismissed or reopened');
        await setSignalStatus(store, home, id(b.signalId, 'signal'), b.status, label);
        return json({ ok: true });
      default: throw new HttpError(400, 'Unknown action');
    }
  } catch (e) {
    if (e instanceof NetworkError) throw new HttpError(400, e.message);
    throw e;
  }
});
