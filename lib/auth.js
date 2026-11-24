// Authentication, signed session cookies, and D1-backed login rate limiting.
// Uses Web Crypto APIs only for Cloudflare Workers / Pages Functions compatibility.

export const SESSION_COOKIE_NAME = 'nfc_session';

const SESSION_TTL_SECONDS = 86400; // 24 hours
const MIN_SECRET_LENGTH = 32;
const RATE_LIMIT_WINDOW_SECONDS = 900; // 15 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 5;
const RATE_LIMIT_LOCK_SECONDS = 900; // 15 minutes
const RATE_LIMIT_UNAVAILABLE_RETRY_SECONDS = 60;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Builds a JSON Response with strict caching and content-type headers.
 */
export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * Encodes a Uint8Array into a URL-safe base64 string without padding.
 */
function base64UrlEncode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Decodes a URL-safe base64 string into a Uint8Array, or returns null on error.
 */
function base64UrlDecode(str) {
  if (typeof str !== 'string' || str.length === 0 || !/^[A-Za-z0-9_-]+$/.test(str)) {
    return null;
  }
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Compares two byte arrays in constant time using a bitwise XOR accumulator.
 */
function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) {
    return false;
  }
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a[i] || 0) ^ (b[i] || 0);
  }
  return diff === 0;
}

/**
 * Imports a raw key for HMAC-SHA256 signing.
 */
async function importHmacKey(rawKeyBytes) {
  return crypto.subtle.importKey(
    'raw',
    rawKeyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

/**
 * Computes an HMAC-SHA256 digest of a UTF-8 string using raw key bytes.
 */
async function hmacSha256(rawKeyBytes, message) {
  const key = await importHmacKey(rawKeyBytes);
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return new Uint8Array(signature);
}

/**
 * Validates Origin and Sec-Fetch-Site headers on state-changing requests.
 * Returns a 403 JSON Response on mismatch, or null if allowed.
 */
export function verifySameOrigin(request) {
  let requestOrigin;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    return jsonResponse({ error: 'Forbidden origin.' }, 403);
  }

  const originHeader = request.headers.get('Origin');
  if (originHeader !== null && originHeader !== requestOrigin) {
    return jsonResponse({ error: 'Forbidden origin.' }, 403);
  }

  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  if (
    secFetchSite !== null &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'none'
  ) {
    return jsonResponse({ error: 'Forbidden origin.' }, 403);
  }

  return null;
}

/**
 * Requires an application/json Content-Type header.
 * Returns a 415 JSON Response if invalid, or null if valid.
 */
export function requireJsonContentType(request) {
  const rawContentType = request.headers.get('Content-Type') || '';
  const mediaType = rawContentType.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    return jsonResponse({ error: 'Content-Type must be application/json.' }, 415);
  }
  return null;
}

/**
 * Checks whether a configured session secret meets minimum safety requirements.
 */
export function hasValidSessionSecret(env) {
  return typeof env?.SESSION_SECRET === 'string' && env.SESSION_SECRET.length >= MIN_SECRET_LENGTH;
}

/**
 * Performs a constant-time password comparison using HMAC-SHA256 with a random
 * per-call key so neither password length nor prefix matches are leaked.
 */
export async function verifyPassword(inputPassword, expectedPassword) {
  if (
    typeof inputPassword !== 'string' ||
    typeof expectedPassword !== 'string' ||
    inputPassword.length === 0 ||
    expectedPassword.length === 0
  ) {
    return false;
  }

  const ephemeralKey = new Uint8Array(32);
  crypto.getRandomValues(ephemeralKey);

  const [inputDigest, expectedDigest] = await Promise.all([
    hmacSha256(ephemeralKey, inputPassword),
    hmacSha256(ephemeralKey, expectedPassword),
  ]);

  return timingSafeEqualBytes(inputDigest, expectedDigest);
}

/**
 * Extracts a named cookie value from a Cookie header safely.
 */
function getCookieValue(request, cookieName) {
  const cookieHeader = request?.headers?.get('Cookie');
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return null;
  }

  const parts = cookieHeader.split(';');
  for (let i = 0; i < parts.length; i += 1) {
    const segment = parts[i].trim();
    if (!segment) {
      continue;
    }
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = segment.slice(0, eqIndex).trim();
    if (name === cookieName) {
      return segment.slice(eqIndex + 1).trim();
    }
  }
  return null;
}

/**
 * Verifies the signed session cookie on an incoming request.
 */
