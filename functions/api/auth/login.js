// POST /api/auth/login -- authenticates the admin password with D1 rate limiting.

import {
  checkRateLimit,
  clearLoginAttempts,
  createSessionCookie,
  hasValidSessionSecret,
  jsonResponse,
  recordFailedLogin,
  requireJsonContentType,
  verifyPassword,
  verifySameOrigin,
} from '../../../lib/auth.js';

const MAX_PASSWORD_LENGTH = 256;

export async function onRequestPost(context) {
  const { request, env } = context;

  const originError = verifySameOrigin(request);
  if (originError) {
    return originError;
  }

  const contentTypeError = requireJsonContentType(request);
  if (contentTypeError) {
    return contentTypeError;
  }

  const hasAdminPassword =
    typeof env?.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length > 0;

  if (!hasAdminPassword || !hasValidSessionSecret(env)) {
    return jsonResponse({ error: 'Server authentication is not configured.' }, 500);
  }

  const rateLimit = await checkRateLimit(request, env);
  if (rateLimit.unavailable) {
    return jsonResponse(
      { error: 'Authentication service is temporarily unavailable.' },
      503,
      { 'Retry-After': String(rateLimit.retryAfter || 60) }
    );
  }

  if (!rateLimit.allowed) {
    return jsonResponse(
      {
        error: 'Too many failed attempts. Try again later.',
        retryAfter: rateLimit.retryAfter,
      },
      429,
      { 'Retry-After': String(rateLimit.retryAfter) }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (!body || typeof body !== 'object' || typeof body.password !== 'string') {
    return jsonResponse({ error: 'Password is required.' }, 400);
  }

  if (body.password.length > MAX_PASSWORD_LENGTH) {
    return jsonResponse({ error: 'Invalid password format.' }, 400);
  }

  if (body.password.length === 0) {
    await recordFailedLogin(env, rateLimit.ipKey);
    return jsonResponse({ error: 'Invalid password.' }, 401);
  }

  const isValid = await verifyPassword(body.password, env.ADMIN_PASSWORD);
  if (!isValid) {
    await recordFailedLogin(env, rateLimit.ipKey);
    return jsonResponse({ error: 'Invalid password.' }, 401);
  }

  await clearLoginAttempts(env, rateLimit.ipKey);
  const sessionCookie = await createSessionCookie(env);

  return jsonResponse({ ok: true }, 200, { 'Set-Cookie': sessionCookie });
}
