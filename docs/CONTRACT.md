# NFC Digital Card Generator -- Shared Contract

This document is the single source of truth for all agents working on this project. Every file path, database column, API contract, CSS variable, HTML class name, and icon name must match this specification exactly.

---

## 1. Architecture and Folder Structure

- **Platform**: Cloudflare Pages + Cloudflare Pages Functions + Cloudflare D1 (SQLite)
- **Frontend**: Plain HTML, CSS, and vanilla JavaScript. No frameworks, no build step.
- **Photos**: Stored directly in D1 as compressed base64 JPEG data URLs (`data:image/jpeg;base64,...`), resized client-side to max 400x400 at JPEG quality 0.8. No R2.
- **Shared server modules**: Placed in `/lib/` (outside `/functions/` so Wrangler never mounts helpers as HTTP routes).

```text
/
  docs/
    CONTRACT.md
  functions/
    _middleware.js
    index.js
    [slug].js
    admin/
      _middleware.js
      index.js
      login.js
    api/
      auth/
        login.js
        logout.js
        me.js
      clients/
        index.js
        [id].js
      vcard/
        [slug].js
  lib/
    auth.js
    card-template.js
    icons.js
    theme.js
    validation.js
    vcard.js
    views.js
  public/
    _headers
    admin/
      index.html
      login.html
    css/
      admin.css
      card.css
      tokens.css
    icons/
      LICENSES.txt
      <23 svg files>
    js/
      admin-login.js
      admin.js
      card.js
      icons.js
      qr.js
  .dev.vars.example
  .gitignore
  README.md
  schema.sql
  seed.sql
  wrangler.toml
```

---

## 2. File Ownership Matrix

Each file has exactly one owner. Do not edit files outside your assignment.

| Agent | Owned Files |
| --- | --- |
| Coordinator | `docs/CONTRACT.md` |
| DB Agent | `schema.sql`, `seed.sql`, `wrangler.toml`, `.gitignore`, `.dev.vars.example` |
| Icon Agent | `public/icons/*.svg`, `public/icons/LICENSES.txt`, `lib/icons.js`, `public/js/icons.js` |
| Public Page Agent | `lib/theme.js`, `lib/card-template.js`, `functions/[slug].js`, `functions/index.js`, `public/_headers`, `public/css/tokens.css`, `public/css/card.css`, `public/js/qr.js`, `public/js/card.js` |
| vCard Agent | `lib/vcard.js`, `functions/api/vcard/[slug].js` |
| Auth Agent | `lib/auth.js`, `functions/_middleware.js`, `functions/admin/_middleware.js`, `functions/admin/index.js`, `functions/admin/login.js`, `functions/api/auth/login.js`, `functions/api/auth/logout.js`, `functions/api/auth/me.js` |
| Admin API Agent | `lib/validation.js`, `lib/views.js`, `functions/api/clients/index.js`, `functions/api/clients/[id].js` |
| Admin UI Agent | `public/admin/login.html`, `public/admin/index.html`, `public/css/admin.css`, `public/js/admin-login.js`, `public/js/admin.js` |
| Docs Agent | `README.md` |

---

## 3. Environment Bindings (`wrangler.toml` and Secrets)

- **D1 binding name**: `DB`
- **Database name**: `nfc-cards-db`
- **Pages build output directory**: `public`
- **Secrets** (never committed, documented in `.dev.vars.example`):
  - `ADMIN_PASSWORD`: plain text password used to log into `/admin`
  - `SESSION_SECRET`: random 32+ character string used as HMAC-SHA256 key for session cookies

---

## 4. Database Schema (Cloudflare D1 / SQLite)

### Table `clients`

| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` |
| `slug` | `TEXT` | `NOT NULL UNIQUE` (lowercase `a-z`, `0-9`, `-`, 2-80 chars) |
| `full_name` | `TEXT` | `NOT NULL` |
| `title` | `TEXT` | `NOT NULL DEFAULT ''` |
| `company` | `TEXT` | `NOT NULL DEFAULT ''` |
| `bio` | `TEXT` | `NOT NULL DEFAULT ''` |
| `photo` | `TEXT` | `NOT NULL DEFAULT ''` (base64 data URL `data:image/jpeg;base64,...`) |
| `phones` | `TEXT` | `NOT NULL DEFAULT '[]'` (JSON array of `{ "label": string, "number": string }`) |
| `emails` | `TEXT` | `NOT NULL DEFAULT '[]'` (JSON array of `{ "label": string, "address": string }`) |
| `website` | `TEXT` | `NOT NULL DEFAULT ''` |
| `address` | `TEXT` | `NOT NULL DEFAULT ''` |
| `maps_url` | `TEXT` | `NOT NULL DEFAULT ''` |
| `socials` | `TEXT` | `NOT NULL DEFAULT '{}'` (JSON object, keys listed below) |
| `custom_links` | `TEXT` | `NOT NULL DEFAULT '[]'` (JSON array, max 3 items of `{ "label": string, "url": string }`) |
| `theme` | `TEXT` | `NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'color'))` |
| `brand_color` | `TEXT` | `NOT NULL DEFAULT '#141414'` (`#RRGGBB`) |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))` |
| `views` | `INTEGER` | `NOT NULL DEFAULT 0` |
| `created_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` |
| `updated_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` |

### Table `login_attempts` (Rate Limiting)

| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `ip_key` | `TEXT` | `PRIMARY KEY` (hex SHA-256 hash of client IP) |
| `attempts` | `INTEGER` | `NOT NULL DEFAULT 0` |
| `window_start` | `INTEGER` | `NOT NULL` (Unix timestamp in seconds) |
| `locked_until` | `INTEGER` | `NOT NULL DEFAULT 0` (Unix timestamp in seconds) |

### JSON Field Shapes

- `phones`: `[{ "label": "Mobile", "number": "+63 917 555 0142" }]` (max 5 items)
- `emails`: `[{ "label": "Work", "address": "name@company.com" }]` (max 5 items)
- `socials`: Object with optional string keys (empty strings omitted or `""`):
  - `linkedin`: full `https://` URL
  - `facebook`: full `https://` URL
  - `instagram`: full `https://` URL
  - `tiktok`: full `https://` URL
  - `x`: full `https://` URL
  - `youtube`: full `https://` URL
  - `whatsapp`: phone number (e.g. `+639175550142`) or `https://wa.me/...` URL
  - `messenger`: username (e.g. `john.magdangal`) or `https://m.me/...` URL
- `custom_links`: `[{ "label": "Portfolio", "url": "https://example.com" }]` (max 3 items)

### ClientDTO (API JSON Representation)

In all Admin API responses, JSON string columns from D1 are parsed into native JS arrays/objects, and `is_active` is returned as boolean `true`/`false`:

```json
{
  "id": 1,
  "slug": "john-magdangal",
  "full_name": "John Magdangal",
  "title": "Operations Director",
  "company": "Northgate Logistics",
  "bio": "Helping retail teams move freight faster across Luzon.",
  "photo": "data:image/jpeg;base64,...",
  "phones": [{ "label": "Mobile", "number": "+63 917 555 0142" }],
  "emails": [{ "label": "Work", "address": "john@northgatelogistics.ph" }],
  "website": "https://northgatelogistics.ph",
  "address": "Makati City, Metro Manila, Philippines",
  "maps_url": "https://maps.google.com/?q=Makati+City",
  "socials": {
    "linkedin": "https://linkedin.com/in/johnmagdangal",
    "facebook": "",
    "instagram": "",
    "tiktok": "",
    "x": "",
    "youtube": "",
    "whatsapp": "+639175550142",
    "messenger": "john.magdangal"
  },
  "custom_links": [
    { "label": "Book a Call", "url": "https://cal.com/john-magdangal" }
  ],
  "theme": "light",
  "brand_color": "#141414",
  "is_active": true,
  "views": 0,
  "created_at": "2026-11-24 12:00:00",
  "updated_at": "2026-11-24 12:00:00"
}
```

---

## 5. Reserved Slugs

The following slugs cannot be assigned to clients and are skipped/handled by static or dedicated routes:

`admin`, `api`, `css`, `js`, `icons`, `fonts`, `login`, `logout`, `vcard`, `health`, `robots.txt`, `favicon.ico`, `sitemap.xml`

---

## 6. API Routes and Contracts

### 6.1 Auth Routes

- **`POST /api/auth/login`**
  - Request: `{ "password": "string" }`
  - Rate limit: max 5 failed attempts per IP within 15 minutes (900s); locks IP for 15 minutes (`429`). Cleared on successful login.
  - Success `200`: `{ "ok": true }` + `Set-Cookie: nfc_session=<token>; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=86400`
  - Invalid password `401`: `{ "error": "Invalid password." }`
  - Rate limited `429`: `{ "error": "Too many failed attempts. Try again later.", "retryAfter": <seconds> }`
  - Missing config `500`: `{ "error": "Server authentication is not configured." }`

