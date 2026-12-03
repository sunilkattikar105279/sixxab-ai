import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/auth';

/** Loads JSON from a workspace API path; `reload` fetches it again and resolves once the new data is in. */
export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try { setData(await api<T>(path)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load this page.'); }
  }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}
