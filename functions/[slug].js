import { RESERVED_SLUGS, rowToClientDTO } from '../lib/validation.js';
import { incrementClientViews } from '../lib/views.js';
import {
  renderPublicCardPage,
  renderNotFoundPage,
  renderUnavailablePage,
  renderErrorPage,
} from '../lib/card-template.js';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const HTML_SECURITY_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

function htmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: HTML_SECURITY_HEADERS,
  });
}

export async function onRequestGet(context) {
  const rawSlug = context.params && context.params.slug;
  if (typeof rawSlug !== 'string' || !rawSlug) {
    return htmlResponse(renderNotFoundPage(), 404);
  }

  if (RESERVED_SLUGS.has(rawSlug.toLowerCase()) || rawSlug.includes('.')) {
    return context.next();
  }

  if (rawSlug.length < 2 || rawSlug.length > 80 || !SLUG_RE.test(rawSlug)) {
    return htmlResponse(renderNotFoundPage(), 404);
  }

  if (!context.env || !context.env.DB) {
    return htmlResponse(renderErrorPage(), 500);
  }

  let row;
  try {
    row = await context.env.DB
      .prepare('SELECT * FROM clients WHERE slug = ? LIMIT 1')
      .bind(rawSlug)
      .first();
  } catch (_err) {
    return htmlResponse(renderErrorPage(), 500);
  }

  if (!row) {
    return htmlResponse(renderNotFoundPage(), 404);
  }

  if (Number(row.is_active) !== 1) {
    return htmlResponse(renderUnavailablePage(), 410);
  }

  context.waitUntil(incrementClientViews(context.env.DB, row.id));

  const client = rowToClientDTO(row);
  const pageUrl = `${new URL(context.request.url).origin}/${encodeURIComponent(client.slug)}`;
  const html = renderPublicCardPage(client, pageUrl);

  return htmlResponse(html, 200);
}