- **`POST /api/auth/logout`**
  - Success `200`: `{ "ok": true }` + clears `nfc_session` cookie (`Max-Age=0`).

- **`GET /api/auth/me`**
  - Success `200`: `{ "authenticated": true }`
  - Unauthenticated `401`: `{ "authenticated": false }`

### 6.2 Admin Client CRUD Routes (All require valid `nfc_session` cookie)

Unauthenticated requests to any `/api/clients*` endpoint return `401 { "error": "Unauthorized" }`.

- **`GET /api/clients`**
  - Optional query parameter: `?q=<search>` (case-insensitive substring search over `full_name`, `slug`, `company`, `title`).
  - Success `200`: `{ "clients": [ ClientDTO, ... ] }` (ordered by `updated_at DESC, id DESC`).

- **`POST /api/clients`**
  - Request body: Client input fields (`full_name` required; `slug` optional -- auto-generated from `full_name` if omitted).
  - Success `201`: `{ "client": ClientDTO }`
  - Validation error `400`: `{ "error": "Validation failed", "fields": { "<field>": "<message>" } }`
  - Duplicate explicit slug `409`: `{ "error": "Slug is already in use.", "fields": { "slug": "This slug is already in use." } }`

- **`GET /api/clients/:id`**
  - Success `200`: `{ "client": ClientDTO }`
  - Not found `404`: `{ "error": "Client not found." }`

- **`PUT /api/clients/:id`**
  - Request body: Full client input fields.
  - Success `200`: `{ "client": ClientDTO }`
  - Errors: `400`, `404`, `409`.

- **`PATCH /api/clients/:id`**
  - Request body: `{ "is_active": true | false }` (boolean or `0`/`1`).
  - Success `200`: `{ "client": ClientDTO }`
  - Errors: `400`, `404`.

- **`DELETE /api/clients/:id`**
  - Success `200`: `{ "ok": true, "id": <number> }`
  - Not found `404`: `{ "error": "Client not found." }`

### 6.3 Public Routes

- **`GET /:slug`**
  - Active client: `200 text/html; charset=utf-8` (increments `views` via `context.waitUntil(incrementClientViews(env.DB, row.id))`).
  - Disabled client (`is_active = 0`): `410 text/html; charset=utf-8` ("Card unavailable").
  - Unknown slug: `404 text/html; charset=utf-8` ("Card not found").

- **`GET /api/vcard/:slug`**
  - Active client: `200 text/vcard; charset=utf-8` with `Content-Disposition: attachment; filename="<slug>.vcf"` and `Cache-Control: no-store`.
  - Inactive or unknown slug: `404 text/plain; charset=utf-8`.

- **`GET /admin` and `/admin/*`**
  - Protected by `functions/admin/_middleware.js`.
  - Unauthenticated requests to `/admin` or `/admin/index.html` redirect `302` to `/admin/login`.
  - Authenticated requests to `/admin/login` redirect `302` to `/admin/`.

---

## 7. Shared Module Exports (`/lib/*`)

### `lib/auth.js` (Auth Agent)
- `SESSION_COOKIE_NAME = 'nfc_session'`
- `hasValidSessionSecret(env)` -> `boolean` (verifies `SESSION_SECRET` is string of length >= 32)
- `verifySameOrigin(request)` -> `Response | null` (validates `Origin` / `Sec-Fetch-Site` on state-changing requests, returns `403` on mismatch)
- `requireJsonContentType(request)` -> `Response | null` (requires `application/json` Content-Type, returns `415` otherwise)
- `verifySession(request, env)` -> `Promise<boolean>`
- `requireAuth(request, env)` -> `Promise<Response | null>` (returns `401` JSON `Response` if unauthorized, `null` if authorized)
- `createSessionCookie(env)` -> `Promise<string>`
- `clearSessionCookie()` -> `string`
- `verifyPassword(inputPassword, expectedPassword)` -> `Promise<boolean>` (constant-time comparison)
- `checkRateLimit(request, env)` -> `Promise<{ allowed: boolean, unavailable?: boolean, retryAfter: number, ipKey: string }>` (fails closed when DB is unavailable)
- `recordFailedLogin(env, ipKey)` -> `Promise<void>` (single atomic SQLite upsert)
- `clearLoginAttempts(env, ipKey)` -> `Promise<void>`

