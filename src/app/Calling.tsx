// CRM tab: Calling. The AI-call consent box on the lead form and booking funnel and its log, AI call-backs (Retell) for
// leads who ticked it, the JustCall list for the agents' power dialer and its call log, and one do-not-call list that every
// AI call checks and every export leaves out. Every switch starts off; nothing here calls anyone unless the AI call-backs
// switch is on, Retell is connected and the lead ticked the box. The keys themselves never reach the browser.
import React, { useEffect, useState } from 'react';
import { api } from '../lib/auth';
import { Fold } from './Fold';
import { useLoad } from './useLoad';
import { Spinner } from './ui';
import type { CallSettings, CallbackStatus, DncEntry } from '../../core/calls';

interface View {
  admin: boolean; business: string; settings: CallSettings;
  wording: { version: string; preview: string }; hours: string;
  retell: { key: boolean; from: boolean; agent: boolean; ready: boolean };
  justcall: { secretSet: boolean; webhookUrl: string | null };
  scheduler: boolean;
  consents: { total: number; last30: number; recent: { id: string; at: string; name: string; phone: string; form: string; version: string; tz: string; country: string }[] };
  dnc: DncEntry[];
  callbacks: { id: string; name: string; phone: string; status: CallbackStatus; dueAt: string; tries: number; reason: string; outcome: string; updatedAt: string }[];
  exports: { at: string; by: string; count: number; which: string }[];
}

