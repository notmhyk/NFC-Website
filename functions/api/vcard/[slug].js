import { generateVCard } from '../../../lib/vcard.js';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MIN_SLUG_LENGTH = 2;
const MAX_SLUG_LENGTH = 80;

function plainTextResponse(body, status) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function safeParseJsonArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeParseJsonObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function onRequestGet(context) {
  const rawSlug = context.params && typeof context.params.slug === 'string'
    ? context.params.slug
    : '';

  if (
    !rawSlug ||
    rawSlug.length < MIN_SLUG_LENGTH ||
    rawSlug.length > MAX_SLUG_LENGTH ||
    !SLUG_REGEX.test(rawSlug)
  ) {
    return plainTextResponse('Not found', 404);
  }

  const db = context.env && context.env.DB;
  if (!db) {
    return plainTextResponse('Service unavailable', 500);
  }

  try {
    const row = await db
      .prepare('SELECT * FROM clients WHERE slug = ? AND is_active = 1 LIMIT 1')
      .bind(rawSlug)
      .first();

    if (!row) {
      return plainTextResponse('Not found', 404);
    }

    const client = {
      id: row.id,
      slug: row.slug,
      full_name: row.full_name ?? '',
      title: row.title ?? '',
      company: row.company ?? '',
      bio: row.bio ?? '',
      photo: row.photo ?? '',
      phones: safeParseJsonArray(row.phones),
      emails: safeParseJsonArray(row.emails),
      website: row.website ?? '',
      address: row.address ?? '',
      maps_url: row.maps_url ?? '',
      socials: safeParseJsonObject(row.socials),
      custom_links: safeParseJsonArray(row.custom_links),
      theme: row.theme ?? 'light',
      brand_color: row.brand_color ?? '#141414',
      is_active: row.is_active === 1,
      views: row.views ?? 0,
      created_at: row.created_at ?? '',
      updated_at: row.updated_at ?? '',
    };

    const vcard = generateVCard(client);

    return new Response(vcard, {
      status: 200,
      headers: {
        'Content-Type': 'text/vcard; charset=utf-8',
        'Content-Disposition': `attachment; filename="${rawSlug}.vcf"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return plainTextResponse('Internal server error', 500);
  }
}
