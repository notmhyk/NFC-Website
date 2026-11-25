// Admin CRUD endpoints for listing and creating clients:
// GET  /api/clients
// POST /api/clients

import {
  requireAuth,
  jsonResponse,
  verifySameOrigin,
  requireJsonContentType,
} from '../../../lib/auth.js';
import {
  RESERVED_SLUGS,
  validateClientInput,
  rowToClientDTO,
  serializeSocialsForDb,
} from '../../../lib/validation.js';

/**
 * Escapes LIKE wildcard characters so user search queries match literally.
 */
function escapeLikePattern(value) {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/**
 * Finds an available slug for an auto-generated base slug, appending -2..-99 on collision.
 */
async function resolveUniqueAutoSlug(db, baseSlug) {
  const shortestPrefix = baseSlug.slice(0, 77).replace(/-+$/g, '') || 'card';
  const likePattern = `${escapeLikePattern(shortestPrefix)}%`;

  const result = await db
    .prepare("SELECT slug FROM clients WHERE slug = ? OR slug LIKE ? ESCAPE '\\'")
    .bind(baseSlug, likePattern)
    .all();

  const existingSlugs = new Set((result?.results ?? []).map((r) => r.slug));

  if (!existingSlugs.has(baseSlug) && !RESERVED_SLUGS.has(baseSlug)) {
    return baseSlug;
  }

  for (let i = 2; i <= 99; i += 1) {
    const suffix = `-${i}`;
    const maxBaseLen = 80 - suffix.length;
    const trimmedBase = baseSlug.slice(0, maxBaseLen).replace(/-+$/g, '') || 'card';
    const candidate = `${trimmedBase}${suffix}`;
    if (!existingSlugs.has(candidate) && !RESERVED_SLUGS.has(candidate)) {
      return candidate;
    }
  }

  return null;
}

function isUniqueConstraintError(err) {
  return /unique constraint/i.test(String(err?.message || ''));
}

export async function onRequestGet(context) {
  const { request, env } = context;

  const authError = await requireAuth(request, env);
  if (authError) {
    return authError;
  }

  if (!env?.DB) {
    return jsonResponse({ error: 'Database is not configured.' }, 500);
  }

  try {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim();

    let result;
    if (q.length > 0) {
      const pattern = `%${escapeLikePattern(q.toLowerCase())}%`;
      result = await env.DB.prepare(
        `SELECT * FROM clients
         WHERE LOWER(full_name) LIKE ? ESCAPE '\\'
            OR LOWER(slug) LIKE ? ESCAPE '\\'
            OR LOWER(company) LIKE ? ESCAPE '\\'
            OR LOWER(title) LIKE ? ESCAPE '\\'
         ORDER BY updated_at DESC, id DESC`
      )
        .bind(pattern, pattern, pattern, pattern)
        .all();
    } else {
      result = await env.DB.prepare(
        'SELECT * FROM clients ORDER BY updated_at DESC, id DESC'
      ).all();
    }

    const rows = result?.results ?? [];
    return jsonResponse({ clients: rows.map(rowToClientDTO) }, 200);
  } catch (err) {
    console.error('Failed to list clients:', err);
    return jsonResponse({ error: 'Failed to load clients.' }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const authError = await requireAuth(request, env);
  if (authError) {
    return authError;
  }

  const originError = verifySameOrigin(request);
  if (originError) {
    return originError;
  }

  const contentTypeError = requireJsonContentType(request);
  if (contentTypeError) {
    return contentTypeError;
  }

  if (!env?.DB) {
    return jsonResponse({ error: 'Database is not configured.' }, 500);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const validation = validateClientInput(payload, { isPartial: false });
  if (!validation.ok) {
    return jsonResponse(
      { error: 'Validation failed', fields: validation.fields },
      400
    );
  }

  const data = validation.data;
  let slug = data.slug;

  try {
    if (validation.slugWasExplicit) {
      const existing = await env.DB.prepare('SELECT id FROM clients WHERE slug = ?')
        .bind(slug)
        .first();
      if (existing) {
        return jsonResponse(
          {
            error: 'Slug is already in use.',
            fields: { slug: 'This slug is already in use.' },
          },
          409
        );
      }
    } else {
      const uniqueSlug = await resolveUniqueAutoSlug(env.DB, slug);
      if (!uniqueSlug) {
        return jsonResponse(
          {
            error: 'Slug is already in use.',
            fields: {
              slug: 'Could not generate a unique slug. Please specify a custom slug.',
            },
          },
          409
        );
      }
      slug = uniqueSlug;
    }

    const insertResult = await env.DB.prepare(
      `INSERT INTO clients (
        slug, full_name, title, company, bio, photo,
        phones, emails, website, address, maps_url,
        socials, custom_links, theme, brand_color, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        slug,
        data.full_name,
        data.title,
        data.company,
        data.bio,
        data.photo,
        JSON.stringify(data.phones),
        JSON.stringify(data.emails),
        data.website,
        data.address,
        data.maps_url,
        serializeSocialsForDb(data.socials, data.extra_links),
        JSON.stringify(data.custom_links),
        data.theme,
        data.brand_color,
        data.is_active
      )
      .run();

    const lastRowId = insertResult?.meta?.last_row_id;
    let createdRow;
    if (Number.isInteger(lastRowId) && lastRowId > 0) {
      createdRow = await env.DB.prepare('SELECT * FROM clients WHERE id = ?')
        .bind(lastRowId)
        .first();
    } else {
      createdRow = await env.DB.prepare('SELECT * FROM clients WHERE slug = ?')
        .bind(slug)
        .first();
    }

    return jsonResponse({ client: rowToClientDTO(createdRow) }, 201);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return jsonResponse(
        {
          error: 'Slug is already in use.',
          fields: { slug: 'This slug is already in use.' },
        },
        409
      );
    }
    console.error('Failed to create client:', err);
    return jsonResponse({ error: 'Failed to create client.' }, 500);
  }
}