### `lib/icons.js` (Icon Agent)
- `ICONS`: Object mapping each of the 23 icon names to its cleaned inline SVG string (no `width`/`height` attributes, `viewBox` preserved, `aria-hidden="true"`, `currentColor` fill/stroke).
- `renderIcon(name, className = 'icon')` -> `string` (returns inline `<svg ...>` with given class, or `''` if unknown).

### `public/js/icons.js` (Icon Agent)
- Sets `window.ICONS` (same 23 cleaned SVG strings) and `window.renderIcon(name, className = 'icon')`.

### `lib/validation.js` (Admin API Agent)
- `RESERVED_SLUGS`: `Set<string>`
- `slugify(text)` -> `string` (lowercase, ASCII alphanumeric + single hyphens, trimmed)
- `validateClientInput(payload, { isPartial = false } = {})` -> `{ ok: boolean, data?: object, fields?: Record<string, string> }`
- `rowToClientDTO(row)` -> `ClientDTO`
- `sanitizePhoneHref(phone)` -> `string` (returns `tel:...` safe digits + leading `+`)
- `buildWhatsAppUrl(value)` -> `string` (returns `https://wa.me/<digits>` or validated `https://wa.me/...` URL, or `''`)
- `buildMessengerUrl(value)` -> `string` (returns `https://m.me/<username>` or validated `https://m.me/...` URL, or `''`)

### `lib/views.js` (Admin API Agent)
- `incrementClientViews(db, clientId)` -> `Promise<void>` (parameterized `UPDATE clients SET views = views + 1 WHERE id = ?`)

### `lib/theme.js` (Public Page Agent)
- `getColorThemeVars(hexColor)` -> `{ bg, surface, surfaceSubtle, text, textMuted, border, accent, accentText, accentHover }` (computes accessible ink/contrast from WCAG luminance)
- `buildThemeStyleAttr(theme, brandColor)` -> `string` (returns inline CSS variable declarations when `theme === 'color'`, else `''`)

### `lib/vcard.js` (vCard Agent)
- `generateVCard(clientDTO)` -> `string` (valid RFC 2426 vCard 3.0 with CRLF line endings, 75-octet folding, escaped fields, and embedded base64 JPEG `PHOTO` if present)

### `lib/card-template.js` (Public Page Agent)
- `escapeHtml(str)` -> `string`
- `renderPublicCardPage(clientDTO, pageUrl)` -> `string` (complete HTML5 document)
- `renderNotFoundPage()` -> `string` (404 HTML5 document)
- `renderUnavailablePage()` -> `string` (410 HTML5 document)

---

## 8. Icon Manifest (23 Downloaded SVGs)

All files saved in `/public/icons/<name>.svg`. No hand-drawn SVGs, no emojis anywhere.
Remove `width` and `height` attributes; preserve `viewBox`; use `currentColor`.

### Brand Icons (from `simple-icons`, CC0-1.0) -- use `fill="currentColor"`
1. `linkedin.svg`
2. `facebook.svg`
3. `instagram.svg`
4. `tiktok.svg`
5. `x.svg`
6. `youtube.svg`
7. `whatsapp.svg`
8. `messenger.svg`

### UI Icons (from `lucide-static`, ISC) -- use `stroke="currentColor" fill="none"`
9. `phone.svg` (`phone`)
10. `message.svg` (`message-square`)
11. `mail.svg` (`mail`)
12. `globe.svg` (`globe`)
13. `map-pin.svg` (`map-pin`)
14. `download.svg` (`download`)
15. `copy.svg` (`copy`)
16. `search.svg` (`search`)
17. `edit.svg` (`pencil`)
18. `trash.svg` (`trash-2`)
19. `eye.svg` (`eye`)
20. `link.svg` (`link`)
21. `qr-code.svg` (`qr-code`)
22. `plus.svg` (`plus`)
23. `logout.svg` (`log-out`)

License attribution file: `/public/icons/LICENSES.txt`.

---

## 9. CSS Variables and Design System (`public/css/tokens.css`)

Strict rules:
- Flat solid colors only. Zero gradients, zero drop shadows, zero glassmorphism/blur, zero neon, zero emojis.
- Single system sans-serif font stack.
- 8px spacing scale, thin 1px solid borders, small border radius (4px-8px), min 48px tap targets for interactive buttons.

