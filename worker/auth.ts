/**
 * The app's lock: people sign in with their own NKERP user name and password. The Worker checks them against NKERP,
 * gives the browser a session cookie, and keeps the login (encrypted with APP_SECRET when that secret is set) so the
 * once-a-minute NKERP sync can go on signing in with it.
 */

export const COOKIE = '__Host-nt';
export const SESSION_DAYS = 14;

export interface Session { user: string; name: string; at: number; exp: number }
export interface StoredLogin { id: string; secret: string; at: number; failedAt?: number }

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hashToken = async (t: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));

export function readCookie(req: Request, name = COOKIE) {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export const setCookie = (token: string) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

async function aesKey(secret: string) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`najaf-transport:${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Seal a password for storage: AES-GCM with APP_SECRET when it is set, plain otherwise (the Durable Object is private). */
export async function seal(password: string, secret?: string): Promise<string> {
  if (!secret) return `p:${b64(enc.encode(password))}`;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(password)));
  return `g:${b64(iv)}:${b64(ct)}`;
}

export async function unseal(sealed: string, secret?: string): Promise<string | null> {
  try {
    if (sealed.startsWith('p:')) return new TextDecoder().decode(unb64(sealed.slice(2)));
    if (sealed.startsWith('g:') && secret) {
      const [, iv, ct] = sealed.split(':');
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(secret), unb64(ct));
      return new TextDecoder().decode(pt);
    }
  } catch { /* the secret changed: this login has to be typed again */ }
  return null;
}

/**
 * App-only logins for people without an NKERP account (APP_LOGINS="id:password:Name,id2:password2:Name 2").
 * Returns the person's name when the id and password match one of them, null otherwise.
 * These logins open the app but are never used for the NKERP sync.
 */
export function appLogin(id: string, password: string, list?: string): string | null {
  for (const entry of (list ?? '').split(',')) {
    const [uid, pw, ...name] = entry.split(':').map((x) => x.trim());
    if (uid && pw && uid.toLowerCase() === id.trim().toLowerCase() && pw === password) return name.join(':') || uid;
  }
  return null;
}

/** Optional allow-list (ALLOWED_LOGINS="user1,user2"); empty = every NKERP user may sign in. */
export function allowed(user: string, list?: string) {
  const names = (list ?? '').split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  return !names.length || names.includes(user.trim().toLowerCase());
}
