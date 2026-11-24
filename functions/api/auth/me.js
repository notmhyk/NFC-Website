// GET /api/auth/me -- reports whether the current request has a valid session.

import { jsonResponse, verifySession } from '../../../lib/auth.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const authenticated = await verifySession(request, env);

  if (!authenticated) {
    return jsonResponse({ authenticated: false }, 401);
  }

  return jsonResponse({ authenticated: true }, 200);
}
