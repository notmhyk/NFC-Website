// GET /admin and GET /admin/ -- serves the static admin dashboard HTML page.

export async function onRequestGet(context) {
  const { request, env } = context;
  const assetUrl = new URL('/admin/index.html', request.url);
  const response = await env.ASSETS.fetch(assetUrl);

  // Handle Cloudflare Pages pretty-URL redirects internally against ASSETS.
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('Location');
    if (location) {
      return env.ASSETS.fetch(new URL(location, request.url));
    }
  }

  return response;
}
