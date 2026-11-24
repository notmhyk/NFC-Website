// Root middleware protecting against case-variant /admin path bypasses.

export async function onRequest(context) {
  const { pathname } = new URL(context.request.url);

  if (/^\/admin(\/|$)/i.test(pathname) && !pathname.startsWith('/admin')) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: '/admin/login',
        'Cache-Control': 'no-store',
      },
    });
  }

  return context.next();
}