const STATUS: Record<CallbackStatus, string> = {
  queued: 'Waiting for calling hours', calling: 'Calling now', retry: 'Will try again', held: 'Held', done: 'Done',
  handoff: 'Handed to a person', failed: 'Failed', cancelled: 'Cancelled',
};
const when = (iso: string) => (iso ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '');
const Ok = ({ on, yes, no }: { on: boolean; yes: string; no: string }) => <li><span className={`pill ${on ? 'pill-done' : 'pill-awaiting'}`}>{on ? 'Set' : 'Not yet'}</span> {on ? yes : no}</li>;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Calling() {
  const { data, error, reload } = useLoad<View>('/api/calls');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState({ legalName: '', optOutEmail: '' });
  const [dnc, setDnc] = useState({ phone: '', reason: '' });
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (data) setForm({ legalName: data.settings.legalName, optOutEmail: data.settings.optOutEmail }); }, [data?.settings.legalName, data?.settings.optOutEmail]); // eslint-disable-line react-hooks/exhaustive-deps

  async function post<T = Record<string, unknown>>(key: string, body: Record<string, unknown>, ok?: string): Promise<T | null> {
    setBusy(key);
    setMsg(null);
    try {
      const r = await api<T>('/api/calls', { method: 'POST', body: JSON.stringify(body) });
      if (ok) setMsg({ ok: true, text: ok });
      await reload();
      return r;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
      return null;
    } finally {
      setBusy(null);
    }
  }
  const save = (patch: Partial<CallSettings>, ok: string) => post('settings', { action: 'settings', settings: patch }, ok);

  if (error) return <Fold id="calling" title="Calling" hint="consent, AI call-backs, JustCall, do not call"><p className="error">{error}</p></Fold>;
  if (!data) return <Fold id="calling" title="Calling" hint="consent, AI call-backs, JustCall, do not call"><Spinner label="Loading calling…" /></Fold>;
  const s = data.settings;
  const waiting = data.callbacks.filter((c) => ['queued', 'retry', 'calling'].includes(c.status)).length;
  const hint = [s.consentBox ? `${data.consents.last30} consent${data.consents.last30 === 1 ? '' : 's'} in 30 days` : 'Consent box off', s.aiCallback ? `${waiting} call-back${waiting === 1 ? '' : 's'} waiting` : '', `${data.dnc.length} on do not call`].filter(Boolean).join(' · ');

  async function exportCsv(which: 'outreach' | 'open') {
    const r = await post<{ csv: string; count: number; filename: string; skipped: { dnc: number; noPhone: number; notUs: number } }>(`export-${which}`, { action: 'export', which });
    if (!r) return;
    if (r.count) download(r.filename, r.csv);
    const left = [r.skipped.dnc && `${r.skipped.dnc} on do not call`, r.skipped.noPhone && `${r.skipped.noPhone} with no phone`, r.skipped.notUs && `${r.skipped.notUs} not a US number`].filter(Boolean).join(', ');
    setMsg({ ok: r.count > 0, text: r.count ? `Downloaded ${r.filename} with ${r.count} deal${r.count === 1 ? '' : 's'}${left ? `. Left out: ${left}` : ''}. Scrub it against the National Do Not Call Registry in JustCall before anyone dials.` : `No deal to export${left ? ` (left out: ${left})` : ''}.` });
  }

  return (
    <Fold id="calling" title="Calling" eyebrow="AI call-backs · JustCall · Do not call" hint={hint}>
      <p className="muted small">AI calls only people who ticked the call box on your form; your agents make the cold calls from JustCall. Both check one do-not-call list. {data.hours}.</p>
      {msg && <p className={msg.ok ? 'small' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}

      <details className="head-group" open={!s.consentBox}>
        <summary>1. Consent box on your form <span className="muted small">{s.consentBox ? 'On' : 'Off'}</span></summary>
        <p className="muted small">An optional, unticked box under the required "may contact me" box on your lead form and booking funnel. Each tick is saved with these exact words, the page, the time, the IP address, the browser and the time zone. The words are a draft until your lawyer signs off (version {data.wording.version}).</p>
        <blockquote className="small">{data.wording.preview}</blockquote>
        <div className="grid2">
          <label className="field"><span>Legal name in the box (optional)</span><input value={form.legalName} maxLength={120} placeholder={`e.g. ${data.business} LLC`} onChange={(e) => setForm({ ...form, legalName: e.target.value })} /></label>
          <label className="field"><span>Email for opting out</span><input type="email" value={form.optOutEmail} maxLength={200} placeholder="support@yourbusiness.com" onChange={(e) => setForm({ ...form, optOutEmail: e.target.value })} /></label>
        </div>
        <div className="row-end">
          <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => save({ legalName: form.legalName, optOutEmail: form.optOutEmail }, 'Saved the wording details.')}>Save wording</button>
          <button type="button" className={s.consentBox ? 'btn-ghost' : 'btn-primary'} disabled={!!busy} onClick={() => save({ consentBox: !s.consentBox, legalName: form.legalName, optOutEmail: form.optOutEmail }, s.consentBox ? 'The box is off. Your forms look as before.' : 'The box is on your lead form and booking funnel.')}>
            {busy === 'settings' ? <Spinner label="Saving…" /> : s.consentBox ? 'Turn the box off' : 'Turn the box on'}
          </button>
        </div>
      </details>

      <details className="head-group">
        <summary>2. AI call-backs <span className="muted small">{s.aiCallback ? 'On' : 'Off'}</span></summary>
        <p className="muted small">When someone ticks the box, the Retell agent calls them back at once if it is calling hours, or at the next calling time. Up to 2 more tries over 3 days if nobody answers, then the deal is handed to a person. Never to a number on the do-not-call list, never outside the US, and "stop calling" on the call puts the number on the list.</p>
        <ul className="checks small">
          <Ok on={data.retell.key} yes="Retell API key" no="Retell API key (RETELL_API_KEY in Vercel)" />
          <Ok on={data.retell.from} yes="Calling number" no="A US Retell number to call from (RETELL_FROM_NUMBER, like +12145550100)" />
          <Ok on={data.retell.agent} yes="Outbound agent" no="Optional: the outbound agent (RETELL_AGENT_ID); otherwise the number's own agent calls" />
          <Ok on={data.scheduler} yes="10-minute scheduler" no="The 10-minute scheduler (CRON_SECRET), which places queued calls and reads results" />
        </ul>
        {data.admin ? (
          <div className="row-end">
            <button type="button" className={s.aiCallback ? 'btn-ghost' : 'btn-primary'} disabled={!!busy || (!s.aiCallback && !s.consentBox)} title={!s.consentBox ? 'Turn the consent box on first' : undefined} onClick={() => save({ aiCallback: !s.aiCallback }, s.aiCallback ? 'AI call-backs are off. Queued calls wait.' : data.retell.ready ? 'AI call-backs are on.' : 'AI call-backs are on. Calls are held until Retell is connected.')}>
              {s.aiCallback ? 'Turn AI call-backs off' : 'Turn AI call-backs on'}
            </button>
          </div>
        ) : <p className="muted small">AI call-backs use SIXXAB's own Retell account, so they are for SIXXAB's own workspace.</p>}
        {data.callbacks.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Lead</th><th>Status</th><th>Tries</th><th>Next or last</th><th /></tr></thead>
              <tbody>{data.callbacks.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong><br /><span className="muted small">{c.phone}</span></td>
                  <td>{STATUS[c.status]}{(c.reason || c.outcome) && <><br /><span className="muted small">{c.reason || c.outcome}</span></>}</td>
                  <td>{c.tries}</td>
                  <td className="nowrap">{when(['queued', 'retry'].includes(c.status) ? c.dueAt : c.updatedAt)}</td>
                  <td className="nowrap">
                    {data.admin && ['queued', 'retry', 'held', 'failed', 'cancelled'].includes(c.status) && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(c.id, { action: 'callback', id: c.id, change: 'now' }, `Calling ${c.name} now.`)}>Call now</button>}
                    {['queued', 'retry', 'held'].includes(c.status) && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(c.id, { action: 'callback', id: c.id, change: 'cancel' }, 'Cancelled.')}>Cancel</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </details>

      <details className="head-group">
        <summary>3. JustCall for your agents <span className="muted small">{data.exports[0] ? `Last list ${when(data.exports[0].at)}` : 'No list yet'}</span></summary>
        <p className="muted small">A CSV for a JustCall Sales Dialer campaign: deals with a US phone, without anyone on the do-not-call list. Import it in JustCall (Sales Dialer, then Import contacts) and map the columns. Scrub it against the National Do Not Call Registry there before anyone dials.</p>
        <div className="row-end" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="btn-primary" disabled={!!busy} onClick={() => exportCsv('outreach')}>{busy === 'export-outreach' ? <Spinner label="Exporting…" /> : 'Download deals ready for outreach'}</button>
          <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => exportCsv('open')}>{busy === 'export-open' ? <Spinner label="Exporting…" /> : 'Download all open deals'}</button>
        </div>
        {data.admin && (
          <div className="stack-sm">
            <p className="muted small">Call log: JustCall sends each finished call here, and it lands on the deal with the same phone number. An agent's "Do not call" disposition puts the number on the list.</p>
            <ul className="checks small"><Ok on={data.justcall.secretSet} yes="JustCall API secret" no="JustCall API secret (JUSTCALL_API_SECRET in Vercel), which signs each call event" /></ul>
            {data.justcall.webhookUrl && (
              <p className="small">Webhook address for JustCall (in its webhook settings, for the call completed events): <code style={{ wordBreak: 'break-all' }}>{data.justcall.webhookUrl}</code>{' '}
                <button type="button" className="btn-mini" onClick={async () => { try { await navigator.clipboard.writeText(data.justcall.webhookUrl ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the address is shown */ } }}>{copied ? 'Copied' : 'Copy'}</button>
              </p>
            )}
            <div className="row-end" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className={s.justcall ? 'btn-ghost' : 'btn-primary'} disabled={!!busy} onClick={() => save({ justcall: !s.justcall }, s.justcall ? 'JustCall call logs are off.' : 'JustCall call logs are on.')}>{s.justcall ? 'Turn the call log off' : 'Turn the call log on'}</button>
            </div>
          </div>
        )}
      </details>

      <details className="head-group" id="do-not-call">
        <summary>4. Do not call <span className="muted small">{data.dnc.length} number{data.dnc.length === 1 ? '' : 's'}</span></summary>
        <p className="muted small">One list for both lanes. Add anyone who asks not to be called, by phone, email or in person, within the day. Numbers stay on the list until you take them off.</p>
        <form className="grid3" onSubmit={async (e) => { e.preventDefault(); if (await post('dnc', { action: 'dnc_add', phone: dnc.phone, reason: dnc.reason }, 'Added to the do-not-call list.')) setDnc({ phone: '', reason: '' }); }}>
          <label className="field"><span>Phone</span><input type="tel" value={dnc.phone} maxLength={20} onChange={(e) => setDnc({ ...dnc, phone: e.target.value })} placeholder="+1 214 555 0100" /></label>
          <label className="field"><span>Why (optional)</span><input value={dnc.reason} maxLength={200} onChange={(e) => setDnc({ ...dnc, reason: e.target.value })} placeholder="Asked by email" /></label>
          <div className="row-end"><button type="submit" className="btn-primary" disabled={!!busy || !dnc.phone.trim()}>Add</button></div>
        </form>
        {data.dnc.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Phone</th><th>Why</th><th>From</th><th>When</th><th /></tr></thead>
              <tbody>{data.dnc.map((d) => (
                <tr key={d.phone}>
                  <td className="nowrap">{d.phone}</td><td>{d.reason}</td><td>{d.source}</td><td className="nowrap">{when(d.at)}</td>
                  <td><button type="button" className="btn-mini" disabled={!!busy} onClick={() => post(d.phone, { action: 'dnc_remove', phone: d.phone }, 'Taken off the list.')}>Take off</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </details>

      <details className="head-group">
        <summary>5. Consent log <span className="muted small">{data.consents.total} in all</span></summary>
        <p className="muted small">Every tick of the box, with the exact words shown. Keep these for 5 years.</p>
        {data.consents.recent.length === 0 ? <p className="muted small">No ticks yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Lead</th><th>Form</th><th>Where</th><th>Wording</th></tr></thead>
              <tbody>{data.consents.recent.map((c) => (
                <tr key={c.id}><td className="nowrap">{when(c.at)}</td><td><strong>{c.name}</strong><br /><span className="muted small">{c.phone}</span></td><td>{c.form}</td><td className="small">{[c.tz, c.country].filter(Boolean).join(', ')}</td><td className="small">{c.version}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </details>
    </Fold>
  );
}