export async function verifySession(request, env) {
  if (!hasValidSessionSecret(env)) {
    return false;
  }

  const token = getCookieValue(request, SESSION_COOKIE_NAME);
  if (!token) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return false;
  }

  const [payloadB64, signatureB64] = parts;
  const providedSigBytes = base64UrlDecode(signatureB64);
  if (!providedSigBytes || providedSigBytes.length !== 32) {
    return false;
  }

  try {
    const secretBytes = textEncoder.encode(env.SESSION_SECRET);
    const expectedSigBytes = await hmacSha256(secretBytes, payloadB64);
    if (!timingSafeEqualBytes(providedSigBytes, expectedSigBytes)) {
      return false;
    }

    const payloadBytes = base64UrlDecode(payloadB64);
    if (!payloadBytes) {
      return false;
    }

    const payload = JSON.parse(textDecoder.decode(payloadBytes));
    if (!payload || typeof payload !== 'object') {
      return false;
    }

    const now = Math.floor(Date.now() / 1000);
    if (
      !Number.isInteger(payload.iat) ||
      !Number.isInteger(payload.exp) ||
      typeof payload.nonce !== 'string' ||
      payload.nonce.length === 0 ||
      payload.iat > now + 60 ||
      payload.exp <= now ||
      payload.iat > payload.exp ||
      payload.exp - payload.iat > SESSION_TTL_SECONDS
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Guards an API route. Returns null when authenticated, or a 401 JSON Response otherwise.
 */
export async function requireAuth(request, env) {
  if (await verifySession(request, env)) {
    return null;
  }
  return jsonResponse({ error: 'Unauthorized' }, 401);
}

/**
 * Creates a signed Set-Cookie header value valid for 24 hours.
 */
export async function createSessionCookie(env) {
  if (!hasValidSessionSecret(env)) {
    throw new Error('SESSION_SECRET is missing or too short.');
  }

  const now = Math.floor(Date.now() / 1000);
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);

  const payload = {
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    nonce: base64UrlEncode(nonceBytes),
  };

  const payloadB64 = base64UrlEncode(textEncoder.encode(JSON.stringify(payload)));
  const secretBytes = textEncoder.encode(env.SESSION_SECRET);
  const sigBytes = await hmacSha256(secretBytes, payloadB64);
  const sigB64 = base64UrlEncode(sigBytes);

  return `${SESSION_COOKIE_NAME}=${payloadB64}.${sigB64}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}`;
}

/**
 * Returns a Set-Cookie header value that immediately expires the session cookie.
 */
export function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

/**
 * Resolves the client IP address from the trusted Cloudflare edge header only.
 * Falls back to 'local' during local development when CF-Connecting-IP is absent.
 */
function getClientIp(request) {
  const cfIp = request?.headers?.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim().length > 0) {
    return cfIp.trim();
  }

  return 'local';
}

/**
 * Computes a lowercase hex SHA-256 hash of the client IP address.
 */
async function computeIpKey(request) {
  const ip = getClientIp(request);
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(ip));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Checks whether the requesting IP is currently locked out from logging in.
 * Fails closed when the database binding is unavailable or errors out.
 */
export async function checkRateLimit(request, env) {
  const ipKey = await computeIpKey(request);
  if (!env?.DB) {
    return {
      allowed: false,
      unavailable: true,
      retryAfter: RATE_LIMIT_UNAVAILABLE_RETRY_SECONDS,
      ipKey,
    };
  }

  try {
    const row = await env.DB.prepare(
      'SELECT attempts, window_start, locked_until FROM login_attempts WHERE ip_key = ?'
    )
      .bind(ipKey)
      .first();

    const now = Math.floor(Date.now() / 1000);
    if (row && Number(row.locked_until) > now) {
      return {
        allowed: false,
        retryAfter: Number(row.locked_until) - now,
        ipKey,
      };
    }

    return { allowed: true, retryAfter: 0, ipKey };
  } catch (err) {
    console.error('Rate limit check failed:', err);
    return {
      allowed: false,
      unavailable: true,
      retryAfter: RATE_LIMIT_UNAVAILABLE_RETRY_SECONDS,
      ipKey,
    };
  }
}

/**
 * Atomically records a failed login attempt for the given hashed IP and applies
 * a lockout once the attempt threshold is reached within the rolling window.
 */
export async function recordFailedLogin(env, ipKey) {
  if (!env?.DB || typeof ipKey !== 'string' || ipKey.length === 0) {
    return;
  }

  try {
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare(
      `INSERT INTO login_attempts (ip_key, attempts, window_start, locked_until)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(ip_key) DO UPDATE SET
         attempts = CASE
           WHEN (excluded.window_start - login_attempts.window_start) >= ?
             OR (login_attempts.locked_until > 0 AND login_attempts.locked_until <= excluded.window_start)
           THEN 1
           ELSE login_attempts.attempts + 1
         END,
         window_start = CASE
           WHEN (excluded.window_start - login_attempts.window_start) >= ?
             OR (login_attempts.locked_until > 0 AND login_attempts.locked_until <= excluded.window_start)
           THEN excluded.window_start
           ELSE login_attempts.window_start
         END,
         locked_until = CASE
           WHEN (excluded.window_start - login_attempts.window_start) >= ?
             OR (login_attempts.locked_until > 0 AND login_attempts.locked_until <= excluded.window_start)
           THEN 0
           WHEN (login_attempts.attempts + 1) >= ?
           THEN excluded.window_start + ?
           ELSE login_attempts.locked_until
         END`
    )
      .bind(
        ipKey,
        now,
        RATE_LIMIT_WINDOW_SECONDS,
        RATE_LIMIT_WINDOW_SECONDS,
        RATE_LIMIT_WINDOW_SECONDS,
        RATE_LIMIT_MAX_ATTEMPTS,
        RATE_LIMIT_LOCK_SECONDS
      )
      .run();
  } catch (err) {
    console.error('Failed to record login attempt:', err);
  }
}

/**
 * Removes rate-limit tracking for an IP after a successful login.
 */
export async function clearLoginAttempts(env, ipKey) {
  if (!env?.DB || typeof ipKey !== 'string' || ipKey.length === 0) {
    return;
  }

  try {
    await env.DB.prepare('DELETE FROM login_attempts WHERE ip_key = ?')
      .bind(ipKey)
      .run();
  } catch (err) {
    console.error('Failed to clear login attempts:', err);
  }
}
