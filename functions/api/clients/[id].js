// Admin CRUD endpoints for a single client by numeric ID:
// GET    /api/clients/:id
// PUT    /api/clients/:id
// PATCH  /api/clients/:id
// DELETE /api/clients/:id

import {
  requireAuth,
  jsonResponse,
  verifySameOrigin,
  requireJsonContentType,
} from '../../../lib/auth.js';
import {
  validateClientInput,
  rowToClientDTO,
  serializeSocialsForDb,
} from '../../../lib/validation.js';

/**
 * Strictly parses a route parameter as a positive base-10 integer.
 */
function parseClientId(rawId) {
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) {
    return null;
  }
  const parsed = Number.parseInt(rawId, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function isUniqueConstraintError(err) {
  return /unique constraint/i.test(String(err?.message || ''));
}

export async function onRequestGet(context) {
  const { request, env, params } = context;

  const authError = await requireAuth(request, env);
  if (authError) {
    return authError;
  }

  if (!env?.DB) {
    return jsonResponse({ error: 'Database is not configured.' }, 500);
  }

  const id = parseClientId(params?.id);
  if (id === null) {
    return jsonResponse({ error: 'Invalid client ID.' }, 400);
  }

  try {
    const row = await env.DB.prepare('SELECT * FROM clients WHERE id = ?')
      .bind(id)
      .first();

    if (!row) {
      return jsonResponse({ error: 'Client not found.' }, 404);
    }

    return jsonResponse({ client: rowToClientDTO(row) }, 200);
  } catch (err) {
    console.error('Failed to fetch client:', err);
    return jsonResponse({ error: 'Failed to load client.' }, 500);
  }
}

export async function onRequestPut(context) {
  const { request, env, params } = context;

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

  const id = parseClientId(params?.id);
  if (id === null) {
    return jsonResponse({ error: 'Invalid client ID.' }, 400);
  }

  try {
    const existing = await env.DB.prepare('SELECT id FROM clients WHERE id = ?')
      .bind(id)
      .first();
    if (!existing) {
      return jsonResponse({ error: 'Client not found.' }, 404);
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

    const slugConflict = await env.DB.prepare(
      'SELECT id FROM clients WHERE slug = ? AND id != ?'
    )
      .bind(data.slug, id)
      .first();
    if (slugConflict) {
      return jsonResponse(
        {
          error: 'Slug is already in use.',
          fields: { slug: 'This slug is already in use.' },
        },
        409
      );
    }

    await env.DB.prepare(
      `UPDATE clients
       SET slug = ?,
           full_name = ?,
           title = ?,
           company = ?,
           bio = ?,
           photo = ?,
           phones = ?,
           emails = ?,
           website = ?,
           address = ?,
           maps_url = ?,
           socials = ?,
           custom_links = ?,
           theme = ?,
           brand_color = ?,
           is_active = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(
        data.slug,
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
        data.is_active,
        id
      )
      .run();

    const updatedRow = await env.DB.prepare('SELECT * FROM clients WHERE id = ?')
      .bind(id)
      .first();

    return jsonResponse({ client: rowToClientDTO(updatedRow) }, 200);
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
    console.error('Failed to update client:', err);
    return jsonResponse({ error: 'Failed to update client.' }, 500);
  }
}

export async function onRequestPatch(context) {
  const { request, env, params } = context;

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

  const id = parseClientId(params?.id);
  if (id === null) {
    return jsonResponse({ error: 'Invalid client ID.' }, 400);
  }

  try {
    const existing = await env.DB.prepare('SELECT id FROM clients WHERE id = ?')
      .bind(id)
      .first();
    if (!existing) {
      return jsonResponse({ error: 'Client not found.' }, 404);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      !Object.prototype.hasOwnProperty.call(payload, 'is_active')
    ) {
      return jsonResponse(
        {
          error: 'Validation failed',
          fields: { is_active: 'Active status (is_active) is required.' },
        },
        400
      );
    }

    const rawActive = payload.is_active;
    let activeInt;
    if (rawActive === true || rawActive === 1) {
      activeInt = 1;
    } else if (rawActive === false || rawActive === 0) {
      activeInt = 0;
    } else {
      return jsonResponse(
        {
          error: 'Validation failed',
          fields: { is_active: 'Active status must be a boolean or 0/1.' },
        },
        400
      );
    }

    await env.DB.prepare(
      "UPDATE clients SET is_active = ?, updated_at = datetime('now') WHERE id = ?"
    )
      .bind(activeInt, id)
      .run();

    const updatedRow = await env.DB.prepare('SELECT * FROM clients WHERE id = ?')
      .bind(id)
      .first();

    return jsonResponse({ client: rowToClientDTO(updatedRow) }, 200);
  } catch (err) {
    console.error('Failed to patch client:', err);
    return jsonResponse({ error: 'Failed to update client status.' }, 500);
  }
}

export async function onRequestDelete(context) {
  const { request, env, params } = context;

  const authError = await requireAuth(request, env);
  if (authError) {
    return authError;
  }

  const originError = verifySameOrigin(request);
  if (originError) {
    return originError;
  }

  if (!env?.DB) {
    return jsonResponse({ error: 'Database is not configured.' }, 500);
  }

  const id = parseClientId(params?.id);
  if (id === null) {
    return jsonResponse({ error: 'Invalid client ID.' }, 400);
  }

  try {
    const result = await env.DB.prepare('DELETE FROM clients WHERE id = ?')
      .bind(id)
      .run();

    const changes = result?.meta?.changes ?? 0;
    if (changes === 0) {
      return jsonResponse({ error: 'Client not found.' }, 404);
    }

    return jsonResponse({ ok: true, id }, 200);
  } catch (err) {
    console.error('Failed to delete client:', err);
    return jsonResponse({ error: 'Failed to delete client.' }, 500);
  }
}
