// A Refresh button for a section whose data changes outside the page (the ad studio saving a finished ad, the post
// scheduler sending a post), plus a quiet auto-refresh while something is still on its way. Reading only: it fetches the
// same view again and never changes anything.
import React, { useEffect, useRef, useState } from 'react';
import { Spinner } from './ui';

type Reload = () => unknown;

function clock(d: Date) { return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }

/** Refresh button with the time of the last check. */
export function RefreshButton({ reload, label = 'Refresh' }: { reload: Reload; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<Date | null>(null);
  async function go() {
    setBusy(true);
    try { await reload(); setAt(new Date()); } finally { setBusy(false); }
  }
  return (
    <span className="refresh">
      {at && !busy && <span className="muted small">Checked {clock(at)}</span>}
      <button type="button" className="btn-ghost small" disabled={busy} onClick={() => void go()}>{busy ? <Spinner label="Checking…" /> : label}</button>
    </span>
  );
}

/** While `waiting` is true and the page is in view, fetch again every `everyMs` (one minute by default). */
export function useAutoRefresh(waiting: boolean, reload: Reload, everyMs = 60_000) {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void latest.current(); }, everyMs);
    return () => window.clearInterval(id);
  }, [waiting, everyMs]);
}
