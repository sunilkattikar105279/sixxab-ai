// Private file storage in the project's own Supabase Storage, over its REST API with fetch only (zero runtime deps).
// Used for CxO Network resumes. Files sit in a private bucket: nobody can open one without a short-lived signed link,
// and only the API (with the service key, never sent to the browser) makes those links.
export const SIGNED_LINK_SECONDS = 300;

export class StorageError extends Error {}

export class ObjectStore {
  constructor(private readonly url: string, private readonly serviceKey: string, private readonly fetchImpl: typeof fetch = fetch) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }

  private objectUrl(kind: 'object' | 'object/sign', bucket: string, path: string): string {
    return `${this.url}/storage/v1/${kind}/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`;
  }

  /** Creates the private bucket if it is missing. An existing bucket is left as it is. */
  async ensureBucket(id: string, opts: { maxBytes: number; types: string[] }): Promise<void> {
    const res = await this.fetchImpl(`${this.url}/storage/v1/bucket`, {
      method: 'POST',
      headers: this.headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({ id, name: id, public: false, file_size_limit: opts.maxBytes, allowed_mime_types: opts.types }),
    });
    if (res.ok) return;
    const body = await res.text().catch(() => '');
    if (/already exists|Duplicate/i.test(body)) return;
    throw new StorageError(`Could not create storage bucket (${res.status})`);
  }

  /** Uploads (or replaces) one file. Creates the bucket on first use. */
  async put(bucket: string, path: string, bytes: Uint8Array, type: string, setup: { maxBytes: number; types: string[] }): Promise<void> {
    const send = () => this.fetchImpl(this.objectUrl('object', bucket, path), {
      method: 'POST',
      headers: this.headers({ 'content-type': type, 'x-upsert': 'true', 'cache-control': 'no-store' }),
      body: bytes as unknown as BodyInit,
    });
    let res = await send();
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      if (!/bucket not found/i.test(body) && res.status !== 404) throw new StorageError(`Could not save the file (${res.status})`);
      await this.ensureBucket(bucket, setup);
      res = await send();
      if (!res.ok) throw new StorageError(`Could not save the file (${res.status})`);
    }
  }

  /** A link that opens the file for a few minutes. */
  async signedUrl(bucket: string, path: string, seconds = SIGNED_LINK_SECONDS): Promise<string> {
    const res = await this.fetchImpl(this.objectUrl('object/sign', bucket, path), {
      method: 'POST',
      headers: this.headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({ expiresIn: seconds }),
    });
    const data = (await res.json().catch(() => ({}))) as { signedURL?: string; signedUrl?: string };
    const signed = data.signedURL ?? data.signedUrl;
    if (!res.ok || !signed) throw new StorageError(`Could not open the file (${res.status})`);
    return signed.startsWith('http') ? signed : `${this.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
  }
}
