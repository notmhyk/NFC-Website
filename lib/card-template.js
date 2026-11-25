import { renderIcon } from './icons.js';
import { buildThemeStyleAttr } from './theme.js';
import { renderExtraLinksSection, renderExtraQrDialog } from './extra-links-render.js';
import {
  sanitizePhoneHref,
  buildWhatsAppUrl,
  buildMessengerUrl,
  isValidHttpUrl,
} from './validation.js';

const VALID_THEMES = new Set(['light', 'dark', 'color']);
const DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_LENGTH = 250000;
const SAFE_EMAIL_RE = /^[^\s@?&#%"'<>\\\u0000-\u001f\u007f]+@[^\s@?&#%"'<>\\\u0000-\u001f\u007f]+\.[^\s@?&#%"'<>\\\u0000-\u001f\u007f]+$/;

const SOCIAL_PLATFORMS = [
  { key: 'linkedin', label: 'LinkedIn', icon: 'linkedin' },
  { key: 'facebook', label: 'Facebook', icon: 'facebook' },
  { key: 'instagram', label: 'Instagram', icon: 'instagram' },
  { key: 'tiktok', label: 'TikTok', icon: 'tiktok' },
  { key: 'x', label: 'X', icon: 'x' },
  { key: 'youtube', label: 'YouTube', icon: 'youtube' },
];

export function escapeHtml(str) {
  if (str === null || str === undefined) {
    return '';
  }
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(value) {
  if (typeof value !== 'string') {
    return false;
  }
  return isValidHttpUrl(value.trim());
}

function isSafeEmail(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 120 && SAFE_EMAIL_RE.test(trimmed);
}

function buildMailtoHref(email) {
  return `mailto:${encodeURIComponent(email.trim())}`;
}

function isSafePhotoDataUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_PHOTO_LENGTH) {
    return false;
  }
  return DATA_IMAGE_RE.test(value);
}

function getSafePhoneNumber(number) {
  if (typeof number !== 'string') {
    return '';
  }
  const cleaned = sanitizePhoneHref(number);
  if (typeof cleaned !== 'string' || !cleaned) {
    return '';
  }
  return cleaned.replace(/^tel:/i, '').trim();
}

