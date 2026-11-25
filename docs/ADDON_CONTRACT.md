# NFC Digital Card Generator -- Platform Links Add-On Contract

This document specifies the additive architecture for expanding the NFC Digital Card Generator with 77 typed platform links across 8 categories (open links, copy-to-clipboard IDs, and scannable QR popups). It is an add-on contract built on top of `docs/CONTRACT.md`.

All agents implementing this add-on must follow this document strictly. Existing database tables, existing client records, existing public card HTML (for clients without extra links), existing vCard output (for clients without extra links), and the existing 23 SVG icons must remain unchanged.

---

## 1. Current System Summary (Exact Facts Observed)

### 1.1 Database and Link Storage (`schema.sql`, `seed.sql`, `wrangler.toml`)

- Cloudflare Pages + Pages Functions + Cloudflare D1 (`DB` binding, database name `nfc-cards-db`, `pages_build_output_dir = "public"`, no build step, plain HTML/CSS/JS).
- Table `clients` stores contact and link data across these columns:
  - `phones`: `TEXT NOT NULL DEFAULT '[]'` -- JSON array of `{ "label": string, "number": string }` (max 5).
  - `emails`: `TEXT NOT NULL DEFAULT '[]'` -- JSON array of `{ "label": string, "address": string }` (max 5).
  - `website`: `TEXT NOT NULL DEFAULT ''` -- single `http://` or `https://` URL (max 300 chars).
  - `address`: `TEXT NOT NULL DEFAULT ''` -- free-text address (max 240 chars).
  - `maps_url`: `TEXT NOT NULL DEFAULT ''` -- Google Maps `http://` or `https://` URL (max 500 chars).
  - `socials`: `TEXT NOT NULL DEFAULT '{}'` -- JSON object containing 8 string keys: `linkedin`, `facebook`, `instagram`, `tiktok`, `x`, `youtube`, `whatsapp`, `messenger`.
  - `custom_links`: `TEXT NOT NULL DEFAULT '[]'` -- JSON array of max 3 `{ "label": string, "url": string }` objects.
- `seed.sql` seeds two sample clients (`john-magdangal`, `claire-santos`) using the 8-key `socials` JSON object and `custom_links` array.

### 1.2 Public Card Rendering (`functions/[slug].js`, `lib/card-template.js`, `lib/theme.js`, `public/css/card.css`, `public/js/card.js`, `public/js/qr.js`)