### Required CSS Custom Properties
```css
:root {
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 16px;
  --space-4: 24px;
  --space-5: 32px;
  --space-6: 48px;
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;

  /* Light theme defaults */
  --bg: #FAFAFA;
  --surface: #FFFFFF;
  --surface-subtle: #F2F2F0;
  --text: #141414;
  --text-muted: #595959;
  --border: #E2E2DF;
  --accent: #141414;
  --accent-text: #FFFFFF;
  --accent-hover: #2E2E2E;
  --danger: #B42318;
  --danger-text: #FFFFFF;
  --success: #166534;
}

[data-theme="dark"] {
  --bg: #111111;
  --surface: #181818;
  --surface-subtle: #222222;
  --text: #F5F5F5;
  --text-muted: #A3A3A3;
  --border: #2C2C2C;
  --accent: #F5F5F5;
  --accent-text: #111111;
  --accent-hover: #DCDCDC;
}
```

For `[data-theme="color"]`, inline style overrides `--bg`, `--surface`, `--surface-subtle`, `--text`, `--text-muted`, `--border`, `--accent`, `--accent-text`, `--accent-hover` on the themed container (both `<html>` on the public page and `.nfc-card` inside Admin UI live preview).

---

## 10. Shared Card Markup Classes (`public/css/card.css`)

Both `lib/card-template.js` (public page) and `public/js/admin.js` (live preview) render the exact same card markup structure so styling is identical:

- `.nfc-card` -- main card container (sets `data-theme="light|dark|color"` and optional inline style vars)
- `.nfc-header` -- horizontal/stacked profile header (left-aligned)
- `.nfc-avatar` -- 72x72px (`border-radius: var(--radius-lg)`) photo or monogram fallback `.nfc-avatar-fallback`
- `.nfc-identity` -- wraps `.nfc-name`, `.nfc-role` (title + company), `.nfc-bio`
- `.nfc-save-btn` -- primary full-width solid button (`min-height: 48px`)
- `.nfc-quick-actions` -- responsive row/grid of quick action links (`.nfc-action-btn`, min 48px height, 1px solid border)
- `.nfc-details` -- contact details list (phones, emails, website, address) with `.nfc-detail-row`, `.nfc-detail-label`, `.nfc-detail-value`
- `.nfc-socials` -- icon button grid (`.nfc-social-btn`, min 48x48px, 1px solid border) for LinkedIn, Facebook, Instagram, TikTok, X, YouTube, Website
- `.nfc-custom-links` -- stacked list of custom links (`.nfc-custom-link`, full width, min 48px, 1px solid border)
- `.nfc-utilities` -- optional Google Maps button + Show QR button (`.nfc-util-btn`, min 48px, 1px solid border)
- `.nfc-qr-dialog` -- flat solid overlay + panel (no blur, no shadow, 1px border) containing the client-side SVG QR code, URL text, Copy Link button, and Close button

---

## 11. Validation Limits (Enforced Server-Side and Client-Side)

- `full_name`: required, trimmed, 1-100 chars
- `slug`: 2-80 chars, regex `^[a-z0-9]+(?:-[a-z0-9]+)*$`, not in `RESERVED_SLUGS`
- `title`: optional, max 100 chars
- `company`: optional, max 100 chars
- `bio`: optional, max 280 chars
- `photo`: optional, if non-empty must match `^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$` and total string length <= 250000 chars
- `phones`: max 5 items; each `label` max 30 chars, `number` 3-30 chars matching `^[+0-9()\-\s.]+$`
- `emails`: max 5 items; each `label` max 30 chars, `address` valid email max 120 chars
- `website`: optional, max 300 chars, must use `http://` or `https://`
- `address`: optional, max 240 chars
- `maps_url`: optional, max 500 chars, must use `http://` or `https://`
- `socials`: optional keys only from allowed 8 keys; URL socials (`linkedin`, `facebook`, `instagram`, `tiktok`, `x`, `youtube`) must use `http://` or `https://`, max 300 chars; `whatsapp` max 100 chars (phone or `https://wa.me/...`); `messenger` max 100 chars (username or `https://m.me/...`)
- `custom_links`: max 3 items; each `label` required 1-60 chars, `url` required `http://` or `https://` max 300 chars
- `theme`: `'light' | 'dark' | 'color'`
- `brand_color`: regex `^#[0-9a-fA-F]{6}$`
- `is_active`: boolean or `0`/`1`
