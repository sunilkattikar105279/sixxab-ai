// Admin only: assign each business its own n8n workflow, so its actions use its own accounts.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import { useLoad } from './useLoad';
import { BACKED_STAGES, type BackedRecord } from '../../core/brandbacked-shared';
import { BRAND_MILESTONES } from '../../core/brandmilestones';

type BackedRow = BackedRecord & { orgId: string; business: string | null };

interface Org { orgId: string; name: string | null; path: string | null }

export function AdminPanel() {
  const { data, error, reload } = useLoad<{ orgs: Org[]; brandPageTest?: { start: number; full: number }; brandProgress?: Record<'brands' | 'first-sale' | 'repeat-orders' | 'ondc' | 'quick-commerce', number>; backed?: BackedRow[] }>('/api/admin');
  if (error || !data) return null; // not an admin, or not loaded yet
  return (
    <section className="panel glass-card">
      <h2>Businesses and workflows</h2>
      <p className="muted small">Admin only. Each business sends approved actions to its own n8n workflow (its own accounts). Without one, actions are recorded, not sent.</p>
      {data.brandPageTest && (
        <p className="muted small" aria-label="Brands page test">
          SIXXAB Brands page test, sign-ups so far: startup page {data.brandPageTest.start}, full page {data.brandPageTest.full}. Visitors are split half and half.
        </p>
      )}
      {data.brandProgress && (
        <p className="muted small" aria-label="Brand progress">
          SIXXAB Brands progress: {data.brandProgress.brands} brand businesses, {data.brandProgress['first-sale']} with a first sale, {data.brandProgress['repeat-orders']} with customers reordering, {data.brandProgress.ondc} live on ONDC, {data.brandProgress['quick-commerce']} live on quick commerce. Founders mark these themselves.
        </p>
      )}
      {data.backed && (
        <details className="backed-admin">
          <summary>Backed by SIXXAB applications: {data.backed.length}</summary>
          {data.backed.length === 0 ? <p className="muted small">No applications yet.</p> : (
            <div className="table-wrap">
              <table aria-label="Backed by SIXXAB applications">
                <thead><tr><th>Applied</th><th>Brand</th><th>Founder</th><th>Category</th><th>Stage</th><th>Progress marked</th><th>Product, sales and money</th></tr></thead>
                <tbody>{data.backed.map((a) => (
                  <tr key={a.orgId}>
                    <td>{a.at.slice(0, 10)}</td>
                    <td>{a.brandName}{a.business && a.business !== a.brandName ? <span className="muted small"> ({a.business})</span> : null}{a.city ? <><br /><span className="muted small">{a.city}</span></> : null}</td>
                    <td>{a.founderName}<br /><span className="muted small">{a.by}</span></td>
                    <td>{a.category}</td>
                    <td>{BACKED_STAGES.find((s) => s.id === a.stage)?.hint ?? a.stage}</td>
                    <td>{a.snapshot.milestones.length ? a.snapshot.milestones.map((m) => BRAND_MILESTONES.find((x) => x.id === m)?.label ?? m).join(', ') : 'None yet'}</td>
                    <td className="small">{a.product}{a.costPrice != null || a.sellPrice != null ? <><br />Cost ₹{a.costPrice ?? '?'} · Price ₹{a.sellPrice ?? '?'}</> : null}{a.sales ? <><br />Sales: {a.sales}</> : null}<br />For: {a.useOfMoney}{a.licences ? <><br />Licences: {a.licences}</> : null}{a.links ? <><br />Links: {a.links}</> : null}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <p className="muted small">Founders agreed to this review when they applied. Nothing here is sent to anyone.</p>
        </details>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Business</th><th>n8n workflow path</th><th /></tr></thead>
          <tbody>{data.orgs.map((o) => <OrgRow key={o.orgId} org={o} onSaved={reload} />)}</tbody>
        </table>
      </div>
    </section>
  );
}

function OrgRow({ org, onSaved }: { org: Org; onSaved: () => void }) {
  const [path, setPath] = useState(org.path ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api('/api/admin', { method: 'POST', body: JSON.stringify({ orgId: org.orgId, path: path.trim() || null }) });
      setMsg('Saved');
      onSaved();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }
  return (
    <tr>
      <td>{org.name ?? <span className="muted">No profile yet</span>}<div className="muted small">{org.orgId.slice(0, 8)}</div></td>
      <td><input className="path-input" aria-label={`Workflow path for ${org.name ?? org.orgId}`} placeholder="e.g. ortho-tasgaon" value={path} onChange={(e) => setPath(e.target.value)} /></td>
      <td className="nowrap"><button type="button" className="btn-mini" disabled={busy || path === (org.path ?? '')} onClick={save}>Save</button>{msg && <span className="muted small"> {msg}</span>}</td>
    </tr>
  );
}
