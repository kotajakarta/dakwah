export const ACCESS_TOKEN_KEY = 'dakwah_access_token';
export const REFRESH_TOKEN_KEY = 'dakwah_refresh_token';
const SSO_STATE_KEY = 'dakwah_sso_state';
const SSO_CODE_VERIFIER_KEY = 'dakwah_sso_code_verifier';

export interface SsoTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
  id_token?: string;
  refresh_token?: string;
}

export interface SsoConfig {
  issuer: string;
  clientId: string;
  redirectUri: string;
  postLogoutRedirectUri: string;
}

function normalizeIssuer(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function getSsoConfig(): SsoConfig {
  const issuer = normalizeIssuer(
    import.meta.env.VITE_SSO_ISSUER || 'https://sso.yts.sch.id',
  );
  const clientId = (
    import.meta.env.VITE_SSO_CLIENT_ID || 'pusdatin-spa'
  ).trim();
  const origin = window.location.origin;

  return {
    issuer,
    clientId,
    redirectUri: origin,
    postLogoutRedirectUri: origin,
  };
}

export function hasSsoCallbackParams(
  search: string = window.location.search,
): boolean {
  const params = new URLSearchParams(search);
  const hasCodeAndState = params.has('code') && params.has('state');
  const hasError = params.has('error');
  return hasCodeAndState || hasError;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function generateRandomString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Fallback SHA-256 (FIPS 180-4) untuk konteks HTTP non-localhost
 * (mis. akses via IP Tailscale/LAN) di mana `crypto.subtle` tidak tersedia.
 */
function sha256Fallback(message: Uint8Array): Uint8Array {
  const bitLen = message.length * 8;
  const paddedLen = Math.ceil((message.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(message);
  padded[message.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 =
        ((e >>> 6) | (e << 26)) ^
        ((e >>> 11) | (e << 21)) ^
        ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 =
        ((a >>> 2) | (a << 30)) ^
        ((a >>> 13) | (a << 19)) ^
        ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export async function computeS256Challenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return base64UrlEncode(new Uint8Array(digest));
  }
  return base64UrlEncode(sha256Fallback(data));
}

export function getStoredAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function saveSsoTokens(tokens: SsoTokenResponse): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
  if (tokens.refresh_token) {
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
  }
}

export function clearSsoTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(SSO_STATE_KEY);
  sessionStorage.removeItem(SSO_CODE_VERIFIER_KEY);
}

export async function startSsoLogin(): Promise<void> {
  const { issuer, clientId, redirectUri } = getSsoConfig();
  const state = generateRandomString(24);
  const codeVerifier = generateRandomString(48);
  const codeChallenge = await computeS256Challenge(codeVerifier);

  sessionStorage.setItem(SSO_STATE_KEY, state);
  sessionStorage.setItem(SSO_CODE_VERIFIER_KEY, codeVerifier);

  const url = new URL(`${issuer}/oauth/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', 'openid profile rbac offline_access');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');

  window.location.assign(url.toString());
}

export async function handleSsoCallback(): Promise<SsoTokenResponse> {
  const params = new URLSearchParams(window.location.search);
  const ssoError = params.get('error');
  const ssoErrorDesc = params.get('error_description');
  const code = params.get('code');
  const returnedState = params.get('state');

  const expectedState = sessionStorage.getItem(SSO_STATE_KEY);
  const codeVerifier = sessionStorage.getItem(SSO_CODE_VERIFIER_KEY);
  sessionStorage.removeItem(SSO_STATE_KEY);
  sessionStorage.removeItem(SSO_CODE_VERIFIER_KEY);

  if (ssoError) {
    throw new Error(
      ssoErrorDesc || `Autentikasi SSO dibatalkan atau gagal (${ssoError}).`,
    );
  }

  if (
    !code ||
    !returnedState ||
    !expectedState ||
    returnedState !== expectedState ||
    !codeVerifier
  ) {
    throw new Error('Callback SSO tidak valid atau state tidak cocok.');
  }

  const { issuer, clientId, redirectUri } = getSsoConfig();
  const tokenRes = await fetch(`${issuer}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code,
      code_verifier: codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error('Gagal menukar authorization code menjadi token SSO.');
  }

  const tokens = (await tokenRes.json()) as SsoTokenResponse;
  if (!tokens.access_token) {
    throw new Error('Response token SSO tidak mengandung access_token.');
  }

  saveSsoTokens(tokens);
  return tokens;
}

let inFlightRefresh: Promise<string | null> | null = null;

export async function refreshSsoToken(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) {
    return null;
  }

  inFlightRefresh = (async (): Promise<string | null> => {
    try {
      const { issuer, clientId } = getSsoConfig();
      const res = await fetch(`${issuer}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          client_id: clientId,
          refresh_token: refreshToken,
        }),
      });

      if (!res.ok) {
        clearSsoTokens();
        return null;
      }

      const tokens = (await res.json()) as SsoTokenResponse;
      if (!tokens.access_token) {
        clearSsoTokens();
        return null;
      }

      saveSsoTokens(tokens);
      return tokens.access_token;
    } catch {
      clearSsoTokens();
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function logoutSso(): Promise<void> {
  const { issuer, clientId, postLogoutRedirectUri } = getSsoConfig();
  const refreshToken = getStoredRefreshToken();

  clearSsoTokens();

  if (refreshToken) {
    try {
      await fetch(`${issuer}/oauth/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: refreshToken,
          client_id: clientId,
        }),
      });
    } catch {
      // Abaikan error jaringan saat revoke; tetap lanjut ke Single Logout
    }
  }

  const url = new URL(`${issuer}/oauth/logout`);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('post_logout_redirect_uri', postLogoutRedirectUri);
  window.location.assign(url.toString());
}
