/**
 * Minimal Google Sheets client for a Worker: a service account (JWT signed with WebCrypto RS256), or, for reading a
 * Sheet anyone with the link can view, a plain API key.
 */

export interface Key { client_email: string; private_key: string; token_uri?: string }
export type SheetsAuth = Key | { apiKey: string };

const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data as ArrayBuffer);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export class Sheets {
  private token: { value: string; until: number } | null = null;
  private cryptoKey: CryptoKey | null = null;
  calls = 0;

  constructor(private readonly auth: SheetsAuth, readonly spreadsheetId: string) {}

  private get key() { return this.auth as Key; }

  private async accessToken() {
    if (this.token && this.token.until > Date.now() + 60_000) return this.token.value;
    if (!this.cryptoKey) {
      const pem = this.key.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
      const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
      this.cryptoKey = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    }
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = b64url(JSON.stringify({
      iss: this.key.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: this.key.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    }));
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', this.cryptoKey, new TextEncoder().encode(`${head}.${claims}`));
    const res = await fetch(this.key.token_uri || 'https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${head}.${claims}.${b64url(sig)}`,
    });
    const j = await res.json() as any;
    if (!res.ok || !j.access_token) throw new Error(`Google sign-in failed: ${j.error_description || j.error || res.status}`);
    this.token = { value: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }

  private async call(path: string, init: { method?: string; body?: unknown } = {}) {
    this.calls++;
    let url = `https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId}${path}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if ('apiKey' in this.auth) url += `${path.includes('?') ? '&' : '?'}key=${encodeURIComponent(this.auth.apiKey)}`;
    else headers.Authorization = `Bearer ${await this.accessToken()}`;
    const res = await fetch(url, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers,
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    const j = await res.json().catch(() => ({})) as any;
    if (!res.ok) throw new Error(`Google Sheets ${res.status}: ${j?.error?.message || 'request failed'}`);
    return j;
  }

  meta() {
    return this.call('?fields=sheets.properties,spreadsheetUrl');
  }

  /** `shown`: the text as the Sheet shows it (FORMATTED_VALUE), instead of the raw numbers. */
  async read(ranges: string[], shown = false): Promise<unknown[][][]> {
    const q = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
    const render = shown ? 'valueRenderOption=FORMATTED_VALUE' : 'valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';
    const j = await this.call(`/values:batchGet?${q}&${render}`);
    return (j.valueRanges ?? []).map((v: any) => v.values ?? []);
  }

  write(data: { range: string; values: unknown[][] }[], input: 'RAW' | 'USER_ENTERED' = 'USER_ENTERED') {
    if (!data.length) return Promise.resolve(null);
    return this.call('/values:batchUpdate', { body: { valueInputOption: input, data } });
  }

  clear(ranges: string[]) {
    if (!ranges.length) return Promise.resolve(null);
    return this.call('/values:batchClear', { body: { ranges } });
  }

  batch(requests: unknown[]) {
    if (!requests.length) return Promise.resolve(null);
    return this.call(':batchUpdate', { body: { requests } });
  }
}
