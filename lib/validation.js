// Input validation, slug generation, URL builders, and D1 row DTO mapping.
// Pure Web APIs / ES modules for Cloudflare Pages Functions.

import {
  validateExtraLinks,
  normalizeStoredExtraLinks,
  serializeSocialsForDb,
} from './platforms.js';

export { serializeSocialsForDb };

export const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'css',
  'js',
  'icons',
  'fonts',
  'login',
  'logout',
  'vcard',
  'health',
  'robots.txt',
  'favicon.ico',
  'sitemap.xml',
]);

export const ALLOWED_SOCIAL_KEYS = [
  'linkedin',
  'facebook',
  'instagram',
  'tiktok',
  'x',
  'youtube',
  'whatsapp',
  'messenger',
];

const URL_SOCIAL_KEYS = [
  'linkedin',
  'facebook',
  'instagram',
  'tiktok',
  'x',
  'youtube',
];

const ALLOWED_SOCIAL_KEY_SET = new Set(ALLOWED_SOCIAL_KEYS);
const ALLOWED_THEMES = new Set(['light', 'dark', 'color']);

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PHOTO_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const PHONE_REGEX = /^[+0-9()\-\s.]+$/;
const EMAIL_REGEX = /^[^\s@?&#%<>"'\\,\x00-\x1F\x7F]+@[^\s@?&#%<>"'\\,\x00-\x1F\x7F]+\.[^\s@?&#%<>"'\\,\x00-\x1F\x7F]+$/;
const BRAND_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const MESSENGER_USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;
const MAX_PHOTO_LENGTH = 250000;
const MAX_RAW_PHONES = 20;
const MAX_RAW_EMAILS = 20;
const MAX_RAW_CUSTOM_LINKS = 10;

/**
 * Converts arbitrary text into a lowercase ASCII URL slug (max 80 characters).
 */
export function slugify(text) {
  if (typeof text !== 'string') {
    return '';
  }
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/**
 * Validates that a string is an http:// or https:// URL without whitespace or control characters.
 */
export function isValidHttpUrl(str) {
  if (typeof str !== 'string' || str.length === 0) {
    return false;
  }
  if (/[\u0000-\u0020\u007f\s]/.test(str)) {
    return false;
  }
  try {
    const parsed = new URL(str);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

/**
 * Strips everything except digits and a single leading '+' for tel:/sms: links.
 * Returns an empty string if fewer than 3 digits remain.
 */
export function sanitizePhoneHref(phone) {
  if (typeof phone !== 'string') {
    return '';
  }
  const trimmed = phone.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 3) {
    return '';
  }
  return hasLeadingPlus ? `+${digits}` : digits;
}

/**
 * Normalizes a WhatsApp phone number or URL into a validated https://wa.me/ or https://api.whatsapp.com/ URL.
 */
export function buildWhatsAppUrl(value) {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  if (
    (trimmed.startsWith('https://wa.me/') ||
      trimmed.startsWith('https://api.whatsapp.com/')) &&
    isValidHttpUrl(trimmed)
  ) {
    const parsed = new URL(trimmed);
    if (parsed.pathname.length > 1 || parsed.search.length > 1) {
      return trimmed;
    }
    return '';
  }

  // Do not extract digits from unrelated URLs
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return '';
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 6) {
    return `https://wa.me/${digits}`;
  }
  return '';
}

/**
 * Normalizes a Facebook Messenger username or URL into a validated https://m.me/<username> URL.
 */
export function buildMessengerUrl(value) {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  if (trimmed.startsWith('https://m.me/') && isValidHttpUrl(trimmed)) {
    const parsed = new URL(trimmed);
    if (parsed.pathname.length > 1) {
      return trimmed;
    }
    return '';
  }

  const username = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  if (MESSENGER_USERNAME_REGEX.test(username)) {
    return `https://m.me/${username}`;
  }
  return '';
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function createEmptySocials() {
  const socials = {};
  for (let i = 0; i < ALLOWED_SOCIAL_KEYS.length; i += 1) {
    socials[ALLOWED_SOCIAL_KEYS[i]] = '';
  }
  return socials;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function validateOptionalText(payload, key, maxLen, label, isPartial, data, fields) {
  if (isPartial && (!hasOwn(payload, key) || payload[key] === undefined)) {
    return;
  }
  const raw = payload[key];
  if (raw === undefined || raw === null) {
    data[key] = '';
    return;
  }
  if (typeof raw !== 'string') {
    fields[key] = `${label} must be text.`;
    return;
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    fields[key] = `${label} must be ${maxLen} characters or fewer.`;
    return;
  }
  data[key] = trimmed;
}

function validateOptionalHttpUrl(payload, key, maxLen, label, isPartial, data, fields) {
  if (isPartial && (!hasOwn(payload, key) || payload[key] === undefined)) {
    return;
  }
  const raw = payload[key];
  if (raw === undefined || raw === null) {
    data[key] = '';
    return;
  }
  if (typeof raw !== 'string') {
    fields[key] = `${label} must be a valid URL.`;
    return;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    data[key] = '';
    return;
  }
  if (trimmed.length > maxLen) {
    fields[key] = `${label} must be ${maxLen} characters or fewer.`;
    return;
  }
  if (!isValidHttpUrl(trimmed)) {
    fields[key] = `${label} must be a valid http:// or https:// URL.`;
    return;
  }
  data[key] = trimmed;
}

/**
 * Validates and normalizes client payload data against all contract rules.
 * Returns { ok: true, data, slugWasExplicit } or { ok: false, fields }.
 */
export function validateClientInput(payload, { isPartial = false } = {}) {
  if (!isPlainObject(payload)) {
    return {
      ok: false,
      fields: { _body: 'Request body must be a JSON object.' },
    };
  }

  const fields = {};
  const data = {};
  let slugWasExplicit = false;

  // 1. full_name
  if (!isPartial || (hasOwn(payload, 'full_name') && payload.full_name !== undefined)) {
    if (typeof payload.full_name !== 'string') {
      fields.full_name = 'Full name is required.';
    } else {
      const fullName = payload.full_name.trim();
      if (fullName.length === 0) {
        fields.full_name = 'Full name is required.';
      } else if (fullName.length > 100) {
        fields.full_name = 'Full name must be 100 characters or fewer.';
      } else {
        data.full_name = fullName;
      }
    }
  }

  // 2. slug
  const hasExplicitSlugValue =
    hasOwn(payload, 'slug') &&
    payload.slug !== undefined &&
    payload.slug !== null &&
    !(typeof payload.slug === 'string' && payload.slug.trim() === '');

  if (hasExplicitSlugValue) {
    slugWasExplicit = true;
    if (typeof payload.slug !== 'string') {
      fields.slug = 'Slug must be text.';
    } else {
      const trimmedSlug = payload.slug.trim();
      if (trimmedSlug.length < 2 || trimmedSlug.length > 80) {
        fields.slug = 'Slug must be between 2 and 80 characters.';
      } else if (!SLUG_REGEX.test(trimmedSlug)) {
        fields.slug = 'Slug may only contain lowercase letters, numbers, and single hyphens.';
      } else if (RESERVED_SLUGS.has(trimmedSlug)) {
        fields.slug = 'This slug is reserved and cannot be used.';
      } else {
        data.slug = trimmedSlug;
      }
    }
  } else if (!isPartial) {
    slugWasExplicit = false;
    if (typeof data.full_name === 'string' && data.full_name.length > 0) {
      let generated = slugify(data.full_name);
      if (RESERVED_SLUGS.has(generated)) {
        generated = `${generated.slice(0, 75).replace(/-+$/g, '')}-card`;
      }
      if (
        generated.length < 2 ||
        generated.length > 80 ||
        !SLUG_REGEX.test(generated) ||
        RESERVED_SLUGS.has(generated)
      ) {
        fields.slug =
          'Could not generate a valid slug from full name. Please enter a custom slug (2-80 lowercase letters, numbers, or hyphens).';
      } else {
        data.slug = generated;
      }
    }
  }

  // 3. Plain optional text fields
  validateOptionalText(payload, 'title', 100, 'Title', isPartial, data, fields);
  validateOptionalText(payload, 'company', 100, 'Company', isPartial, data, fields);
  validateOptionalText(payload, 'bio', 280, 'Bio', isPartial, data, fields);
  validateOptionalText(payload, 'address', 240, 'Address', isPartial, data, fields);

  // 4. photo
  if (!isPartial || (hasOwn(payload, 'photo') && payload.photo !== undefined)) {
    const rawPhoto = payload.photo;
    if (rawPhoto === undefined || rawPhoto === null || rawPhoto === '') {
      data.photo = '';
    } else if (typeof rawPhoto !== 'string') {
      fields.photo = 'Photo must be a base64 image data URL.';
    } else {
      const trimmedPhoto = rawPhoto.trim();
      if (trimmedPhoto.length === 0) {
        data.photo = '';
      } else if (trimmedPhoto.length > MAX_PHOTO_LENGTH) {
        fields.photo = 'Photo data URL exceeds the maximum allowed size.';
      } else if (!PHOTO_DATA_URL_REGEX.test(trimmedPhoto)) {
        fields.photo = 'Photo must be a base64 JPEG, PNG, or WebP data URL.';
      } else {
        data.photo = trimmedPhoto;
      }
    }
  }

  // 5. phones
  if (!isPartial || (hasOwn(payload, 'phones') && payload.phones !== undefined)) {
    const rawPhones = payload.phones;
    if (rawPhones === undefined || rawPhones === null) {
      data.phones = [];
    } else if (!Array.isArray(rawPhones)) {
      fields.phones = 'Phones must be an array.';
    } else if (rawPhones.length > MAX_RAW_PHONES) {
      fields.phones = `Too many phone entries submitted (maximum ${MAX_RAW_PHONES} rows).`;
    } else {
      const cleanedPhones = [];
      let phoneError = null;

      for (let i = 0; i < rawPhones.length; i += 1) {
        const item = rawPhones[i];
        if (!isPlainObject(item)) {
          phoneError = 'Each phone entry must be an object.';
          break;
        }
        const rawLabel = item.label === undefined || item.label === null ? '' : item.label;
        const rawNumber = item.number === undefined || item.number === null ? '' : item.number;
        if (typeof rawLabel !== 'string' || typeof rawNumber !== 'string') {
          phoneError = 'Phone label and number must be text.';
          break;
        }
        const trimmedLabel = rawLabel.trim();
        const trimmedNumber = rawNumber.trim();

        // Filter out completely empty rows
        if (trimmedLabel.length === 0 && trimmedNumber.length === 0) {
          continue;
        }

        if (cleanedPhones.length >= 5) {
          phoneError = 'A maximum of 5 phone numbers is allowed.';
          break;
        }

        const finalLabel = trimmedLabel.length > 0 ? trimmedLabel : 'Mobile';
        if (finalLabel.length > 30) {
          phoneError = 'Phone labels must be 30 characters or fewer.';
          break;
        }
        if (
          trimmedNumber.length < 3 ||
          trimmedNumber.length > 30 ||
          !PHONE_REGEX.test(trimmedNumber) ||
          sanitizePhoneHref(trimmedNumber) === ''
        ) {
          phoneError = 'Each phone number must be 3-30 valid phone characters with at least 3 digits.';
          break;
        }

        cleanedPhones.push({ label: finalLabel, number: trimmedNumber });
      }

      if (phoneError) {
        fields.phones = phoneError;
      } else {
        data.phones = cleanedPhones;
      }
    }
  }

  // 6. emails
  if (!isPartial || (hasOwn(payload, 'emails') && payload.emails !== undefined)) {
    const rawEmails = payload.emails;
    if (rawEmails === undefined || rawEmails === null) {
      data.emails = [];
    } else if (!Array.isArray(rawEmails)) {
      fields.emails = 'Emails must be an array.';
    } else if (rawEmails.length > MAX_RAW_EMAILS) {
      fields.emails = `Too many email entries submitted (maximum ${MAX_RAW_EMAILS} rows).`;
    } else {
      const cleanedEmails = [];
      let emailError = null;

      for (let i = 0; i < rawEmails.length; i += 1) {
        const item = rawEmails[i];
        if (!isPlainObject(item)) {
          emailError = 'Each email entry must be an object.';
          break;
        }
        const rawLabel = item.label === undefined || item.label === null ? '' : item.label;
        const rawAddress = item.address === undefined || item.address === null ? '' : item.address;
        if (typeof rawLabel !== 'string' || typeof rawAddress !== 'string') {
          emailError = 'Email label and address must be text.';
          break;
        }
        const trimmedLabel = rawLabel.trim();
        const trimmedAddress = rawAddress.trim();

        // Filter out completely empty rows
        if (trimmedLabel.length === 0 && trimmedAddress.length === 0) {
          continue;
        }

        if (cleanedEmails.length >= 5) {
          emailError = 'A maximum of 5 email addresses is allowed.';
          break;
        }

        const finalLabel = trimmedLabel.length > 0 ? trimmedLabel : 'Work';
        if (finalLabel.length > 30) {
          emailError = 'Email labels must be 30 characters or fewer.';
          break;
        }
        if (
          trimmedAddress.length === 0 ||
          trimmedAddress.length > 120 ||
          !EMAIL_REGEX.test(trimmedAddress)
        ) {
          emailError = 'Each email entry must have a valid email address (max 120 characters).';
          break;
        }

        cleanedEmails.push({ label: finalLabel, address: trimmedAddress });
      }

      if (emailError) {
        fields.emails = emailError;
      } else {
        data.emails = cleanedEmails;
      }
    }
  }

  // 7. website and maps_url
  validateOptionalHttpUrl(payload, 'website', 300, 'Website', isPartial, data, fields);
  validateOptionalHttpUrl(payload, 'maps_url', 500, 'Maps URL', isPartial, data, fields);

  // 8. socials
  if (!isPartial || (hasOwn(payload, 'socials') && payload.socials !== undefined)) {
    const rawSocials = payload.socials;
    if (rawSocials === undefined || rawSocials === null) {
      data.socials = createEmptySocials();
    } else if (!isPlainObject(rawSocials)) {
      fields.socials = 'Socials must be an object.';
    } else {
      const cleanedSocials = createEmptySocials();
      const inputKeys = Object.keys(rawSocials);
      let hasUnknownKey = false;

      for (let i = 0; i < inputKeys.length; i += 1) {
        if (!ALLOWED_SOCIAL_KEY_SET.has(inputKeys[i])) {
          hasUnknownKey = true;
          break;
        }
      }

      if (hasUnknownKey) {
        fields.socials = 'Socials contains an unsupported platform key.';
      } else {
        // Validate standard URL socials
        for (let i = 0; i < URL_SOCIAL_KEYS.length; i += 1) {
          const key = URL_SOCIAL_KEYS[i];
          const val = rawSocials[key];
          if (val === undefined || val === null || val === '') {
            cleanedSocials[key] = '';
            continue;
          }
          if (typeof val !== 'string') {
            fields[`socials.${key}`] = `${key} must be a valid URL.`;
            continue;
          }
          const trimmed = val.trim();
          if (trimmed.length === 0) {
            cleanedSocials[key] = '';
          } else if (trimmed.length > 300) {
            fields[`socials.${key}`] = `${key} URL must be 300 characters or fewer.`;
          } else if (!isValidHttpUrl(trimmed)) {
            fields[`socials.${key}`] = `${key} must be a valid http:// or https:// URL.`;
          } else {
            cleanedSocials[key] = trimmed;
          }
        }

        // Validate whatsapp
        const rawWhatsapp = rawSocials.whatsapp;
        if (rawWhatsapp !== undefined && rawWhatsapp !== null && rawWhatsapp !== '') {
          if (typeof rawWhatsapp !== 'string') {
            fields['socials.whatsapp'] = 'WhatsApp must be a phone number or https://wa.me/ URL.';
          } else {
            const trimmed = rawWhatsapp.trim();
            if (trimmed.length > 100) {
              fields['socials.whatsapp'] = 'WhatsApp must be 100 characters or fewer.';
            } else if (trimmed.length > 0) {
              const isWaUrl =
                trimmed.startsWith('https://wa.me/') ||
                trimmed.startsWith('https://api.whatsapp.com/');
              const built = buildWhatsAppUrl(trimmed);
              if (!built || (!isWaUrl && !PHONE_REGEX.test(trimmed))) {
                fields['socials.whatsapp'] =
                  'WhatsApp must be a valid phone number or https://wa.me/ URL.';
              } else {
                cleanedSocials.whatsapp = trimmed;
              }
            }
          }
        }

        // Validate messenger
        const rawMessenger = rawSocials.messenger;
        if (rawMessenger !== undefined && rawMessenger !== null && rawMessenger !== '') {
          if (typeof rawMessenger !== 'string') {
            fields['socials.messenger'] = 'Messenger must be a username or https://m.me/ URL.';
          } else {
            const trimmed = rawMessenger.trim();
            if (trimmed.length > 100) {
              fields['socials.messenger'] = 'Messenger must be 100 characters or fewer.';
            } else if (trimmed.length > 0) {
              const built = buildMessengerUrl(trimmed);
              if (!built) {
                fields['socials.messenger'] =
                  'Messenger must be a valid username or https://m.me/ URL.';
              } else {
                cleanedSocials.messenger = trimmed;
              }
            }
          }
        }

        data.socials = cleanedSocials;
      }
    }
  }

  // 9. custom_links
  if (!isPartial || (hasOwn(payload, 'custom_links') && payload.custom_links !== undefined)) {
    const rawLinks = payload.custom_links;
    if (rawLinks === undefined || rawLinks === null) {
      data.custom_links = [];
    } else if (!Array.isArray(rawLinks)) {
      fields.custom_links = 'Custom links must be an array.';
    } else if (rawLinks.length > MAX_RAW_CUSTOM_LINKS) {
      fields.custom_links = `Too many custom link entries submitted (maximum ${MAX_RAW_CUSTOM_LINKS} rows).`;
    } else {
      const cleanedLinks = [];
      let linkError = null;

      for (let i = 0; i < rawLinks.length; i += 1) {
        const item = rawLinks[i];
        if (!isPlainObject(item)) {
          linkError = 'Each custom link must be an object.';
          break;
        }
        const rawLabel = item.label === undefined || item.label === null ? '' : item.label;
        const rawUrl = item.url === undefined || item.url === null ? '' : item.url;
        if (typeof rawLabel !== 'string' || typeof rawUrl !== 'string') {
          linkError = 'Custom link label and URL must be text.';
          break;
        }
        const trimmedLabel = rawLabel.trim();
        const trimmedUrl = rawUrl.trim();

        // Filter out completely empty rows
        if (trimmedLabel.length === 0 && trimmedUrl.length === 0) {
          continue;
        }

        if (cleanedLinks.length >= 3) {
          linkError = 'A maximum of 3 custom links is allowed.';
          break;
        }

        if (trimmedLabel.length < 1 || trimmedLabel.length > 60) {
          linkError = 'Each custom link requires a label between 1 and 60 characters.';
          break;
        }
        if (trimmedUrl.length === 0 || trimmedUrl.length > 300 || !isValidHttpUrl(trimmedUrl)) {
          linkError = 'Each custom link requires a valid http:// or https:// URL (max 300 characters).';
          break;
        }

        cleanedLinks.push({ label: trimmedLabel, url: trimmedUrl });
      }

      if (linkError) {
        fields.custom_links = linkError;
      } else {
        data.custom_links = cleanedLinks;
      }
    }
  }

  // 10. theme
  if (!isPartial || (hasOwn(payload, 'theme') && payload.theme !== undefined)) {
    const rawTheme = payload.theme;
    if (rawTheme === undefined || rawTheme === null || rawTheme === '') {
      data.theme = 'light';
    } else if (typeof rawTheme !== 'string' || !ALLOWED_THEMES.has(rawTheme)) {
      fields.theme = 'Theme must be one of: light, dark, or color.';
    } else {
      data.theme = rawTheme;
    }
  }

  // 11. brand_color
  if (!isPartial || (hasOwn(payload, 'brand_color') && payload.brand_color !== undefined)) {
    const rawColor = payload.brand_color;
    if (rawColor === undefined || rawColor === null || rawColor === '') {
      data.brand_color = '#141414';
    } else if (typeof rawColor !== 'string' || !BRAND_COLOR_REGEX.test(rawColor.trim())) {
      fields.brand_color = 'Brand color must be a 6-digit hex color like #141414.';
    } else {
      data.brand_color = rawColor.trim();
    }
  }

  // 12. is_active
  if (!isPartial || (hasOwn(payload, 'is_active') && payload.is_active !== undefined)) {
    const rawActive = payload.is_active;
    if (rawActive === undefined || rawActive === null) {
      data.is_active = 1;
    } else if (rawActive === true || rawActive === 1) {
      data.is_active = 1;
    } else if (rawActive === false || rawActive === 0) {
      data.is_active = 0;
    } else {
      fields.is_active = 'Active status must be a boolean or 0/1.';
    }
  }

  // 13. extra_links
  if (!isPartial || (hasOwn(payload, 'extra_links') && payload.extra_links !== undefined)) {
    const extraResult = validateExtraLinks(payload.extra_links);
    if (!extraResult.ok) {
      Object.assign(fields, extraResult.fields);
    } else {
      data.extra_links = extraResult.data;
    }
  }

  // 14. Combined media budget cap (profile photo + extra QR images <= 850,000 chars)
  if (
    !fields.photo &&
    !fields.extra_links &&
    Array.isArray(data.extra_links) &&
    data.extra_links.length > 0
  ) {
    let totalQrChars = 0;
    for (let i = 0; i < data.extra_links.length; i += 1) {
      const qr = data.extra_links[i].qr_image;
      if (typeof qr === 'string' && qr.length > 0) {
        totalQrChars += qr.length;
      }
    }
    const photoChars = typeof data.photo === 'string' ? data.photo.length : 0;
    if (photoChars + totalQrChars > 850000) {
      fields.extra_links =
        'Combined profile photo and QR images exceed the maximum storage limit. Remove or shrink an image.';
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }

  return { ok: true, data, slugWasExplicit };
}

function safeParseJson(value, fallback) {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  if (typeof value !== 'string') {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/**
 * Converts a raw D1 clients table row into a normalized ClientDTO object.
 */
export function rowToClientDTO(row) {
  if (!row || typeof row !== 'object') {
    return null;
  }

  const parsedPhones = safeParseJson(row.phones, []);
  const parsedEmails = safeParseJson(row.emails, []);
  const parsedSocials = safeParseJson(row.socials, {});
  const parsedCustomLinks = safeParseJson(row.custom_links, []);

  const socials = createEmptySocials();
  if (isPlainObject(parsedSocials)) {
    for (let i = 0; i < ALLOWED_SOCIAL_KEYS.length; i += 1) {
      const key = ALLOWED_SOCIAL_KEYS[i];
      if (typeof parsedSocials[key] === 'string') {
        socials[key] = parsedSocials[key];
      }
    }
  }

  return {
    id: Number(row.id),
    slug: typeof row.slug === 'string' ? row.slug : '',
    full_name: typeof row.full_name === 'string' ? row.full_name : '',
    title: typeof row.title === 'string' ? row.title : '',
    company: typeof row.company === 'string' ? row.company : '',
    bio: typeof row.bio === 'string' ? row.bio : '',
    photo: typeof row.photo === 'string' ? row.photo : '',
    phones: Array.isArray(parsedPhones) ? parsedPhones : [],
    emails: Array.isArray(parsedEmails) ? parsedEmails : [],
    website: typeof row.website === 'string' ? row.website : '',
    address: typeof row.address === 'string' ? row.address : '',
    maps_url: typeof row.maps_url === 'string' ? row.maps_url : '',
    socials,
    custom_links: Array.isArray(parsedCustomLinks) ? parsedCustomLinks : [],
    extra_links: normalizeStoredExtraLinks(
      isPlainObject(parsedSocials) ? parsedSocials._extra_links : null
    ),
    theme: typeof row.theme === 'string' ? row.theme : 'light',
    brand_color: typeof row.brand_color === 'string' ? row.brand_color : '#141414',
    is_active: row.is_active === 1 || row.is_active === true,
    views: Number(row.views ?? 0),
    created_at: typeof row.created_at === 'string' ? row.created_at : '',
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : '',
  };
}
