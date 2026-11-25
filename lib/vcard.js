// RFC 2426 vCard 3.0 generator using pure Web APIs (Cloudflare Workers compatible).

import { MAX_EXTRA_LINKS, buildPlatformUrl } from './platforms.js';

const CRLF = '\r\n';
const MAX_LINE_OCTETS = 75;
const PHOTO_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png);base64,([\s\S]+)$/i;
const VALID_BASE64_REGEX = /^[A-Za-z0-9+/=]+$/;
const HTTP_URL_REGEX = /^https?:\/\/\S+$/i;
const HTTPS_URL_REGEX = /^https:\/\//i;
const SQLITE_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const VCARD_WEB_TYPES = new Set(['online_store', 'menu_link', 'booking_page']);
const VCARD_MESSAGING_TYPES = new Set(['telegram', 'signal', 'line', 'kakaotalk']);

/**
 * Compute the UTF-8 byte length of a single Unicode scalar value.
 */
function utf8CharByteLength(codePoint) {
  if (codePoint <= 0x7f) return 1;
  if (codePoint <= 0x7ff) return 2;
  if (codePoint <= 0xffff) return 3;
  return 4;
}

/**
 * Check whether a string consists strictly of 7-bit ASCII characters.
 */
function isAsciiOnly(str) {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

/**
 * Fold a single vCard content line per RFC 2426 / RFC 2425 (max 75 UTF-8 octets per line).
 * Continuation lines begin with a single space, which counts toward the 75-octet limit.
 * Never splits multi-byte UTF-8 sequences or UTF-16 surrogate pairs.
 */
export function foldVCardLine(line) {
  if (typeof line !== 'string' || line.length === 0) {
    return '';
  }

  // Fast path for ASCII-only lines (especially large base64 PHOTO lines).
  if (isAsciiOnly(line)) {
    if (line.length <= MAX_LINE_OCTETS) {
      return line;
    }
    const parts = [line.slice(0, MAX_LINE_OCTETS)];
    const continuationContentLimit = MAX_LINE_OCTETS - 1;
    for (let i = MAX_LINE_OCTETS; i < line.length; i += continuationContentLimit) {
      parts.push(' ' + line.slice(i, i + continuationContentLimit));
    }
    return parts.join(CRLF);
  }

  // Unicode-safe path: iterate by Unicode scalar value so surrogate pairs and
  // multi-byte UTF-8 characters are never split across folded lines.
  const parts = [];
  let current = '';
  let currentOctets = 0;

  for (const ch of line) {
    const charOctets = utf8CharByteLength(ch.codePointAt(0));
    if (current.length > 0 && currentOctets + charOctets > MAX_LINE_OCTETS) {
      parts.push(current);
      current = ' ' + ch;
      currentOctets = 1 + charOctets;
    } else {
      current += ch;
      currentOctets += charOctets;
    }
  }

  if (current.length > 0) {
    parts.push(current);
  }

  return parts.join(CRLF);
}

/**
 * Escape a vCard 3.0 text value per RFC 2426 Section 4.
 * Normalizes CRLF to LF, strips lone CR, NUL, and unsafe control characters,
 * and escapes backslashes, semicolons, commas, and newlines to prevent injection.
 */
export function escapeVCardText(value) {
  if (value === null || value === undefined) {
    return '';
  }

  return String(value)
    .replace(/\r\n/g, '\n')
    .replace(/[\r\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Sanitize a single-line non-text value (TEL, EMAIL, URL) by stripping all CR, LF,
 * NUL, and control characters so header or line injection is impossible.
 */
function sanitizeSingleLine(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value)
    .replace(/[\r\n\x00-\x1F\x7F]/g, '')
    .trim();
}

/**
 * Split a full name into given (first) and family (last) components for the N property.
 */
function splitFullName(fullName) {
  const cleaned = sanitizeSingleLine(fullName).replace(/\s+/g, ' ');
  if (!cleaned) {
    return { first: '', last: '' };
  }

  const tokens = cleaned.split(' ');
  if (tokens.length === 1) {
    return { first: tokens[0], last: '' };
  }

  const last = tokens[tokens.length - 1];
  const first = tokens.slice(0, -1).join(' ');
  return { first, last };
}

/**
 * Map a human-readable phone label to RFC 2426 TEL TYPE parameter values.
 */
function mapPhoneType(label) {
  const normalized = sanitizeSingleLine(label).toLowerCase();
  if (!normalized) {
    return 'VOICE';
  }
  if (/\b(mobile|cell|cellular|handphone)\b/.test(normalized)) {
    return 'CELL,VOICE';
  }
  if (/\b(work|office|business|company|direct|desk)\b/.test(normalized)) {
    return 'WORK,VOICE';
  }
  if (/\b(home|house|residence|residential)\b/.test(normalized)) {
    return 'HOME,VOICE';
  }
  if (/\bfax\b/.test(normalized)) {
    return 'FAX';
  }
  return 'VOICE';
}

/**
 * Map a human-readable email label to RFC 2426 EMAIL TYPE parameter values.
 */
function mapEmailType(label) {
  const normalized = sanitizeSingleLine(label).toLowerCase();
  if (!normalized) {
    return 'INTERNET';
  }
  if (/\b(work|office|business|company)\b/.test(normalized)) {
    return 'INTERNET,WORK';
  }
  if (/\b(home|personal|private)\b/.test(normalized)) {
    return 'INTERNET,HOME';
  }
  return 'INTERNET';
}

/**
 * Extract photo type and clean base64 payload from a supported data URL.
 */
function parsePhotoDataUrl(photo) {
  if (typeof photo !== 'string' || !photo.trim()) {
    return null;
  }

  const match = PHOTO_DATA_URL_REGEX.exec(photo.trim());
  if (!match) {
    return null;
  }

  const rawSubtype = match[1].toLowerCase();
  const vCardType = rawSubtype === 'png' ? 'PNG' : 'JPEG';
  const base64 = match[2].replace(/\s+/g, '');

  if (!base64 || !VALID_BASE64_REGEX.test(base64)) {
    return null;
  }

  return { type: vCardType, base64 };
}

/**
 * Safely coerce a list field (array or JSON string) into an array.
 */
function ensureArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Format a revision timestamp as an RFC 2426 ISO-8601 UTC string (YYYY-MM-DDTHH:MM:SSZ).
 */
function formatRevTimestamp(updatedAt) {
  if (typeof updatedAt === 'string') {
    const trimmed = updatedAt.trim();
    if (SQLITE_DATETIME_REGEX.test(trimmed)) {
      return trimmed.replace(' ', 'T') + 'Z';
    }
    if (trimmed) {
      const parsed = Date.parse(trimmed);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed).toISOString().replace(/\.\d{3}Z$/, 'Z');
      }
    }
  }
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Generate a strictly valid RFC 2426 vCard 3.0 string from a client object.
 */
export function generateVCard(client) {
  const safeClient = client && typeof client === 'object' ? client : {};
  const lines = [];

  const fullNameRaw = sanitizeSingleLine(safeClient.full_name);
  const displayName = fullNameRaw || sanitizeSingleLine(safeClient.slug) || 'Contact';
  const { first, last } = splitFullName(displayName);

  lines.push('BEGIN:VCARD');
  lines.push('VERSION:3.0');
  lines.push(`FN:${escapeVCardText(displayName)}`);
  lines.push(`N:${escapeVCardText(last)};${escapeVCardText(first)};;;`);

  const company = sanitizeSingleLine(safeClient.company);
  if (company) {
    lines.push(`ORG:${escapeVCardText(company)}`);
  }

  const title = sanitizeSingleLine(safeClient.title);
  if (title) {
    lines.push(`TITLE:${escapeVCardText(title)}`);
  }

  if (typeof safeClient.bio === 'string' && safeClient.bio.trim()) {
    const escapedBio = escapeVCardText(safeClient.bio.trim());
    if (escapedBio) {
      lines.push(`NOTE:${escapedBio}`);
    }
  }

  const phones = ensureArray(safeClient.phones);
  for (const item of phones) {
    if (!item || typeof item !== 'object') continue;
    const number = sanitizeSingleLine(item.number);
    if (!number) continue;
    const type = mapPhoneType(item.label);
    lines.push(`TEL;TYPE=${type}:${number}`);
  }

  const emails = ensureArray(safeClient.emails);
  for (const item of emails) {
    if (!item || typeof item !== 'object') continue;
    const address = sanitizeSingleLine(item.address);
    if (!address) continue;
    const type = mapEmailType(item.label);
    lines.push(`EMAIL;TYPE=${type}:${address}`);
  }

  const website = sanitizeSingleLine(safeClient.website);
  if (website && HTTP_URL_REGEX.test(website)) {
    lines.push(`URL:${website}`);
  }

  const rawExtraLinks =
    Array.isArray(safeClient.extra_links) && safeClient.extra_links.length > 0
      ? safeClient.extra_links
      : safeClient.socials && typeof safeClient.socials === 'object'
        ? safeClient.socials._extra_links
        : null;
  const extraLinks = ensureArray(rawExtraLinks);
  if (extraLinks.length > 0) {
    const seenUrls = new Set();
    if (website && HTTP_URL_REGEX.test(website)) {
      seenUrls.add(website);
    }
    const extraLimit = Math.min(extraLinks.length, MAX_EXTRA_LINKS);
    for (let i = 0; i < extraLimit; i += 1) {
      const entry = extraLinks[i];
      if (
        !entry ||
        typeof entry !== 'object' ||
        typeof entry.type !== 'string' ||
        typeof entry.value !== 'string'
      ) {
        continue;
      }
      const isWeb = VCARD_WEB_TYPES.has(entry.type);
      const isMsg = VCARD_MESSAGING_TYPES.has(entry.type);
      if (!isWeb && !isMsg) {
        continue;
      }
      const resolved = sanitizeSingleLine(buildPlatformUrl(entry.type, entry.value));
      if (!resolved || !HTTP_URL_REGEX.test(resolved)) {
        continue;
      }
      if (isMsg && !HTTPS_URL_REGEX.test(resolved)) {
        continue;
      }
      if (seenUrls.has(resolved)) {
        continue;
      }
      seenUrls.add(resolved);
      lines.push(`URL:${resolved}`);
    }
  }

  if (typeof safeClient.address === 'string' && safeClient.address.trim()) {
    const escapedAddress = escapeVCardText(safeClient.address.trim());
    if (escapedAddress) {
      lines.push(`ADR;TYPE=WORK:;;${escapedAddress};;;;`);
    }
  }

  const photo = parsePhotoDataUrl(safeClient.photo);
  if (photo) {
    lines.push(`PHOTO;ENCODING=b;TYPE=${photo.type}:${photo.base64}`);
  }

  lines.push(`REV:${formatRevTimestamp(safeClient.updated_at)}`);
  lines.push('END:VCARD');

  return lines.map(foldVCardLine).join(CRLF) + CRLF;
}