- Route `GET /:slug` (`functions/[slug].js`) loads the row from D1, increments `views` via `context.waitUntil(incrementClientViews(env.DB, row.id))`, converts via `rowToClientDTO(row)`, and renders HTML via `renderPublicCardPage(client, pageUrl)`.
- Security headers on public card HTML (`functions/[slug].js`):
  - `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
  - Implications: no inline `<script>` tags and no inline `on*` event attributes; external `/js/*.js` with `defer` and `/css/*.css` are allowed; `data:image/*` data URLs are allowed in `<img>`.
- `public/_headers` sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` on `/*`, and `Content-Security-Policy: default-src 'none'; sandbox` on `/icons/*`.
- Theme system (`lib/theme.js`, `public/css/tokens.css`):
  - Three themes: `light`, `dark`, `color` (set via `data-theme="..."` on `<html>` and `<article class="nfc-card">`).
  - When `theme === 'color'`, `buildThemeStyleAttr(theme, brandColor)` writes inline CSS variable overrides (`--bg`, `--surface`, `--surface-subtle`, `--text`, `--text-muted`, `--border`, `--accent`, `--accent-text`, `--accent-hover`) derived from WCAG relative luminance.
- Public card section order inside `<article class="nfc-card">`:
  1. `<header class="nfc-header">` (`.nfc-avatar` / `.nfc-avatar-fallback`, `.nfc-identity`, `.nfc-name`, `.nfc-role`, `.nfc-bio`)
  2. `<a class="nfc-save-btn">` (Save Contact `.vcf` download)
  3. `<nav class="nfc-quick-actions">` (`.nfc-action-btn` for Call, Text, Email, WhatsApp, Messenger)
  4. `<section class="nfc-details">` (`.nfc-detail-row` for phones, emails, website, address)
  5. `<section class="nfc-socials">` (48x48 `.nfc-social-btn` icon buttons for LinkedIn, Facebook, Instagram, TikTok, X, YouTube, and Website `globe`)
  6. `<section class="nfc-custom-links">` (full-width stacked `.nfc-custom-link` rows, max 3)
  7. `<section class="nfc-utilities">` (`.nfc-util-btn` for Directions if `maps_url` is set, plus `QR Code` button `data-action="open-qr"`)
- Outside `<main class="nfc-page">`: `<div class="nfc-qr-dialog" id="qr-dialog" hidden role="dialog" aria-modal="true" aria-labelledby="qr-title">` driven by `public/js/card.js` and `public/js/qr.js` (`window.generateQrSvg(text, size)`).
- `public/js/qr.js` is a self-contained ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level M, Versions 1-12, up to ~290 UTF-8 bytes) already loaded via `<script src="/js/qr.js" defer></script>` on every public card page.

### 1.3 Admin UI Editing and Live Preview (`public/admin/index.html`, `public/js/admin.js`, `public/css/admin.css`, `functions/admin/_middleware.js`)

- Admin CSP (`functions/admin/_middleware.js`):
  - `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'`
  - External deferred scripts and `URL.createObjectURL(file)` canvas image resizing are supported.
- Editor sections in `#client-form` (`public/admin/index.html`):
  1. Profile (photo upload resized to 400x400 JPEG max 250,000 chars, full name, slug, job title, company, bio)
  2. Contact Details (repeatable phones max 5, repeatable emails max 5, website, address, maps_url)
  3. Social Links (2-column grid of `[data-social]` inputs for the 8 existing social platforms)
  4. Custom Links (repeatable `#custom-links-list`, max 3)
  5. Appearance (theme radio group + brand color picker/hex input)
- `public/js/admin.js` uses an IIFE with `populateForm(client)`, `readFormData()`, `renderLivePreview()`, `showFormErrors(summary, fieldsMap)`, `clearFormErrors()`, and `handleFormSubmit(event)`.
- Live preview (`#live-preview-root`) renders the exact `.nfc-card` markup from `public/css/card.css` and prevents navigation on click inside `#live-preview-root`.

### 1.4 Validation and Admin API (`lib/validation.js`, `functions/api/clients/index.js`, `functions/api/clients/[id].js`)

- `lib/validation.js` exports `RESERVED_SLUGS`, `ALLOWED_SOCIAL_KEYS`, `slugify`, `isValidHttpUrl`, `sanitizePhoneHref`, `buildWhatsAppUrl`, `buildMessengerUrl`, `validateClientInput`, and `rowToClientDTO`.
- `validateClientInput(payload, { isPartial = false })` strictly checks `payload.socials` against `ALLOWED_SOCIAL_KEY_SET` (the 8 keys) and rejects unknown keys with `fields.socials = 'Socials contains an unsupported platform key.'`.
- `POST /api/clients` (`functions/api/clients/index.js`) and `PUT /api/clients/:id` (`functions/api/clients/[id].js`) serialize `data.phones`, `data.emails`, `data.socials`, and `data.custom_links` with `JSON.stringify(...)` into D1.
- `rowToClientDTO(row)` parses JSON columns safely and builds `socials` with only the 8 `ALLOWED_SOCIAL_KEYS` string values.

### 1.5 vCard Generation (`lib/vcard.js`, `functions/api/vcard/[slug].js`)

- `lib/vcard.js` generates RFC 2426 vCard 3.0 output with CRLF endings, 75-octet UTF-8-safe folding (`foldVCardLine`), and escaped text fields (`escapeVCardText`).
- `URL:` line support already exists for `client.website` (lines 281-284):
  ```js
  const website = sanitizeSingleLine(safeClient.website);
  if (website && HTTP_URL_REGEX.test(website)) {
    lines.push(`URL:${website}`);
  }
  ```
- Important audit finding: `functions/api/vcard/[slug].js` builds the `client` object directly from the D1 `row` (parsing `socials` via `safeParseJsonObject(row.socials)`) rather than calling `rowToClientDTO(row)`. Therefore `lib/vcard.js` must read `extra_links` from `safeClient.extra_links` if present, OR fall back to `safeClient.socials._extra_links` if present, so `functions/api/vcard/[slug].js` needs zero edits and both callers work identically.
- Existing clients without extra links must receive 100% byte-identical `.vcf` output.

### 1.6 Existing Icons, CSS Tokens, and Code Naming Conventions

- **23 existing SVG icons in `public/icons/`** (NEVER modify or delete):
  - Brand icons (`simple-icons`, CC0-1.0, `fill="currentColor"`): `linkedin.svg`, `facebook.svg`, `instagram.svg`, `tiktok.svg`, `x.svg`, `youtube.svg`, `whatsapp.svg`, `messenger.svg`.
  - UI icons (`lucide-static`, ISC, `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`): `phone.svg`, `message.svg`, `mail.svg`, `globe.svg`, `map-pin.svg`, `download.svg`, `copy.svg`, `search.svg`, `edit.svg`, `trash.svg`, `eye.svg`, `link.svg`, `qr-code.svg`, `plus.svg`, `logout.svg`.
  - Attribution file: `public/icons/LICENSES.txt`.
  - Inline maps: `lib/icons.js` (ESM `export const ICONS`, `export function renderIcon`) and `public/js/icons.js` (IIFE setting `window.ICONS`, `window.renderIcon`).
- **CSS Custom Properties in `public/css/tokens.css`**:
  - Typography/layout: `--font-sans`, `--space-1` (4px), `--space-2` (8px), `--space-3` (16px), `--space-4` (24px), `--space-5` (32px), `--space-6` (48px), `--radius-sm` (4px), `--radius-md` (6px), `--radius-lg` (8px).
  - Theme colors: `--bg`, `--surface`, `--surface-subtle`, `--text`, `--text-muted`, `--border`, `--accent`, `--accent-text`, `--accent-hover`, `--danger`, `--danger-text`, `--success`.
- **Design & naming style**:
  - Flat editorial minimalism: solid colors only, 1px solid borders, 4px-8px radii, min 48px tap targets, zero gradients, zero shadows, zero blur, zero emojis.
  - Public CSS classes use `.nfc-*` prefix; Admin CSS classes use semantic names (`.form-section`, `.repeatable-*`, `.btn-*`, `.input`).
  - Server files in `/lib/` use ES modules (`export const`, `export function`, camelCase functions, `UPPER_SNAKE_CASE` constants); browser files in `/public/js/` use strict-mode IIFEs attaching globals on `window`.
  - Icon filenames and `ICONS` keys use lowercase kebab-case (e.g. `map-pin`, `qr-code`).

---

## 2. Additive Storage Design (ZERO Schema Changes)

### 2.1 Zero-Migration Persistence in `clients.socials`

- **ZERO changes** to `schema.sql`, `seed.sql`, existing columns, existing `socials` keys, or existing `custom_links`.
- New typed platform entries are stored inside the existing `clients.socials` JSON column under a single reserved array key: `_extra_links`.
- **Conditional write rule (zero-diff for existing clients)**:
  - When a client has 0 extra links (`extra_links.length === 0`), `_extra_links` MUST BE OMITTED from the JSON written to `clients.socials`. The stored JSON remains the exact 8-key object (`linkedin`, `facebook`, `instagram`, `tiktok`, `x`, `youtube`, `whatsapp`, `messenger`).
  - When a client has 1 or more extra links, `serializeSocialsForDb(socials, extraLinks)` writes the 8 string keys plus `"_extra_links": [ ... ]`.
  - Inside each stored `_extra_links` item, store `{ "type": string, "value": string, "label": string }` and include `"qr_image": string` only when non-empty (to keep JSON compact in D1).

### 2.2 API and `ClientDTO` Representation

- In `ClientDTO` (returned by `rowToClientDTO(row)` and all Admin API `GET`/`POST`/`PUT`/`PATCH` client responses):
  - `client.socials` MUST continue to contain ONLY the exact 8 existing string keys (`linkedin`, `facebook`, `instagram`, `tiktok`, `x`, `youtube`, `whatsapp`, `messenger`). Never leak `_extra_links` inside `client.socials`.
  - `client.extra_links` is exposed as a top-level array (default `[]`). Each normalized item has all four string properties:
    ```json
    {
      "type": "gcash",
      "value": "09175550142",
      "label": "GCash Payment",
      "qr_image": "data:image/jpeg;base64,..."
    }
    ```
- On `POST /api/clients` and `PUT /api/clients/:id`:
  - Callers submit `extra_links` as a top-level array field (optional; defaults to `[]` if omitted).
  - Submitting `_extra_links` directly inside `payload.socials` continues to be rejected as an unsupported social key by `validateClientInput`.

---

## 3. Exact Platform Deduplication and Complete New Platform Catalog

### 3.1 Existing Platforms -- SKIPPED (Never Duplicated, Never Altered)

These 11 platforms/link types already exist in the application and MUST NOT be added to `extra_links`:

| Requested Platform | Existing Location | Action |
| --- | --- | --- |
| WhatsApp | `clients.socials.whatsapp` | SKIP (already exists) |
| Messenger | `clients.socials.messenger` | SKIP (already exists) |
| Facebook | `clients.socials.facebook` | SKIP (already exists) |
| Instagram | `clients.socials.instagram` | SKIP (already exists) |
| TikTok | `clients.socials.tiktok` | SKIP (already exists) |
| X (Twitter) | `clients.socials.x` | SKIP (already exists) |
| LinkedIn | `clients.socials.linkedin` | SKIP (already exists) |
| YouTube | `clients.socials.youtube` | SKIP (already exists) |
| Company website | `clients.website` | SKIP (already exists) |
| Google Maps | `clients.maps_url` | SKIP (already exists) |
| Generic custom link | `clients.custom_links` | SKIP (already exists) |

### 3.2 Behavior Modes

Every platform in `lib/platforms.js` and `public/js/platforms.js` has one of four exact `behavior` values:

- `'open'`: Opens a validated URL (`https:`, `http:`, `viber:`, or `skype:`). Requires non-empty `value`. Ignores `qr_image` (must be empty).
- `'copy'`: Displays a tap-to-copy button on the public card that copies `value` to the clipboard and shows `"Copied"` feedback for 2 seconds. Requires non-empty `value`. Ignores `qr_image` (must be empty).
- `'copy_or_qr'`: Supports copying `value`, showing an uploaded `qr_image` popup, or both on the same entry. Requires at least one of `value` (non-empty) or `qr_image` (valid base64 image data URL).
- `'qr'`: Opens a scannable QR popup. Requires at least one of `qr_image` (uploaded QR image) or `value` (text/URL encoded client-side via `window.generateQrSvg`).

### 3.3 Input Mode Conventions (Shared Validation Patterns)

To keep validation deterministic and DRY across server (`lib/platforms.js`) and browser (`public/js/platforms.js`), each platform declares an `inputMode`:

- `'digits_phone'`: Phone number with country code, digits only (after optional stripping of spaces/hyphens/parentheses or leading `+`? Strict rule: digits `0-9`, 6-15 digits; server strips spaces/hyphens/leading `+` during normalization or rejects non-phone chars matching `^[+0-9()\-\s]+$` with 6-15 digits). For `viber`, specifically instructs digits only with country code and no `+` (if user enters digits 6-15, builds `viber://chat?number=%2B${encodeURIComponent(digits)}`; rejects URLs or letters).
- `'signal_phone_or_url'`: Either a full `https://signal.me/...` URL OR a phone number with country code (6-15 digits, optional leading `+`, spaces/hyphens allowed) -> `https://signal.me/#p/+${encodeURIComponent(digits)}`.
- `'handle_or_url'`: Accepts either a valid `http://` or `https://` URL (max 300 chars, no whitespace/control chars) OR a handle/username (1-100 chars, no whitespace or `/` unless permitted by platform pattern; leading `@` stripped when the template adds `@` or path). Built with `encodeURIComponent(handle)`.
- `'subdomain_or_url'`: Accepts either a valid `http://` or `https://` URL OR a DNS-safe subdomain handle matching `^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$` -> `https://${encodeURIComponent(handle)}.<domain>`.
- `'numeric_id_or_url'`: Accepts either a valid `http://` or `https://` URL OR a numeric ID matching `^[0-9]{1,25}$` (for `discord_user`: 15-22 digits; for `roblox`: 1-20 digits).
- `'mastodon'`: Accepts either a valid `http://` or `https://` URL OR a Fediverse handle matching `^@?([a-zA-Z0-9._-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$` -> `https://${host}/@${encodeURIComponent(user)}`.
- `'skype_handle'`: Skype username or live ID matching `^[a-zA-Z0-9._:,-]{1,100}$` (no whitespace, no scheme injection) -> `skype:${encodeURIComponent(handle)}?chat`.
- `'cashtag_or_url'`: Accepts either a valid `http://` or `https://` URL OR a Cash App `$cashtag` matching `^\$?[a-zA-Z0-9_]{1,30}$` (strips leading `$`) -> `https://cash.app/$${encodeURIComponent(tag)}`.
- `'url_only'`: Must be a valid `http://` or `https://` URL (`isValidHttpUrl`, max 300 chars).
- `'waze_query_or_url'`: Accepts either a valid `http://` or `https://` URL OR a non-empty address/place query (1-240 chars, no control chars) -> `https://waze.com/ul?q=${encodeURIComponent(query)}`.
- `'copy_text'`: Any non-empty printable single-line text (1-300 chars, no control chars `\x00-\x1F\x7F`).
- `'optional_copy_text'`: Same as `'copy_text'` when provided, or empty string `""` if `qr_image` is provided (used by `copy_or_qr` and `qr`).

### 3.4 Complete New Platform Catalog (77 Platforms across 8 Categories)

Categories must appear in this exact display order in the Admin UI category picker (`<optgroup>`):

1. `Messaging` (7)
2. `Social` (9)
3. `Gaming` (19)
4. `Professional` (17)
5. `Music and creators` (11)
6. `Payments` (7)
7. `Food and local` (5)
8. `Other` (2)

#### Category 1: Messaging (7 new -- skip WhatsApp, Messenger)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `viber` | Viber | `open` | `digits_phone` | `viber://chat?number=%2B{digits}` | Country code and number, digits only, no + (e.g. 639175550142) | `viber` |
| `telegram` | Telegram | `open` | `handle_or_url` | `https://t.me/{username}` or full URL | Username without @ or https://t.me/... link | `telegram` |
| `signal` | Signal | `open` | `signal_phone_or_url` | `https://signal.me/#p/+{digits}` or full URL | Country code and phone number or https://signal.me/... link | `signal` |
| `line` | LINE | `open` | `handle_or_url` | `https://line.me/ti/p/{id}` or full URL | LINE ID or https://line.me/ti/p/... link | `line` |
| `kakaotalk` | KakaoTalk | `open` | `handle_or_url` | `https://open.kakao.com/o/{code}` or full URL | Open chat code or https://open.kakao.com/o/... link | `kakaotalk` |
| `wechat` | WeChat | `copy_or_qr` | `optional_copy_text` | None (copy ID and/or show QR image) | WeChat ID to copy, or upload your WeChat QR code image | `wechat` |
| `skype` | Skype | `open` | `skype_handle` | `skype:{username}?chat` | Skype username or live ID (e.g. live:username) | `message-circle` |

#### Category 2: Social (9 new -- skip Facebook, Instagram, TikTok, X, LinkedIn, YouTube)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `threads` | Threads | `open` | `handle_or_url` | `https://www.threads.net/@{username}` or full URL | Username or full Threads profile URL | `threads` |
| `snapchat` | Snapchat | `open` | `handle_or_url` | `https://snapchat.com/add/{username}` or full URL | Snapchat username or full profile URL | `snapchat` |
| `pinterest` | Pinterest | `open` | `handle_or_url` | `https://www.pinterest.com/{username}` or full URL | Pinterest username or full profile URL | `pinterest` |
| `reddit` | Reddit | `open` | `handle_or_url` | `https://www.reddit.com/user/{username}` (strips leading `u/`) or full URL | Reddit username or full profile URL | `reddit` |
| `tumblr` | Tumblr | `open` | `handle_or_url` | `https://www.tumblr.com/{username}` or full URL | Tumblr blog name or full URL | `tumblr` |
| `bluesky` | Bluesky | `open` | `handle_or_url` | `https://bsky.app/profile/{handle}` or full URL | Bluesky handle (e.g. name.bsky.social) or full URL | `bluesky` |
| `mastodon` | Mastodon | `open` | `mastodon` | `https://{host}/@{user}` or full URL | Handle (@user@instance.social) or full profile URL | `mastodon` |
| `truth_social` | Truth Social | `open` | `handle_or_url` | `https://truthsocial.com/@{username}` or full URL | Username or full Truth Social profile URL | `at-sign` |
| `vimeo` | Vimeo | `open` | `handle_or_url` | `https://vimeo.com/{username}` or full URL | Vimeo username or full channel URL | `vimeo` |

#### Category 3: Gaming (19 new -- 10 OPEN, 9 COPY)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `discord_server` | Discord Server | `open` | `handle_or_url` | `https://discord.gg/{code}` or full URL | Invite code or https://discord.gg/... link | `discord` |
| `discord_user` | Discord User | `open` | `numeric_id_or_url` | `https://discord.com/users/{userid}` or full URL | Discord numeric User ID (15-22 digits) or full URL | `discord` |
| `twitch` | Twitch | `open` | `handle_or_url` | `https://twitch.tv/{username}` or full URL | Twitch username or full channel URL | `twitch` |
| `kick` | Kick | `open` | `handle_or_url` | `https://kick.com/{username}` or full URL | Kick username or full channel URL | `kick` |
| `steam` | Steam | `open` | `handle_or_url` | `https://steamcommunity.com/id/{username}` or full URL | Steam custom ID or full profile URL | `steam` |
| `roblox` | Roblox | `open` | `numeric_id_or_url` | `https://roblox.com/users/{id}/profile` or full URL | Roblox numeric User ID or full profile URL | `roblox` |
| `facebook_gaming` | Facebook Gaming | `open` | `handle_or_url` | `https://www.facebook.com/gaming/{username}` or full URL | Page username or full Facebook Gaming URL | `facebook` |
| `itch_io` | itch.io | `open` | `subdomain_or_url` | `https://{username}.itch.io` or full URL | itch.io username or full profile URL | `itch-io` |
| `rumble` | Rumble | `open` | `handle_or_url` | `https://rumble.com/c/{username}` or full URL | Channel name or full Rumble URL | `rumble` |
| `trovo` | Trovo | `open` | `handle_or_url` | `https://trovo.live/s/{username}` or full URL | Trovo username or full channel URL | `gamepad` |
| `xbox` | Xbox | `copy` | `copy_text` | None (copy to clipboard) | Xbox Gamertag (e.g. PlayerOne#1234) | `gamepad` |
| `playstation` | PlayStation | `copy` | `copy_text` | None (copy to clipboard) | PlayStation Network (PSN) Online ID | `playstation` |
| `epic_games` | Epic Games | `copy` | `copy_text` | None (copy to clipboard) | Epic Games display name | `epic-games` |
| `battlenet` | Battle.net | `copy` | `copy_text` | None (copy to clipboard) | BattleTag (e.g. Player#1234) | `battlenet` |
| `riot_id` | Riot ID | `copy` | `copy_text` | None (copy to clipboard) | Riot ID with tagline (e.g. Name#TAG) | `riot-games` |
| `mobile_legends` | Mobile Legends | `copy` | `copy_text` | None (copy to clipboard) | Game ID and server (e.g. 123456789 (1234)) | `gamepad` |
| `cod_mobile` | Call of Duty Mobile | `copy` | `copy_text` | None (copy to clipboard) | COD Mobile UID or in-game name | `gamepad` |
| `genshin_impact` | Genshin Impact | `copy` | `copy_text` | None (copy to clipboard) | Genshin Impact UID (e.g. 800123456) | `gamepad` |
| `game_id` | Game ID | `copy` | `copy_text` | None (copy to clipboard) | Enter the game name in Label and your ID/handle in Value | `gamepad` |

#### Category 4: Professional (17 new -- skip Company Website)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `github` | GitHub | `open` | `handle_or_url` | `https://github.com/{username}` or full URL | GitHub username or full profile URL | `github` |
| `gitlab` | GitLab | `open` | `handle_or_url` | `https://gitlab.com/{username}` or full URL | GitLab username or full profile URL | `gitlab` |
| `behance` | Behance | `open` | `handle_or_url` | `https://www.behance.net/{username}` or full URL | Behance username or full portfolio URL | `behance` |
| `dribbble` | Dribbble | `open` | `handle_or_url` | `https://dribbble.com/{username}` or full URL | Dribbble username or full profile URL | `dribbble` |
| `medium` | Medium | `open` | `handle_or_url` | `https://medium.com/@{username}` or full URL | Medium username or full profile URL | `medium` |
| `substack` | Substack | `open` | `handle_or_url` | `https://substack.com/@{username}` or full URL | Substack handle or full newsletter URL | `substack` |
| `notion` | Notion | `open` | `url_only` | Full `http(s)://` URL | Full public Notion page URL (https://...) | `notion` |
| `google_drive` | Google Drive | `open` | `url_only` | Full `http(s)://` URL | Full shared Google Drive link (https://drive.google.com/...) | `google-drive` |
| `calendly` | Calendly | `open` | `handle_or_url` | `https://calendly.com/{username}` or full URL | Calendly path/username or full booking URL | `calendly` |
| `cal_com` | Cal.com | `open` | `handle_or_url` | `https://cal.com/{username}` or full URL | Cal.com username or full booking URL | `cal-com` |
| `online_store` | Online Store | `open` | `url_only` | Full `http(s)://` URL | Full online store URL (https://...) | `shopping-bag` |
| `fiverr` | Fiverr | `open` | `handle_or_url` | `https://www.fiverr.com/{username}` or full URL | Fiverr username or full profile URL | `fiverr` |
| `upwork` | Upwork | `open` | `url_only` | Full `http(s)://` URL | Full Upwork profile URL (https://www.upwork.com/...) | `upwork` |
| `freelancer` | Freelancer | `open` | `handle_or_url` | `https://www.freelancer.com/u/{username}` or full URL | Freelancer username or full profile URL | `freelancer` |
| `onlinejobs_ph` | OnlineJobs.ph | `open` | `url_only` | Full `http(s)://` URL | Full OnlineJobs.ph profile URL (https://...) | `briefcase` |
| `google_reviews` | Google Reviews | `open` | `url_only` | Full `http(s)://` URL | Full Google Reviews link (https://g.page/r/...) | `star` |
| `tripadvisor` | Tripadvisor | `open` | `url_only` | Full `http(s)://` URL | Full Tripadvisor listing URL (https://www.tripadvisor.com/...) | `tripadvisor` |

#### Category 5: Music and creators (11 new)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `spotify` | Spotify | `open` | `url_only` | Full `http(s)://` URL | Full Spotify artist, profile, or playlist URL | `spotify` |
| `apple_music` | Apple Music | `open` | `url_only` | Full `http(s)://` URL | Full Apple Music artist or album URL | `apple-music` |
| `soundcloud` | SoundCloud | `open` | `handle_or_url` | `https://soundcloud.com/{username}` or full URL | SoundCloud username or full profile URL | `soundcloud` |
| `bandcamp` | Bandcamp | `open` | `subdomain_or_url` | `https://{username}.bandcamp.com` or full URL | Bandcamp artist subdomain or full URL | `bandcamp` |
| `patreon` | Patreon | `open` | `handle_or_url` | `https://www.patreon.com/{username}` or full URL | Patreon username or full page URL | `patreon` |
| `ko_fi` | Ko-fi | `open` | `handle_or_url` | `https://ko-fi.com/{username}` or full URL | Ko-fi username or full page URL | `ko-fi` |
| `buy_me_a_coffee` | Buy Me a Coffee | `open` | `handle_or_url` | `https://buymeacoffee.com/{username}` or full URL | Username or full Buy Me a Coffee URL | `buy-me-a-coffee` |
| `etsy` | Etsy | `open` | `handle_or_url` | `https://www.etsy.com/shop/{username}` or full URL | Etsy shop name or full shop URL | `etsy` |
| `shopee` | Shopee | `open` | `handle_or_url` | `https://shopee.ph/{username}` or full URL | Shopee store username or full store URL | `shopee` |
| `lazada` | Lazada | `open` | `url_only` | Full `http(s)://` URL | Full Lazada store URL (https://...) | `shopping-bag` |
| `tiktok_shop` | TikTok Shop | `open` | `url_only` | Full `http(s)://` URL | Full TikTok Shop URL (https://...) | `tiktok` |

#### Category 6: Payments (7 new -- 4 OPEN, 3 COPY or QR)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `paypal_me` | PayPal.me | `open` | `handle_or_url` | `https://paypal.me/{username}` or full URL | PayPal.me username or full https://paypal.me/... link | `paypal` |
| `wise` | Wise | `open` | `handle_or_url` | `https://wise.com/pay/me/{username}` or full URL | Wise Wisetag or full https://wise.com/pay/me/... link | `wise` |
| `cash_app` | Cash App | `open` | `cashtag_or_url` | `https://cash.app/${cashtag}` or full URL | $cashtag or full https://cash.app/... link | `cash-app` |
| `venmo` | Venmo | `open` | `handle_or_url` | `https://venmo.com/{username}` or full URL | Venmo username or full https://venmo.com/... link | `venmo` |
| `gcash` | GCash | `copy_or_qr` | `optional_copy_text` | None (copy number and/or show QR image) | GCash number/account name to copy, and/or upload GCash QR image | `wallet` |
| `maya` | Maya | `copy_or_qr` | `optional_copy_text` | None (copy number and/or show QR image) | Maya number/handle to copy, and/or upload Maya QR image | `wallet` |
| `bank_transfer` | Bank Transfer | `copy_or_qr` | `optional_copy_text` | None (copy account details and/or show QR image) | Bank name and account number to copy, and/or upload QR Ph image | `landmark` |

#### Category 7: Food and local (5 new -- skip Google Maps)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `grabfood` | GrabFood | `open` | `url_only` | Full `http(s)://` URL | Full GrabFood store link (https://...) | `utensils` |
| `foodpanda` | foodpanda | `open` | `url_only` | Full `http(s)://` URL | Full foodpanda restaurant link (https://...) | `foodpanda` |
| `menu_link` | Menu Link | `open` | `url_only` | Full `http(s)://` URL | Full online menu or PDF URL (https://...) | `utensils` |
| `booking_page` | Booking Page | `open` | `url_only` | Full `http(s)://` URL | Full reservation or booking URL (https://...) | `calendar` |
| `waze` | Waze | `open` | `waze_query_or_url` | `https://waze.com/ul?q={address}` or full URL | Address/place name or full https://waze.com/ul?... link | `waze` |

#### Category 8: Other (2 new -- skip generic Custom Link)

| `type` | `name` | `behavior` | `inputMode` | URL Builder Rule | `hint` | `icon` |
| --- | --- | --- | --- | --- | --- | --- |
| `copy_value` | Copy Value | `copy` | `copy_text` | None (copy to clipboard) | Enter a label (e.g. Wi-Fi Password) and the text to copy | `copy` |
| `show_qr` | Show QR | `qr` | `optional_copy_text` | None (popup shows uploaded QR image or generated SVG QR from Value) | Upload a QR image, or enter text/URL to generate a QR code | `qr-code` |

Note on labels:
- `label` is optional for most platforms; when empty, the public card and preview display the platform's `name` (e.g. `Telegram`, `Xbox`, `GCash`).
- For `game_id`, `copy_value`, and `show_qr`, `label` is strongly encouraged (UI highlights the label field with a descriptive placeholder like `"Game name (e.g. Valorant)"`, `"Label (e.g. Wi-Fi Password)"`, `"QR Title (e.g. Menu QR)"`), and falls back to platform `name` if left blank.

---

## 4. Shared Module and File Ownership Plan

Prefer new files over editing existing ones. Every file below has exactly ONE owner so parallel agents never collide.

### 4.1 New Files to Add

| File Path | Owner | Purpose |
| --- | --- | --- |
| `docs/ADDON_CONTRACT.md` | Explorer Agent (Step 0) | This specification document |
| `lib/platforms.js` | Platform & Validation Agent | Central lookup table of all 77 platforms (`PLATFORM_CATEGORIES`, `PLATFORMS`, `PLATFORM_MAP`), `getPlatform(type)`, `buildPlatformUrl(type, value)`, `validateExtraLinks(rawExtraLinks)`, `normalizeStoredExtraLinks(raw)` |
| `public/js/platforms.js` | Platform & Validation Agent | Browser IIFE mirror exposing `window.PLATFORM_CATEGORIES`, `window.PLATFORMS`, `window.PLATFORM_MAP`, `window.getPlatform(type)`, `window.buildPlatformUrl(type, value)` (zero build step) |
| `public/icons/<new-name>.svg` | Icon Agent | New downloaded & cleaned SVGs ONLY (simple-icons CC0-1.0 and lucide-static ISC). Existing 23 SVGs remain byte-identical. |
| `lib/extra-links-render.js` | Public Page Agent | Server HTML renderer exporting `renderExtraLinksSection(client)` and `renderExtraQrDialog(client)` (plus `hasExtraQrItems(client)`) |
| `public/css/extra-links.css` | Public Page Agent | Flat editorial CSS matching `tokens.css` & `card.css` for `.nfc-extra-links`, `.nfc-extra-item`, `.nfc-extra-row-split`, `.nfc-extra-badge`, `.nfc-extra-qr-img` |
| `public/js/extra-links.js` | Public Page Agent | Public page client JS handling `[data-extra-action="copy"]` (clipboard copy + `"Copied"` 2s feedback) and `[data-extra-action="open-extra-qr"]` (flat QR popup open/close on button, backdrop, or Escape; renders `<template>` image or `window.generateQrSvg`) |
| `public/js/admin-extra-links.js` | Admin UI Agent | Additive Admin UI module exposing `window.AdminExtraLinks` (`init`, `populate`, `read`, `renderPreviewHtml`, `clearErrors`, `showError`) handling grouped `<optgroup>` category picker, dynamic hints, QR image upload + client-side canvas resize (max 400x400 JPEG <= 150,000 chars), client-side checks, and live preview markup |

### 4.2 Existing Files Requiring Minimal Insertions (Strict Single-Owner Rules)

| Existing File | Owner | Exact Minimal Hook Point |
| --- | --- | --- |
| `public/icons/LICENSES.txt` | Icon Agent | Append Section 3 (new brand icons from `simple-icons`) and Section 4 (new UI icons from `lucide-static`) with upstream URLs. Do NOT alter lines 1-54. |
| `lib/icons.js` | Icon Agent | Append new icon entries to `ICONS` object after `"logout"`. Keep all 23 existing keys/strings byte-identical. |
| `public/js/icons.js` | Icon Agent | Append matching new icon entries to `ICONS` object after `"logout"`. Keep all 23 existing keys/strings byte-identical. |
| `lib/validation.js` | Platform & Validation Agent | (1) Import `validateExtraLinks`, `normalizeStoredExtraLinks` from `./platforms.js`. (2) Validate optional `payload.extra_links` inside `validateClientInput`. (3) Export `serializeSocialsForDb(socials, extraLinks)` which adds `_extra_links` ONLY when `extraLinks.length > 0`. (4) In `rowToClientDTO(row)`, add `extra_links: normalizeStoredExtraLinks(parsedSocials._extra_links)` while keeping `socials` strictly the 8 existing keys. |
| `functions/api/clients/index.js` | Platform & Validation Agent | Import `serializeSocialsForDb` from `../../../lib/validation.js` and replace `JSON.stringify(data.socials)` with `serializeSocialsForDb(data.socials, data.extra_links)` in `onRequestPost`. |
| `functions/api/clients/[id].js` | Platform & Validation Agent | Import `serializeSocialsForDb` from `../../../lib/validation.js` and replace `JSON.stringify(data.socials)` with `serializeSocialsForDb(data.socials, data.extra_links)` in `onRequestPut`. |
| `lib/card-template.js` | Public Page Agent | Import `renderExtraLinksSection`, `renderExtraQrDialog` from `./extra-links-render.js`. ONLY when `Array.isArray(safeClient.extra_links) && safeClient.extra_links.length > 0`: (1) include `<link rel="stylesheet" href="/css/extra-links.css">` and `<script src="/js/extra-links.js" defer></script>` in `<head>`, (2) render `${extraLinksMarkup}` between `${customLinksMarkup}` and `${utilitiesMarkup}`, (3) render `${extraQrDialogMarkup}` after `#qr-dialog`. When `extra_links` is empty, rendered HTML is 100% byte-identical to before! |
| `public/admin/index.html` | Admin UI Agent | (1) In `<head>`, add `<link rel="stylesheet" href="/css/extra-links.css">` and `<script src="/js/platforms.js" defer></script>` + `<script src="/js/admin-extra-links.js" defer></script>` before `/js/admin.js`. (2) Add a `<fieldset class="form-section" id="extra-links-section">` container hook between Custom Links and Appearance. |
| `public/css/admin.css` | Admin UI Agent | Append minimal styles at end of file for `.extra-link-card`, `.extra-link-top`, `.extra-link-qr-row`, `.extra-link-qr-thumb`, and responsive stacking matching `tokens.css` variables. |
| `public/js/admin.js` | Admin UI Agent | Minimal delegation hooks to `window.AdminExtraLinks` (guarded by `if (window.AdminExtraLinks)`): in `init()` call `AdminExtraLinks.init(...)`, in `populateForm()` call `AdminExtraLinks.populate(client.extra_links)`, in `readFormData()` attach `extra_links: AdminExtraLinks.read()`, in `renderLivePreview()` inject `AdminExtraLinks.renderPreviewHtml(data.extra_links)` between Custom Links and Utilities. |
| `lib/vcard.js` | vCard Agent | Import `buildPlatformUrl` from `./platforms.js`. After the existing `website` `URL:` line, check `extraLinks = ensureArray(safeClient.extra_links)` falling back to `safeClient.socials && safeClient.socials._extra_links`. For eligible types (`online_store`, `menu_link`, `booking_page`, `telegram`, `signal`, `line`, `kakaotalk`), emit deduplicated `URL:` lines only for valid `http://`/`https://` URLs. When `extraLinks` is empty, output is 100% byte-identical! |
| `README.md` | Docs Agent | Append a short additive section documenting the extra platform link categories, copy/QR behaviors, and new icon credits. |

### 4.3 Files Strictly Off-Limits (ZERO Edits Permitted)

- `schema.sql`, `seed.sql`, `wrangler.toml`, `docs/CONTRACT.md`
- `lib/auth.js`, `lib/theme.js`, `lib/views.js`
- `functions/_middleware.js`, `functions/index.js`, `functions/[slug].js`
- `functions/admin/*`, `functions/api/auth/*`, `functions/api/vcard/[slug].js`
- `public/_headers`, `public/css/tokens.css`, `public/css/card.css`, `public/js/card.js`, `public/js/qr.js`, `public/js/admin-login.js`, `public/admin/login.html`
- All 23 existing SVG files in `public/icons/`

---

## 5. Exact Data Shapes, Security Rules, and Icon Naming Style

### 5.1 Extra Link Item Shape and Limits

Each item in `extra_links` (API request, `ClientDTO`, and internal rendering):

```json
{
  "type": "viber",
  "value": "639175550142",
  "label": "Viber Sales",
  "qr_image": ""
}
```

Enforced server-side (in `lib/platforms.js` called by `lib/validation.js`) and client-side (in `public/js/admin-extra-links.js`):

- **Max entries per client**: `30` (hard cap on raw submitted array: `50` before filtering empty rows; at most `30` non-empty entries stored).
- **`type`**: required string; must exist in `PLATFORM_MAP` (one of the 77 lowercase `snake_case` keys in Section 3.4).
- **`label`**: optional string, trimmed, max `60` chars, no control characters (`\x00-\x1F\x7F`).
- **`value`**: string, trimmed, max `300` chars, no control characters (`\x00-\x1F\x7F`).
  - Required non-empty for `behavior === 'open'` and `behavior === 'copy'`.
  - Optional for `behavior === 'copy_or_qr'` and `behavior === 'qr'`, EXCEPT at least one of `value` or `qr_image` MUST be non-empty.
- **`qr_image`**: optional string, trimmed, max `150000` chars, must match `^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$`.
  - Allowed ONLY when `behavior === 'copy_or_qr'` or `behavior === 'qr'` (must be empty `""` for `'open'` and `'copy'` types; if non-empty on those types, reject or strip -- contract rule: reject with a clear validation message).
  - **Max QR images per client**: `5` (keeps total D1 row size well below SQLite/D1 1 MB row limits even alongside a 250 KB profile photo).
  - Client-side Admin UI automatically resizes uploaded QR images via `<canvas>` to max 400x400px JPEG (white background, quality 0.85 -> 0.75 -> 0.65 fallback) so QR modules remain crisp and under 150,000 chars.
- **Validation error key format**:
  - Array-level error: `fields.extra_links = "..."`
  - Row-level error: `fields['extra_links.' + index] = "<Platform Name>: <message>"` (note: `admin.js` `showFormErrors` already falls back `extra_links.0` -> `[data-error-for="extra_links"]` and `AdminExtraLinks.showError` can also highlight the exact row!).

### 5.2 URL Building and Security Rules

- **Allowed URI schemes ONLY**: `https:`, `http:`, `viber:`, `skype:`.
- **Blocked schemes**: `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, `ftp:`, `tel:`, `mailto:`, protocol-relative `//...`, or any scheme containing whitespace/control characters.
- **`encodeURIComponent(...)` mandate**: Every interpolated user parameter (`digits`, `username`, `code`, `id`, `handle`, `cashtag`, `address`) MUST pass through `encodeURIComponent(...)` when constructing a URL on the server and client.
  - Exception: for `viber`, the leading plus sign is already encoded in the template (`viber://chat?number=%2B${encodeURIComponent(digits)}`); for `signal`, `https://signal.me/#p/+${encodeURIComponent(digits)}`; for `cash_app`, `https://cash.app/$${encodeURIComponent(tag)}`.
- **Double-check at render time**: `lib/extra-links-render.js` MUST call `buildPlatformUrl(item.type, item.value)` and re-verify the resulting URL scheme against `ALLOWED_EXTRA_SCHEMES` (`https:`, `http:`, `viber:`, `skype:`) before rendering `href="..."`, and MUST escape every attribute and text node with `escapeHtml(...)`.
- **Link attributes**:
  - `http:` / `https:` links render with `target="_blank" rel="noopener noreferrer"`.
  - `viber:` and `skype:` links omit `target="_blank"` so mobile OS deep-link handlers open cleanly.
- **QR popup security & CSP compliance**:
  - Never use inline `onclick` or `<script>` tags.
  - Validate `qr_image` again at render time against `^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$` and `length <= 150000`.
  - Render uploaded QR images inside inert `<template id="extra-qr-tpl-${index}"><img class="nfc-extra-qr-img" src="${escapeHtml(item.qr_image)}" alt="${escapeHtml(displayLabel)} QR code"></template>` elements so they do not decode until opened, never bloat `data-*` attributes, and stay 100% CSP-compliant.
  - For `show_qr` without an uploaded `qr_image`, store `data-qr-value="${escapeHtml(item.value)}"` and generate the SVG client-side via `window.generateQrSvg(value, 220)` (falling back to plain text if the value exceeds QR Version 12 byte capacity).

### 5.3 Public Page Rendering Rules (`lib/extra-links-render.js`, `public/css/extra-links.css`, `public/js/extra-links.js`)

- Container: `<section class="nfc-extra-links" aria-label="More links">` placed between `.nfc-custom-links` and `.nfc-utilities`.
- Visual style:
  - Matches `.nfc-custom-link`: full-width flat rows, min 48px height, `1px solid var(--border)`, `border-radius: var(--radius-md)`, `background-color: transparent`, hover `background-color: var(--surface-subtle)`, `color: var(--text)`, zero gradients, zero shadows.
  - Works seamlessly across `light`, `dark`, and `color` themes using only `tokens.css` CSS variables.
- Item layouts:
  - **OPEN** (`behavior === 'open'`): `<a class="nfc-extra-item nfc-extra-open" href="...">` with platform icon (`.nfc-icon`), display label (`.nfc-extra-label`), and subtle right-aligned chevron/indicator or clean label-only alignment matching `.nfc-custom-link`.
  - **COPY** (`behavior === 'copy'`, or `copy_or_qr` with `value` only): `<button type="button" class="nfc-extra-item nfc-extra-copy" data-extra-action="copy" data-copy-value="...">` showing platform icon, stacked label + muted copyable value (`.nfc-extra-value`), and right-aligned action text `<span class="nfc-extra-action-label">Copy</span>` (swaps to `Copied` for 2000ms on tap).
  - **QR only** (`behavior === 'qr'`, or `copy_or_qr` with `qr_image` only): `<button type="button" class="nfc-extra-item nfc-extra-qr" data-extra-action="open-extra-qr" data-qr-title="..." data-qr-template="extra-qr-tpl-N" data-qr-value="...">` showing platform icon, display label, and right-aligned `QR` label + `qr-code` icon.
  - **COPY + QR combined** (`copy_or_qr` with BOTH `value` and `qr_image`): `<div class="nfc-extra-row-split">` containing:
    - Primary button (`.nfc-extra-item nfc-extra-copy`, flex 1): icon + label + value + `Copy` text.
    - Secondary square/compact button (`.nfc-extra-qr-trigger`, min 48x48px, 1px solid border): `qr-code` icon + `aria-label="Show <label> QR code"`, opening the flat QR popup.
- Extra QR popup (`#extra-qr-dialog`):
  - Reuses `.nfc-qr-dialog`, `.nfc-qr-panel`, `.nfc-qr-title`, `.nfc-qr-code`, `.nfc-qr-url`, `.nfc-qr-actions`, `.nfc-util-btn` classes from `card.css` so the flat modal appearance is 100% consistent.
  - Displays title, QR image (from `<template>`) or generated SVG QR (from `window.generateQrSvg`), optional value text, optional `Copy` button (when a `value` is attached), and `Close` button.
  - Closes on Close click, backdrop click, or `Escape` key, restoring focus to the button that opened it.

### 5.4 vCard Export Rules (`lib/vcard.js`)

- Eligible `extra_links` types for vCard `URL:` lines:
  - Business/local web URLs: `online_store`, `menu_link`, `booking_page`
  - Messaging profile HTTPS URLs: `telegram`, `signal`, `line`, `kakaotalk`
- Never export `viber:` or `skype:` deep links, never export COPY-only gaming/payment IDs, and never export QR images into vCard.
- For each eligible entry in order:
  - Resolve URL via `buildPlatformUrl(item.type, item.value)`.
  - Sanitize with `sanitizeSingleLine(url)`.
  - Require `HTTP_URL_REGEX.test(url)` (and for messaging types specifically require `^https:\/\/` case-insensitive).
  - Deduplicate against `website` and previously added `URL:` lines (case-sensitive exact match).
  - Emit `URL:${url}` immediately after the existing `website` `URL:` line.
- When `extra_links` is empty or has no eligible entries, `generateVCard` emits the exact same bytes as before.

### 5.5 Icon Sourcing and Naming Style (Icon Agent)

- **Zero hand-drawn SVGs. Zero emojis.**
- All new SVG files saved in `public/icons/<icon-name>.svg` using lowercase kebab-case filenames matching the exact `icon` column in Section 3.4.
- Cleaning rules (identical to existing 23 icons):
  - Remove XML declaration, comments, `<title>`, root `width`, `height`, and `class` attributes.
  - Preserve `viewBox` and vector paths.
  - Add `aria-hidden="true" focusable="false"`.
  - Brand icons (`simple-icons`, CC0-1.0): `fill="currentColor"`.
  - UI icons (`lucide-static`, ISC): `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`.
- **New Brand Icons to download from `simple-icons`** (54 files):
  - `viber`, `telegram`, `signal`, `line`, `kakaotalk`, `wechat`, `threads`, `snapchat`, `pinterest`, `reddit`, `tumblr`, `bluesky`, `mastodon`, `vimeo`, `discord`, `twitch`, `kick`, `steam`, `roblox`, `itch-io` (upstream `itchdotio.svg`), `rumble`, `playstation`, `epic-games` (upstream `epicgames.svg`), `battlenet` (upstream `battledotnet.svg`), `riot-games` (upstream `riotgames.svg`), `github`, `gitlab`, `behance`, `dribbble`, `medium`, `substack`, `notion`, `google-drive` (upstream `googledrive.svg`), `calendly`, `cal-com` (upstream `caldotcom.svg`), `fiverr`, `upwork`, `freelancer`, `tripadvisor`, `spotify`, `apple-music` (upstream `applemusic.svg`), `soundcloud`, `bandcamp`, `patreon`, `ko-fi` (upstream `kofi.svg`), `buy-me-a-coffee` (upstream `buymeacoffee.svg`), `etsy`, `shopee`, `paypal`, `wise`, `cash-app` (upstream `cashapp.svg`), `venmo`, `foodpanda`, `waze`. (If any specific slug is unavailable in the pinned `simple-icons` release, Icon Agent downloads the closest semantic `lucide-static` icon under that exact target key name and documents the source in `LICENSES.txt` -- never hand-drawing any SVG.)
- **New UI Icons to download from `lucide-static`** (10 files):
  - `message-circle` (`message-circle.svg`) -- for `skype`
  - `at-sign` (`at-sign.svg`) -- for `truth_social`
  - `gamepad` (`gamepad-2.svg`) -- for `trovo`, `xbox`, `mobile_legends`, `cod_mobile`, `genshin_impact`, `game_id`
  - `shopping-bag` (`shopping-bag.svg`) -- for `online_store`, `lazada`
  - `briefcase` (`briefcase.svg`) -- for `onlinejobs_ph`
  - `star` (`star.svg`) -- for `google_reviews`
  - `wallet` (`wallet.svg`) -- for `gcash`, `maya`
  - `landmark` (`landmark.svg`) -- for `bank_transfer`
  - `utensils` (`utensils.svg`) -- for `grabfood`, `menu_link`
  - `calendar` (`calendar.svg`) -- for `booking_page`
  (Total: 10 Lucide UI icons.)
- **Reused Existing Icons** (4 already in `public/icons/`):
  - `facebook` (reused for `facebook_gaming`)
  - `tiktok` (reused for `tiktok_shop`)
  - `copy` (reused for `copy_value`)
  - `qr-code` (reused for `show_qr`)
- All new icons must be registered identically in BOTH `lib/icons.js` and `public/js/icons.js`, and attributed with upstream URLs in `public/icons/LICENSES.txt`.