function getInitials(fullName) {
  const words = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) {
    return '?';
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function formatDisplayUrl(url) {
  return String(url)
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
}

function renderStatusDocument({ title, heading, message }) {
  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="robots" content="noindex">
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/card.css">
</head>
<body>
  <main class="nfc-page">
    <section class="nfc-card nfc-status-card" data-theme="light">
      <h1 class="nfc-status-title">${escapeHtml(heading)}</h1>
      <p class="nfc-status-message">${escapeHtml(message)}</p>
    </section>
  </main>
</body>
</html>`;
}

export function renderNotFoundPage() {
  return renderStatusDocument({
    title: 'Card not found',
    heading: 'Card not found',
    message: 'The digital card you requested does not exist or may have been moved.',
  });
}

export function renderUnavailablePage() {
  return renderStatusDocument({
    title: 'Card unavailable',
    heading: 'Card unavailable',
    message: 'This digital card is currently disabled.',
  });
}

export function renderErrorPage() {
  return renderStatusDocument({
    title: 'Service unavailable',
    heading: 'Something went wrong',
    message: 'This digital card could not be loaded right now. Please try again shortly.',
  });
}

export function renderPublicCardPage(client, pageUrl) {
  const safeClient = client && typeof client === 'object' ? client : {};
  const fullName = String(safeClient.full_name || '').trim();
  const title = String(safeClient.title || '').trim();
  const company = String(safeClient.company || '').trim();
  const bio = String(safeClient.bio || '').trim();
  const slug = String(safeClient.slug || '').trim();
  const address = String(safeClient.address || '').trim();
  const website = isSafeHttpUrl(safeClient.website) ? safeClient.website.trim() : '';
  const mapsUrl = isSafeHttpUrl(safeClient.maps_url) ? safeClient.maps_url.trim() : '';
  const phones = Array.isArray(safeClient.phones) ? safeClient.phones : [];
  const emails = Array.isArray(safeClient.emails) ? safeClient.emails : [];
  const socials = safeClient.socials && typeof safeClient.socials === 'object' ? safeClient.socials : {};
  const customLinks = Array.isArray(safeClient.custom_links) ? safeClient.custom_links.slice(0, 3) : [];

  const theme = VALID_THEMES.has(safeClient.theme) ? safeClient.theme : 'light';
  const styleAttr = buildThemeStyleAttr(theme, safeClient.brand_color);
  const styleMarkup = styleAttr ? ` style="${escapeHtml(styleAttr)}"` : '';

  const roleLine = [title, company].filter(Boolean).join(' \u00B7 ');
  const pageTitle = `${fullName || 'Digital Card'} | ${company || 'Digital Card'}`;
  const metaDescription = bio
    || (title && company ? `${title} at ${company}` : roleLine)
    || `${fullName || 'Contact'} digital business card`;
  const safePageUrl = isSafeHttpUrl(pageUrl) ? String(pageUrl).trim() : '';

  const avatarMarkup = isSafePhotoDataUrl(safeClient.photo)
    ? `<img class="nfc-avatar" src="${escapeHtml(safeClient.photo)}" alt="${escapeHtml(`Portrait of ${fullName}`)}" width="72" height="72">`
    : `<div class="nfc-avatar nfc-avatar-fallback" aria-hidden="true">${escapeHtml(getInitials(fullName))}</div>`;

  const quickActions = [];
  const primaryPhone = phones.find((p) => p && getSafePhoneNumber(p.number));
  if (primaryPhone) {
    const primaryDigits = getSafePhoneNumber(primaryPhone.number);
    quickActions.push(
      `<a class="nfc-action-btn" href="tel:${escapeHtml(primaryDigits)}">${renderIcon('phone', 'nfc-icon')}<span>Call</span></a>`
    );
    quickActions.push(
      `<a class="nfc-action-btn" href="sms:${escapeHtml(primaryDigits)}">${renderIcon('message', 'nfc-icon')}<span>Text</span></a>`
    );
  }

  const primaryEmail = emails.find((e) => e && isSafeEmail(e.address));
  if (primaryEmail) {
    quickActions.push(
      `<a class="nfc-action-btn" href="${escapeHtml(buildMailtoHref(primaryEmail.address))}">${renderIcon('mail', 'nfc-icon')}<span>Email</span></a>`
    );
  }

  const whatsappUrl = buildWhatsAppUrl(socials.whatsapp || '');
  if (isSafeHttpUrl(whatsappUrl)) {
    quickActions.push(
      `<a class="nfc-action-btn" href="${escapeHtml(whatsappUrl)}" target="_blank" rel="noopener noreferrer">${renderIcon('whatsapp', 'nfc-icon')}<span>WhatsApp</span></a>`
    );
  }

  const messengerUrl = buildMessengerUrl(socials.messenger || '');
  if (isSafeHttpUrl(messengerUrl)) {
    quickActions.push(
      `<a class="nfc-action-btn" href="${escapeHtml(messengerUrl)}" target="_blank" rel="noopener noreferrer">${renderIcon('messenger', 'nfc-icon')}<span>Messenger</span></a>`
    );
  }

  const quickActionsMarkup = quickActions.length > 0
    ? `<nav class="nfc-quick-actions" aria-label="Quick actions">${quickActions.join('')}</nav>`
    : '';

  const detailRows = [];
  for (const phone of phones) {
    if (!phone || typeof phone.number !== 'string') continue;
    const rawNumber = phone.number.trim();
    const digits = getSafePhoneNumber(rawNumber);
    if (!rawNumber || !digits) continue;
    const label = String(phone.label || 'Phone').trim() || 'Phone';
    detailRows.push(
      `<div class="nfc-detail-row"><span class="nfc-detail-label">${escapeHtml(label)}</span><a class="nfc-detail-value nfc-detail-link" href="tel:${escapeHtml(digits)}">${escapeHtml(rawNumber)}</a></div>`
    );
  }

  for (const email of emails) {
    if (!email || !isSafeEmail(email.address)) continue;
    const rawEmail = email.address.trim();
    const label = String(email.label || 'Email').trim() || 'Email';
    detailRows.push(
      `<div class="nfc-detail-row"><span class="nfc-detail-label">${escapeHtml(label)}</span><a class="nfc-detail-value nfc-detail-link" href="${escapeHtml(buildMailtoHref(rawEmail))}">${escapeHtml(rawEmail)}</a></div>`
    );
  }

  if (website) {
    detailRows.push(
      `<div class="nfc-detail-row"><span class="nfc-detail-label">Website</span><a class="nfc-detail-value nfc-detail-link" href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(formatDisplayUrl(website))}</a></div>`
    );
  }

  if (address) {
    detailRows.push(
      `<div class="nfc-detail-row"><span class="nfc-detail-label">Address</span><span class="nfc-detail-value">${escapeHtml(address)}</span></div>`
    );
  }

  const detailsMarkup = detailRows.length > 0
    ? `<section class="nfc-details" aria-label="Contact details">${detailRows.join('')}</section>`
    : '';

  const socialButtons = [];
  for (const platform of SOCIAL_PLATFORMS) {
    const rawUrl = socials[platform.key];
    if (isSafeHttpUrl(rawUrl)) {
      socialButtons.push(
        `<a class="nfc-social-btn" href="${escapeHtml(rawUrl.trim())}" target="_blank" rel="noopener noreferrer" aria-label="${platform.label}" title="${platform.label}">${renderIcon(platform.icon, 'nfc-icon')}</a>`
      );
    }
  }
  if (website) {
    socialButtons.push(
      `<a class="nfc-social-btn" href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer" aria-label="Website" title="Website">${renderIcon('globe', 'nfc-icon')}</a>`
    );
  }

  const socialsMarkup = socialButtons.length > 0
    ? `<section class="nfc-socials" aria-label="Social links">${socialButtons.join('')}</section>`
    : '';

  const customLinkItems = [];
  for (const link of customLinks) {
    if (!link || typeof link.label !== 'string' || !isSafeHttpUrl(link.url)) continue;
    const label = link.label.trim();
    if (!label) continue;
    customLinkItems.push(
      `<a class="nfc-custom-link" href="${escapeHtml(link.url.trim())}" target="_blank" rel="noopener noreferrer">${renderIcon('link', 'nfc-icon')}<span class="nfc-custom-link-label">${escapeHtml(label)}</span></a>`
    );
  }

  const customLinksMarkup = customLinkItems.length > 0
    ? `<section class="nfc-custom-links" aria-label="Links">${customLinkItems.join('')}</section>`
    : '';

  const extraLinksMarkup = renderExtraLinksSection(safeClient);
  const extraQrDialogMarkup = extraLinksMarkup ? renderExtraQrDialog(safeClient) : '';
  const extraCssTag = extraLinksMarkup
    ? '\n  <link rel="stylesheet" href="/css/extra-links.css">'
    : '';
  const extraJsTag = extraLinksMarkup
    ? '\n  <script src="/js/extra-links.js" defer></script>'
    : '';
  const extraLinksBlock = extraLinksMarkup ? `\n      ${extraLinksMarkup}` : '';
  const extraQrDialogBlock = extraQrDialogMarkup ? `\n\n  ${extraQrDialogMarkup}` : '';

  const utilityItems = [];
  if (mapsUrl) {
    utilityItems.push(
      `<a class="nfc-util-btn" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer">${renderIcon('map-pin', 'nfc-icon')}<span>Directions</span></a>`
    );
  }
  utilityItems.push(
    `<button type="button" class="nfc-util-btn" data-action="open-qr">${renderIcon('qr-code', 'nfc-icon')}<span>QR Code</span></button>`
  );

  const utilitiesMarkup = `<section class="nfc-utilities" aria-label="Card utilities">${utilityItems.join('')}</section>`;

  const vcardHref = `/api/vcard/${encodeURIComponent(slug)}`;
  const downloadFilename = `${slug || 'contact'}.vcf`;

  return `<!DOCTYPE html>
<html lang="en" data-theme="${escapeHtml(theme)}"${styleMarkup}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDescription)}">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(metaDescription)}">
  <meta property="og:type" content="profile">
  ${safePageUrl ? `<meta property="og:url" content="${escapeHtml(safePageUrl)}">` : ''}
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/card.css">${extraCssTag}
  <script src="/js/qr.js" defer></script>
  <script src="/js/card.js" defer></script>${extraJsTag}
</head>
<body>
  <main class="nfc-page">
    <article class="nfc-card" data-theme="${escapeHtml(theme)}"${styleMarkup} data-page-url="${escapeHtml(safePageUrl)}">
      <header class="nfc-header">
        ${avatarMarkup}
        <div class="nfc-identity">
          <h1 class="nfc-name">${escapeHtml(fullName)}</h1>
          ${roleLine ? `<p class="nfc-role">${escapeHtml(roleLine)}</p>` : ''}
          ${bio ? `<p class="nfc-bio">${escapeHtml(bio)}</p>` : ''}
        </div>
      </header>

      <a class="nfc-save-btn" href="${escapeHtml(vcardHref)}" download="${escapeHtml(downloadFilename)}">${renderIcon('download', 'nfc-icon')}<span>Save Contact</span></a>

      ${quickActionsMarkup}
      ${detailsMarkup}
      ${socialsMarkup}
      ${customLinksMarkup}${extraLinksBlock}
      ${utilitiesMarkup}
    </article>
  </main>

  <div class="nfc-qr-dialog" id="qr-dialog" hidden role="dialog" aria-modal="true" aria-labelledby="qr-title">
    <div class="nfc-qr-panel">
      <h2 class="nfc-qr-title" id="qr-title">Scan to open card</h2>
      <div class="nfc-qr-code" id="qr-code-container"></div>
      <p class="nfc-qr-url">${escapeHtml(safePageUrl)}</p>
      <div class="nfc-qr-actions">
        <button type="button" class="nfc-util-btn" data-action="copy-url">${renderIcon('copy', 'nfc-icon')}<span class="nfc-copy-label">Copy Link</span></button>
        <button type="button" class="nfc-util-btn" data-action="close-qr"><span>Close</span></button>
      </div>
    </div>
  </div>${extraQrDialogBlock}
</body>
</html>`;
}
