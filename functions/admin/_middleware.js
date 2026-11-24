// Middleware protecting all /admin and /admin/* routes.

import { verifySession } from '../../lib/auth.js';

/**
 * Applies security and no-cache headers to every admin response.
 */
function withAdminSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Cache-Control', 'no-store');
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function redirectResponse(location) {
  return withAdminSecurityHeaders(
    new Response(null, {
      status: 302,
      headers: { Location: location },
    })
  );
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const { pathname } = new URL(request.url);
  const authenticated = await verifySession(request, env);

  const isLoginRoute =
    pathname === '/admin/login' ||
    pathname === '/admin/login/' ||
    pathname === '/admin/login.html';

  if (isLoginRoute) {
    if (authenticated) {
      return redirectResponse('/admin/');
    }
    const response = await next();
    return withAdminSecurityHeaders(response);
  }

  if (!authenticated) {
    return redirectResponse('/admin/login');
  }

  const response = await next();
  return withAdminSecurityHeaders(response);
}
