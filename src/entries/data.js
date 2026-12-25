// sixxab.ai/data: when each platform's public data was last refreshed. Reads the status file the daily job publishes.
import { day } from '../live-data.js';

const $ = (q) => document.querySelector(q), esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), N = (n) => Number(n).toLocaleString('en-IN');
const STALE_HOURS = 36;
const change = (p) => (p.was === undefined || p.was === p.rows ? '' : `, ${p.rows > p.was ? 'up' : 'down'} ${N(Math.abs(p.rows - p.was))} since the last refresh`);
const row = (p, old) => `<li><span><b>${esc(p.name)}</b><small>${esc(p.source)}</small></span><span>${N(p.rows)} ${esc(p.what)}${change(p)}</span><span><b class="${p.byHand || old || !p.ok ? 'old' : 'ok'}">${p.byHand ? 'Needs a new file' : !p.ok ? 'Kept an earlier copy' : old ? 'Refresh is late' : 'Up to date'}</b><small>${p.sourceDate ? `Source dated ${day(p.sourceDate)}` : 'Source date unknown'}${p.note ? `. ${esc(p.note)}` : ''}</small></span></li>`;
try {
  const r = await fetch('/live/status.json'); if (!r.ok) throw new Error('status');
  const s = await r.json(), old = (Date.now() - Date.parse(s.ran)) / 36e5 > STALE_HOURS;
  $('#ran').textContent = `Last run ${new Date(s.ran).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kolkata' })}, India time.${old ? ' Today’s run is late.' : ''}`;
  $('#auto').innerHTML = s.platforms.filter((p) => !p.byHand).map((p) => row(p, old)).join('');
  $('#hand').innerHTML = s.platforms.filter((p) => p.byHand).map((p) => row(p)).join('');
} catch { $('#ran').textContent = 'The refresh record did not load. The platforms still open with the data built into the site.'; }
