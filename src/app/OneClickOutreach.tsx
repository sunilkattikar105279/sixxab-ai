// CRM tab (SIXXAB admins): One-click outreach. Outbound: pick a business line and a batch size, press once, and each of
// the line's next new leads gets its own first-touch sequence written from its research. Inbound: press once and every
// enquiry still waiting gets a first reply drafted. All drafts land on the leads in the CRM; nothing is sent from here.
import React, { useEffect, useState } from 'react';
import { api } from '../lib/auth';
import { sectorOf } from '../../core/sectors';
import { BATCH_DEFAULT, BATCH_SIZES, OUTREACH_PRESETS, outboundSequence, outreachPreset, sampleLead } from '../../core/oneclick-outreach';
import type { OutreachCounts } from '../../core/oneclick-outreach-run';
import { Fold } from './Fold';
import { Spinner } from './ui';

const CHANNEL: Record<string, string> = { email: 'Email', call: 'Call', linkedin: 'LinkedIn', text: 'Text' };
const when = (iso: string) => {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

export function OneClickOutreach({ reload, showLine }: { reload: () => void; showLine: (line: string) => void }) {
  const [counts, setCounts] = useState<OutreachCounts | null>(null);
  const [hidden, setHidden] = useState(false);
  const [line, setLine] = useState<string>(OUTREACH_PRESETS[0].line);
  const [size, setSize] = useState<number>(BATCH_DEFAULT);
  const [busy, setBusy] = useState<'out' | 'in' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => api<OutreachCounts>('/api/crm?oneclick=1').then(setCounts).catch((e) => { if (/admin/i.test(e instanceof Error ? e.message : '')) setHidden(true); });
  useEffect(() => { load(); }, []);
  if (hidden) return null;

  const p = outreachPreset(line);
  const sample = outboundSequence(line, sampleLead(line));
  const fresh = counts?.lines.find((r) => r.line === line)?.newLeads;
  const waiting = counts?.inboundWaiting ?? 0;

  async function press(kind: 'out' | 'in') {
    setBusy(kind);
    setMsg(null);
    try {
      const r = await api<{ drafted: number; names: string[] }>('/api/crm', { method: 'POST', body: JSON.stringify(kind === 'out' ? { action: 'oneclick_outbound', line, count: size } : { action: 'oneclick_inbound', count: 50 }) });
      const who = r.names.length ? ` First up: ${r.names.slice(0, 3).join(', ')}.` : '';
      setMsg(r.drafted
        ? { ok: true, text: kind === 'out'
          ? `Drafted a sequence for ${r.drafted} ${p.short} lead${r.drafted === 1 ? '' : 's'}.${who} Open each lead to send its steps and press Sent. Nothing went out.`
          : `Drafted first replies for ${r.drafted} enquir${r.drafted === 1 ? 'y' : 'ies'}.${who} Open each one to send it. Nothing went out.` }
        : { ok: true, text: kind === 'out' ? `No ${p.short} leads are ready: every new lead in this line already has a draft, or has no email or phone.` : 'No enquiries are waiting for a first reply.' });
      if (kind === 'out' && r.drafted) showLine(line);
      reload();
      load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not draft the outreach.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Fold id="oneclick-outreach" title="One-click outreach" eyebrow="Outbound and inbound · one press · nothing sends until you do" hint={waiting ? `${waiting} enquir${waiting === 1 ? 'y' : 'ies'} waiting` : `${p.short} · ${size} leads`} open>
      <div className="oc">
        <section className="oc-part" aria-label="Inbound">
          <span className="oc-lbl">Inbound</span>
          <p className="oc-offer">{counts == null ? 'Checking for enquiries…' : waiting
            ? <><b>{waiting} enquir{waiting === 1 ? 'y is' : 'ies are'} waiting</b> for a first reply{counts.oldestWaiting ? `, the oldest from ${when(counts.oldestWaiting)}` : ''}.</>
            : 'Every enquiry has a reply drafted or sent.'}</p>
          <button type="button" className="btn-primary oc-go" disabled={!!busy || !waiting} onClick={() => press('in')}>
            {busy === 'in' ? <Spinner label="Drafting replies…" /> : waiting ? `Draft replies to ${Math.min(waiting, 50)} enquir${waiting === 1 ? 'y' : 'ies'}` : 'No enquiries waiting'}
          </button>
          <p className="muted small">Each reply thanks them and offers the next step for their business line. A call script comes too when they left a phone number.</p>
        </section>

        <section className="oc-part" aria-label="Outbound">
          <span className="oc-lbl">Outbound</span>
          <div className="oc-row" role="group" aria-label="Business line">
            {OUTREACH_PRESETS.map((x) => (
              <button key={x.line} type="button" className={`oc-chip${x.line === line ? ' on' : ''}`} aria-pressed={x.line === line} onClick={() => { setLine(x.line); setMsg(null); }}>{x.short}</button>
            ))}
          </div>
          <p className="oc-offer">{fresh == null ? ' ' : <><b>{fresh.toLocaleString('en-US')}</b> new {p.short} lead{fresh === 1 ? '' : 's'} in the CRM.</>}</p>
          {sectorOf(line) && sectorOf(line)!.stage !== 'open' && <p className="small muted">{sectorOf(line)!.name} isn't open yet, so the link in these drafts shows "not open yet". Send them once it opens, or say so in your own words.</p>}
          <div className="oc-row" role="group" aria-label="How many leads">
            {BATCH_SIZES.map((n) => <button key={n} type="button" className={`oc-chip${n === size ? ' on' : ''}`} aria-pressed={n === size} onClick={() => setSize(n)}>{n} leads</button>)}
          </div>
          <details className="oc-preview">
            <summary>See the words for a {p.short} lead</summary>
            <ol>
              {sample.map((s, i) => (
                <li key={i}><b>Day {s.day} · {CHANNEL[s.channel]}{s.subject ? `: ${s.subject}` : ''}</b><pre>{s.text}</pre></li>
              ))}
            </ol>
            <p className="muted small">This sample uses made-up details. Real drafts use each lead's name, business, city and the pain point from its research, so check that line against their site before you send.</p>
          </details>
          <button type="button" className="btn-primary oc-go" disabled={!!busy} onClick={() => press('out')}>
            {busy === 'out' ? <Spinner label="Drafting outreach…" /> : `Draft outreach for ${size} ${p.short} leads`}
          </button>
          <p className="muted small">Best-ranked new leads first, each with an email or phone. Leads that already have a draft or a touch are skipped. You send every step yourself and press Sent, so nothing goes out from here.</p>
        </section>
        {msg && <p className={msg.ok ? 'notice' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      </div>
    </Fold>
  );
}
