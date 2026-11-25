// Server-side HTML renderer for extra platform links on public NFC cards.
// Pure Web APIs / ES modules for Cloudflare Pages Functions.

import {
  getPlatform,
  buildPlatformUrl,
  isAllowedExtraUrl,
  MAX_EXTRA_LINKS,
  MAX_EXTRA_QR_IMAGES,
  MAX_EXTRA_QR_IMAGE_LENGTH,
} from './platforms.js';
import { renderIcon } from './icons.js';

const QR_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

function escapeHtml(str) {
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

function isSafeQrImage(str) {
  if (
    typeof str !== 'string' ||
    str.length === 0 ||
    str.length > MAX_EXTRA_QR_IMAGE_LENGTH
  ) {
    return false;
  }
  return QR_DATA_URL_RE.test(str);
}

function collectRenderableItems(client) {
  if (!client || typeof client !== 'object' || !Array.isArray(client.extra_links)) {
    return [];
  }

  const items = [];
  const rawList = client.extra_links;
  let qrCount = 0;

  for (let i = 0; i < rawList.length && items.length < MAX_EXTRA_LINKS; i += 1) {
    const raw = rawList[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      continue;
    }

    const type = typeof raw.type === 'string' ? raw.type.trim() : '';
    const platform = getPlatform(type);
    if (!platform) {
      continue;
    }

    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    const value = typeof raw.value === 'string' ? raw.value.trim() : '';
    const qrImage = typeof raw.qr_image === 'string' ? raw.qr_image.trim() : '';

    if (
      label.length > 60 ||
      value.length > 300 ||
      CONTROL_CHARS_RE.test(label) ||
      CONTROL_CHARS_RE.test(value)
    ) {
      continue;
    }

    const displayLabel = label || platform.name;
    const iconMarkup =
      renderIcon(platform.icon, 'nfc-icon') || renderIcon('link', 'nfc-icon');
    const idx = items.length;

    if (platform.behavior === 'open') {
      if (!value) {
        continue;
      }
      const url = buildPlatformUrl(platform.type, value);
      if (!url || !isAllowedExtraUrl(url)) {
        continue;
      }
      const openInNewTab = /^https?:/i.test(url);
      items.push({
        mode: 'open',
        displayLabel,
        iconMarkup,
        url,
        openInNewTab,
      });
    } else if (platform.behavior === 'copy') {
      if (!value) {
        continue;
      }
      items.push({
        mode: 'copy',
        displayLabel,
        iconMarkup,
        value,
      });
    } else if (platform.behavior === 'copy_or_qr') {
      const hasQrImg = qrCount < MAX_EXTRA_QR_IMAGES && isSafeQrImage(qrImage);
      const hasVal = value.length > 0;
      if (!hasVal && !hasQrImg) {
        continue;
      }
      if (hasQrImg) {
        qrCount += 1;
      }
      if (hasVal && hasQrImg) {
        items.push({
          mode: 'copy_and_qr',
          displayLabel,
          iconMarkup,
          value,
          qrImage,
          templateId: `extra-qr-tpl-${idx}`,
        });
      } else if (hasVal) {
        items.push({
          mode: 'copy',
          displayLabel,
          iconMarkup,
          value,
        });
      } else {
        items.push({
          mode: 'qr',
          displayLabel,
          iconMarkup,
          value: '',
          qrImage,
          templateId: `extra-qr-tpl-${idx}`,
        });
      }
    } else if (platform.behavior === 'qr') {
      const hasQrImg = qrCount < MAX_EXTRA_QR_IMAGES && isSafeQrImage(qrImage);
      const hasVal = value.length > 0;
      if (!hasVal && !hasQrImg) {
        continue;
      }
      if (hasQrImg) {
        qrCount += 1;
      }
      items.push({
        mode: 'qr',
        displayLabel,
        iconMarkup,
        value,
        qrImage: hasQrImg ? qrImage : '',
        templateId: hasQrImg ? `extra-qr-tpl-${idx}` : '',
      });
    }
  }

  return items;
}

export function hasExtraLinks(client) {
  return collectRenderableItems(client).length > 0;
}

export function hasExtraQrItems(client) {
  const items = collectRenderableItems(client);
  return items.some((item) => item.mode === 'qr' || item.mode === 'copy_and_qr');
}

export function renderExtraLinksSection(client) {
  const items = collectRenderableItems(client);
  if (items.length === 0) {
    return '';
  }

  const rows = items.map((item) => {
    if (item.mode === 'open') {
      const targetAttrs = item.openInNewTab
        ? ' target="_blank" rel="noopener noreferrer"'
        : '';
      return `<a class="nfc-extra-item nfc-extra-open" href="${escapeHtml(item.url)}"${targetAttrs}>${item.iconMarkup}<span class="nfc-extra-label">${escapeHtml(item.displayLabel)}</span></a>`;
    }

    if (item.mode === 'copy') {
      return `<button type="button" class="nfc-extra-item nfc-extra-copy" data-extra-action="copy" data-copy-value="${escapeHtml(item.value)}">${item.iconMarkup}<span class="nfc-extra-text"><span class="nfc-extra-label">${escapeHtml(item.displayLabel)}</span><span class="nfc-extra-value">${escapeHtml(item.value)}</span></span><span class="nfc-extra-action-label" aria-live="polite">Copy</span></button>`;
    }

    if (item.mode === 'qr') {
      const tplAttr = item.templateId
        ? ` data-qr-template="${escapeHtml(item.templateId)}"`
        : '';
      const valAttr = item.value
        ? ` data-qr-value="${escapeHtml(item.value)}"`
        : '';
      return `<button type="button" class="nfc-extra-item nfc-extra-qr" data-extra-action="open-extra-qr" data-qr-title="${escapeHtml(item.displayLabel)}"${tplAttr}${valAttr}>${item.iconMarkup}<span class="nfc-extra-label">${escapeHtml(item.displayLabel)}</span><span class="nfc-extra-action-label">QR</span></button>`;
    }

    // mode === 'copy_and_qr'
    const qrIconMarkup = renderIcon('qr-code', 'nfc-icon');
    return `<div class="nfc-extra-row-split"><button type="button" class="nfc-extra-item nfc-extra-copy" data-extra-action="copy" data-copy-value="${escapeHtml(item.value)}">${item.iconMarkup}<span class="nfc-extra-text"><span class="nfc-extra-label">${escapeHtml(item.displayLabel)}</span><span class="nfc-extra-value">${escapeHtml(item.value)}</span></span><span class="nfc-extra-action-label" aria-live="polite">Copy</span></button><button type="button" class="nfc-extra-qr-trigger" aria-label="Show ${escapeHtml(item.displayLabel)} QR code" title="Show ${escapeHtml(item.displayLabel)} QR code" data-extra-action="open-extra-qr" data-qr-title="${escapeHtml(item.displayLabel)}" data-qr-template="${escapeHtml(item.templateId)}" data-qr-value="${escapeHtml(item.value)}">${qrIconMarkup}</button></div>`;
  });

  return `<section class="nfc-extra-links" aria-label="More links">${rows.join('')}</section>`;
}

export function renderExtraQrDialog(client) {
  const items = collectRenderableItems(client);
  const hasQr = items.some(
    (item) => item.mode === 'qr' || item.mode === 'copy_and_qr'
  );
  if (!hasQr) {
    return '';
  }

  const templates = items
    .filter((item) => item.templateId && item.qrImage)
    .map(
      (item) =>
        `  <template id="${escapeHtml(item.templateId)}"><img class="nfc-extra-qr-img" src="${escapeHtml(item.qrImage)}" alt="${escapeHtml(item.displayLabel)} QR code"></template>`
    )
    .join('\n');

  const templatesBlock = templates ? `\n${templates}` : '';

  return `<div class="nfc-qr-dialog" id="extra-qr-dialog" hidden role="dialog" aria-modal="true" aria-labelledby="extra-qr-title">
    <div class="nfc-qr-panel">
      <h2 class="nfc-qr-title" id="extra-qr-title">QR Code</h2>
      <div class="nfc-qr-code" id="extra-qr-code-container"></div>
      <p class="nfc-qr-url" id="extra-qr-value" hidden></p>
      <div class="nfc-qr-actions">
        <button type="button" class="nfc-util-btn" id="extra-qr-copy-btn" data-extra-action="copy-dialog" hidden>${renderIcon('copy', 'nfc-icon')}<span class="nfc-copy-label" aria-live="polite">Copy</span></button>
        <button type="button" class="nfc-util-btn" data-extra-action="close-extra-qr"><span>Close</span></button>
      </div>
    </div>
  </div>${templatesBlock}`;
}
