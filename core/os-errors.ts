// Shared bits for the Business OS modules: the error a person can act on, and ids derived from what they stand for.

/** A problem with what the person asked for. Its message is safe to show; any other error stays on the server. */
export class OsError extends Error {}

/** A UUID-shaped id derived from text, so a claim (one trial per business, one owner per page address) can be saved once. */
export async function stableId(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const h = [...d.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
