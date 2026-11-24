// POST /api/auth/logout -- clears the admin session cookie.

import {
  clearSessionCookie,
  jsonResponse,
  verifySameOrigin,
} from '../../../lib/auth.js';

export async function onRequestPost(context) {
  const originError = verifySameOrigin(context.request);
  if (originError) {
    return originError;
  }

  return jsonResponse({ ok: true }, 200, {
    'Set-Cookie': clearSessionCookie(),
  });
}
