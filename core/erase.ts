// Erasing a person everywhere SIXXAB keeps them: their CRM lead and its history, and their Estates request.
// The database does it in one call (supabase/migrations/0005_sixxab_erase_person.sql), which may blank personal details in
// audit_log events and nothing else; MemoryStore copies the same rules so tests prove them. Keep the two lists the same.
import type { AuditEvent } from './types.js';

export const PII_KEYS = ['name', 'email', 'phone', 'notes', 'note', 'message', 'want', 'callNotes', 'sourceDetail', 'linkedin', 'address'];

/** The same blanking as sixxab_blank_pii: every personal text field emptied, "name" kept as "Erased person". */
export function blankPii(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(blankPii);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) =>
      typeof x === 'string' && PII_KEYS.includes(k) ? [k, k === 'name' ? 'Erased person' : ''] : typeof x === 'string' && k === 'summary' ? [k, 'Personal details erased'] : [k, blankPii(x)]));
  }
  return v;
}

export interface ErasePerson { contactId?: string; needId?: string }

/** Whether an event is about the person being erased (the same test as the database function). */
export function aboutPerson(e: AuditEvent, p: ErasePerson): boolean {
  const d = e.detail as Record<string, unknown> & { contact?: { id?: unknown }; record?: { id?: unknown } };
  if (d.redacted === true || d.erased === true) return false;
  if (p.contactId && (d.contactId === p.contactId || d.contact?.id === p.contactId)) return true;
  return !!p.needId && (d.record?.id === p.needId || d.id === p.needId || d.ref === p.needId);
}
