// Admin UI module for "More Platforms & Links" (77 typed platforms across 8 categories).
// Exposes window.AdminExtraLinks:
//   init, populate, read, validateClientSide, clearErrors, showError, renderPreviewHtml.
(function () {
  'use strict';

  var MAX_EXTRA_LINKS = 30;
  var MAX_EXTRA_QR_IMAGES = 5;
  var MAX_QR_DIM = 400;
  var MAX_QR_CHARS = 150000;
  var QR_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

  var containerEl = null;
  var addButtonEl = null;
  var sectionErrorEl = null;
  var onChangeCb = null;
  var nextRowId = 1;
  var initialized = false;

  // --- Helpers ---

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function iconHtml(name, className) {
    if (typeof window.renderIcon === 'function') {
      return window.renderIcon(name, className || 'icon');
    }
    return '';
  }

  function isSafeQrImageDataUrl(value) {
    return (
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= MAX_QR_CHARS &&
      QR_DATA_URL_REGEX.test(value)
    );
  }

  function formatByteSizeFromDataUrl(dataUrl) {
    if (!dataUrl) return '';
    var commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return '';
    var b64Len = dataUrl.length - commaIdx - 1;
    var bytes = Math.round((b64Len * 3) / 4);
    if (bytes < 1024) return bytes + ' B';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function getPlatformInfo(type) {
    if (typeof window.getPlatform === 'function') {
      return window.getPlatform(type);
    }
    return null;
  }

  function supportsQr(platform) {
    return Boolean(
      platform && (platform.behavior === 'copy_or_qr' || platform.behavior === 'qr')
    );
  }

  function getBehaviorNote(behavior) {
    switch (behavior) {
      case 'open':
        return 'Opens link';
      case 'copy':
        return 'Tap to copy';
      case 'copy_or_qr':
        return 'Copy and/or QR popup';
      case 'qr':
        return 'QR popup';
      default:
        return '';
    }
  }

  function getValuePlaceholder(platform) {
    if (!platform) {
      return 'Value (link, username, or ID)';
    }
    switch (platform.inputMode) {
      case 'digits_phone':
        return '639175550142';
      case 'signal_phone_or_url':
        return '639175550142 or https://signal.me/...';
      case 'url_only':
        return 'https://...';
      case 'mastodon':
        return '@user@instance.social or https://...';
      case 'skype_handle':
        return 'live:username';
      case 'cashtag_or_url':
        return '$cashtag or https://cash.app/...';
      case 'waze_query_or_url':
        return 'Address or https://waze.com/ul?...';
      case 'numeric_id_or_url':
        return platform.type === 'discord_user'
          ? '123456789012345678 or https://...'
          : '123456789 or https://...';
      case 'subdomain_or_url':
        return 'username or https://...';
      case 'handle_or_url':
        return 'username or https://...';
      case 'copy_text':
        return platform.type === 'copy_value' ? 'Text to copy' : 'ID, gamertag, or handle';
      case 'optional_copy_text':
        return platform.behavior === 'qr'
          ? 'Optional text or URL for QR'
          : 'Optional account/ID to copy';
      default:
        return 'Enter value';
    }
  }

  function getLabelPlaceholder(platform) {
    if (platform && typeof platform.labelPlaceholder === 'string' && platform.labelPlaceholder) {
      return platform.labelPlaceholder;
    }
    return 'Optional custom label';
  }

  function notifyChange() {
    if (typeof onChangeCb === 'function') {
      onChangeCb();
    }
  }

  function getAllCards() {
    if (!containerEl) return [];
    return Array.prototype.slice.call(containerEl.querySelectorAll('.extra-link-card'));
  }

  function syncAddButtonState() {
    if (!addButtonEl) return;
    addButtonEl.disabled = getAllCards().length >= MAX_EXTRA_LINKS;
  }

  function readCardData(card) {
    var typeEl = card.querySelector('.extra-link-type');
    var valueEl = card.querySelector('.extra-link-value');
    var labelEl = card.querySelector('.extra-link-label');
    var type = typeEl ? typeEl.value.trim() : '';
    var value = valueEl ? valueEl.value.trim() : '';
    var label = labelEl ? labelEl.value.trim() : '';
    var qrImage = typeof card._qrImage === 'string' ? card._qrImage.trim() : '';

    return {
      type: type,
      value: value,
      label: label,
      qr_image: qrImage,
    };
  }

  function isRowEmpty(data) {
    return !data.type && !data.value && !data.label && !data.qr_image;
  }

  function getNonEmptyEntries() {
    var cards = getAllCards();
    var entries = [];
    for (var i = 0; i < cards.length; i += 1) {
      var data = readCardData(cards[i]);
      if (!isRowEmpty(data)) {
        entries.push({ card: cards[i], data: data });
      }
    }
    return entries;
  }

  function countOtherQrImages(excludeCard) {
    var cards = getAllCards();
    var count = 0;
    for (var i = 0; i < cards.length; i += 1) {
      if (cards[i] === excludeCard) continue;
      if (typeof cards[i]._qrImage === 'string' && cards[i]._qrImage.length > 0) {
        count += 1;
      }
    }
    return count;
  }

  // --- Row UI Helpers ---

  function setRowError(card, message, focusFieldSelector) {
    var errEl = card.querySelector('.extra-link-error');
    if (errEl) {
      errEl.textContent = message || '';
      errEl.hidden = !message;
    }
    card.classList.toggle('has-error', Boolean(message));

    var typeEl = card.querySelector('.extra-link-type');
    var valueEl = card.querySelector('.extra-link-value');
    var labelEl = card.querySelector('.extra-link-label');
    var inputs = [typeEl, valueEl, labelEl];
    for (var i = 0; i < inputs.length; i += 1) {
      if (!inputs[i]) continue;
      inputs[i].classList.remove('is-invalid');
      inputs[i].removeAttribute('aria-invalid');
    }

    if (message && focusFieldSelector) {
      var target = card.querySelector(focusFieldSelector);
      if (target) {
        target.classList.add('is-invalid');
        target.setAttribute('aria-invalid', 'true');
      }
    }
  }

  function clearRowError(card) {
    setRowError(card, '', null);
  }

  function buildPlatformSelect(selectedType) {
    var select = document.createElement('select');
    select.className = 'input extra-link-type';
    select.setAttribute('aria-label', 'Platform');

    var defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = 'Select a platform...';
    select.appendChild(defaultOpt);

    var categories = Array.isArray(window.PLATFORM_CATEGORIES)
      ? window.PLATFORM_CATEGORIES
      : [];
    var platforms = Array.isArray(window.PLATFORMS) ? window.PLATFORMS : [];

    for (var c = 0; c < categories.length; c += 1) {
      var catName = categories[c];
      var group = document.createElement('optgroup');
      group.label = catName;

      for (var p = 0; p < platforms.length; p += 1) {
        if (platforms[p].category !== catName) continue;
        var opt = document.createElement('option');
        opt.value = platforms[p].type;
        opt.textContent = platforms[p].name;
        group.appendChild(opt);
      }

      if (group.children.length > 0) {
        select.appendChild(group);
      }
    }

    if (selectedType && getPlatformInfo(selectedType)) {
      select.value = selectedType;
    }

    return select;
  }

  function syncQrPreviewUI(card) {
    var previewWrap = card.querySelector('.extra-link-qr-preview');
    var thumbImg = card.querySelector('.extra-link-qr-thumb');
    var removeBtn = card.querySelector('[data-extra-action="remove-qr"]');
    var metaEl = card.querySelector('.extra-link-qr-meta');

    if (isSafeQrImageDataUrl(card._qrImage)) {
      if (thumbImg) thumbImg.src = card._qrImage;
      if (previewWrap) previewWrap.hidden = false;
      if (removeBtn) removeBtn.hidden = false;
      if (metaEl) {
        metaEl.textContent =
          'QR image ready (' + formatByteSizeFromDataUrl(card._qrImage) + ').';
      }
    } else {
      card._qrImage = '';
      if (thumbImg) thumbImg.removeAttribute('src');
      if (previewWrap) previewWrap.hidden = true;
      if (removeBtn) removeBtn.hidden = true;
      if (metaEl) {
        metaEl.textContent = 'Optional QR image (auto-resized to max 400x400px JPEG).';
      }
    }
  }

  function syncRowUI(card) {
    var typeEl = card.querySelector('.extra-link-type');
    var hintEl = card.querySelector('.extra-link-hint');
    var valueEl = card.querySelector('.extra-link-value');
    var labelEl = card.querySelector('.extra-link-label');
    var qrRow = card.querySelector('.extra-link-qr-row');
    var qrInput = card.querySelector('.extra-link-qr-input');

    var type = typeEl ? typeEl.value.trim() : '';
    var platform = getPlatformInfo(type);

    if (platform) {
      var note = getBehaviorNote(platform.behavior);
      if (hintEl) {
        hintEl.textContent = note ? note + ' - ' + platform.hint : platform.hint;
      }
      if (valueEl) {
        valueEl.placeholder = getValuePlaceholder(platform);
      }
      if (labelEl) {
        labelEl.placeholder = getLabelPlaceholder(platform);
      }
      if (supportsQr(platform)) {
        if (qrRow) qrRow.hidden = false;
      } else {
        if (qrRow) qrRow.hidden = true;
        card._qrImage = '';
        if (qrInput) qrInput.value = '';
      }
    } else {
      if (hintEl) {
        hintEl.textContent = 'Select a platform above to see formatting instructions.';
      }
      if (valueEl) {
        valueEl.placeholder = getValuePlaceholder(null);
      }
      if (labelEl) {
        labelEl.placeholder = getLabelPlaceholder(null);
      }
      if (qrRow) qrRow.hidden = true;
      card._qrImage = '';
      if (qrInput) qrInput.value = '';
    }

    syncQrPreviewUI(card);
  }

  function createRow(item) {
    var safeItem = item && typeof item === 'object' ? item : {};
    var rowId = nextRowId;
    nextRowId += 1;

    var card = document.createElement('div');
    card.className = 'extra-link-card';
    card.dataset.extraRowId = String(rowId);
    card._qrImage = isSafeQrImageDataUrl(safeItem.qr_image) ? safeItem.qr_image.trim() : '';

    // Top row: platform picker + remove button
    var topRow = document.createElement('div');
    topRow.className = 'extra-link-top';

    var selectEl = buildPlatformSelect(typeof safeItem.type === 'string' ? safeItem.type.trim() : '');

    var removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-outline repeatable-row-remove';
    removeBtn.dataset.extraAction = 'remove';
    removeBtn.setAttribute('aria-label', 'Remove platform link');
    removeBtn.innerHTML = iconHtml('trash', 'icon');

    topRow.appendChild(selectEl);
    topRow.appendChild(removeBtn);

    // Dynamic behavior note + input hint
    var hintEl = document.createElement('p');
    hintEl.className = 'field-hint extra-link-hint';

    // Value + optional label inputs
    var fieldsWrap = document.createElement('div');
    fieldsWrap.className = 'extra-link-fields';

    var valueInput = document.createElement('input');
    valueInput.type = 'text';
    valueInput.className = 'input extra-link-value';
    valueInput.maxLength = 300;
    valueInput.autocomplete = 'off';
    valueInput.value = typeof safeItem.value === 'string' ? safeItem.value : '';
    valueInput.setAttribute('aria-label', 'Platform link value');

    var labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'input extra-link-label';
    labelInput.maxLength = 60;
    labelInput.autocomplete = 'off';
    labelInput.value = typeof safeItem.label === 'string' ? safeItem.label : '';
    labelInput.setAttribute('aria-label', 'Optional custom label');

    fieldsWrap.appendChild(valueInput);
    fieldsWrap.appendChild(labelInput);

    // QR Image Uploader (shown only for copy_or_qr and qr platforms)
    var qrRow = document.createElement('div');
    qrRow.className = 'extra-link-qr-row';
    qrRow.hidden = true;

    var qrPreview = document.createElement('div');
    qrPreview.className = 'extra-link-qr-preview';
    qrPreview.hidden = true;

    var qrThumb = document.createElement('img');
    qrThumb.className = 'extra-link-qr-thumb';
    qrThumb.alt = 'QR code preview';
    qrThumb.width = 48;
    qrThumb.height = 48;
    qrPreview.appendChild(qrThumb);

    var qrControls = document.createElement('div');
    qrControls.className = 'extra-link-qr-controls';

    var qrButtons = document.createElement('div');
    qrButtons.className = 'extra-link-qr-buttons';

    var qrInputId = 'extra-qr-input-' + rowId;
    var qrFileInput = document.createElement('input');
    qrFileInput.type = 'file';
    qrFileInput.id = qrInputId;
    qrFileInput.accept = 'image/*';
    qrFileInput.className = 'sr-only extra-link-qr-input';

    var qrFileLabel = document.createElement('label');
    qrFileLabel.htmlFor = qrInputId;
    qrFileLabel.className = 'btn btn-outline btn-sm';
    qrFileLabel.textContent = 'Upload QR Image';

    var qrRemoveBtn = document.createElement('button');
    qrRemoveBtn.type = 'button';
    qrRemoveBtn.className = 'btn btn-outline btn-sm';
    qrRemoveBtn.dataset.extraAction = 'remove-qr';
    qrRemoveBtn.textContent = 'Remove QR';
    qrRemoveBtn.hidden = true;

    qrButtons.appendChild(qrFileInput);
    qrButtons.appendChild(qrFileLabel);
    qrButtons.appendChild(qrRemoveBtn);

    var qrMeta = document.createElement('p');
    qrMeta.className = 'field-hint extra-link-qr-meta';

    qrControls.appendChild(qrButtons);
    qrControls.appendChild(qrMeta);

    qrRow.appendChild(qrPreview);
    qrRow.appendChild(qrControls);

    // Per-row inline error
    var errorEl = document.createElement('p');
    errorEl.className = 'field-error extra-link-error';
    errorEl.hidden = true;

    card.appendChild(topRow);
    card.appendChild(hintEl);
    card.appendChild(fieldsWrap);
    card.appendChild(qrRow);
    card.appendChild(errorEl);

    syncRowUI(card);
    return card;
  }

  // --- QR Image Canvas Resizing ---

  function handleQrFileUpload(card, fileInput) {
    clearRowError(card);

    var file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;

    if (!file.type || file.type.indexOf('image/') !== 0) {
      fileInput.value = '';
      setRowError(card, 'Please choose an image file (JPG, PNG, or WebP).', null);
      return;
    }

    if (countOtherQrImages(card) >= MAX_EXTRA_QR_IMAGES) {
      fileInput.value = '';
      setRowError(
        card,
        'A maximum of ' + MAX_EXTRA_QR_IMAGES + ' uploaded QR code images is allowed.',
        null
      );
      return;
    }

    var objectUrl = URL.createObjectURL(file);
    var img = new Image();

    img.onload = function () {
      URL.revokeObjectURL(objectUrl);

      var srcW = img.naturalWidth || img.width;
      var srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) {
        fileInput.value = '';
        setRowError(card, 'Could not read QR image dimensions.', null);
        return;
      }

      var scale = Math.min(1, MAX_QR_DIM / Math.max(srcW, srcH));
      var dstW = Math.max(1, Math.round(srcW * scale));
      var dstH = Math.max(1, Math.round(srcH * scale));

      var canvas = document.createElement('canvas');
      canvas.width = dstW;
      canvas.height = dstH;
      var ctx = canvas.getContext('2d');
      if (!ctx) {
        fileInput.value = '';
        setRowError(card, 'Canvas is not available in this browser.', null);
        return;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dstW, dstH);
      ctx.drawImage(img, 0, 0, dstW, dstH);

      var qualities = [0.85, 0.75, 0.65];
      var dataUrl = '';
      for (var q = 0; q < qualities.length; q += 1) {
        dataUrl = canvas.toDataURL('image/jpeg', qualities[q]);
        if (dataUrl.length <= MAX_QR_CHARS) {
          break;
        }
      }

      if (!isSafeQrImageDataUrl(dataUrl)) {
        fileInput.value = '';
        setRowError(
          card,
          'QR image is still too large after compression. Choose a smaller image.',
          null
        );
        return;
      }

      card._qrImage = dataUrl;
      syncQrPreviewUI(card);
      notifyChange();
    };

    img.onerror = function () {
      URL.revokeObjectURL(objectUrl);
      fileInput.value = '';
      setRowError(card, 'Could not decode QR image. Choose a valid JPG, PNG, or WebP.', null);
    };

    img.src = objectUrl;
  }

  // --- Public API Methods ---

  function init(options) {
    var opts = options || {};
    containerEl = opts.container || null;
    addButtonEl = opts.addButton || null;
    sectionErrorEl = opts.errorEl || null;
    onChangeCb = typeof opts.onChange === 'function' ? opts.onChange : null;

    if (initialized || !containerEl || !addButtonEl) {
      syncAddButtonState();
      return;
    }
    initialized = true;

    addButtonEl.addEventListener('click', function () {
      if (getAllCards().length >= MAX_EXTRA_LINKS) return;
      var row = createRow({});
      containerEl.appendChild(row);
      syncAddButtonState();
      var selectEl = row.querySelector('.extra-link-type');
      if (selectEl) selectEl.focus();
    });

    containerEl.addEventListener('click', function (event) {
      var btn = event.target.closest('button[data-extra-action]');
      if (!btn) return;

      var card = btn.closest('.extra-link-card');
      if (!card) return;

      var action = btn.dataset.extraAction;
      if (action === 'remove') {
        card.remove();
        syncAddButtonState();
        notifyChange();
      } else if (action === 'remove-qr') {
        card._qrImage = '';
        var fileInput = card.querySelector('.extra-link-qr-input');
        if (fileInput) fileInput.value = '';
        clearRowError(card);
        syncQrPreviewUI(card);
        notifyChange();
      }
    });

    containerEl.addEventListener('change', function (event) {
      var target = event.target;
      if (!target) return;
      var card = target.closest('.extra-link-card');
      if (!card) return;

      if (target.classList.contains('extra-link-type')) {
        clearRowError(card);
        syncRowUI(card);
        notifyChange();
      } else if (target.classList.contains('extra-link-qr-input')) {
        handleQrFileUpload(card, target);
      }
    });

    containerEl.addEventListener('input', function (event) {
      var target = event.target;
      if (!target) return;
      var card = target.closest('.extra-link-card');
      if (!card) return;

      if (card.classList.contains('has-error')) {
        clearRowError(card);
      }
    });

    syncAddButtonState();
  }

  function populate(extraLinksArray) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    clearErrors();

    var list = Array.isArray(extraLinksArray) ? extraLinksArray : [];
    var limit = Math.min(list.length, MAX_EXTRA_LINKS);
    for (var i = 0; i < limit; i += 1) {
      containerEl.appendChild(createRow(list[i]));
    }

    syncAddButtonState();
  }

  function read() {
    var entries = getNonEmptyEntries();
    var result = [];
    for (var i = 0; i < entries.length; i += 1) {
      result.push(entries[i].data);
    }
    return result;
  }

  function validateClientSide() {
    var entries = getNonEmptyEntries();
    var fields = {};
    var qrCount = 0;

    if (entries.length > MAX_EXTRA_LINKS) {
      fields.extra_links = 'A maximum of ' + MAX_EXTRA_LINKS + ' extra links is allowed.';
    }

    var limit = Math.min(entries.length, MAX_EXTRA_LINKS);
    for (var i = 0; i < limit; i += 1) {
      var data = entries[i].data;

      if (!data.type) {
        fields['extra_links.' + i] = 'Please select a platform.';
        continue;
      }

      if (typeof window.validateExtraLinkRow === 'function') {
        var check = window.validateExtraLinkRow(data);
        if (!check.ok) {
          fields['extra_links.' + i] = check.error || 'Invalid platform link.';
          continue;
        }
      }

      if (data.qr_image.length > 0) {
        qrCount += 1;
        if (qrCount > MAX_EXTRA_QR_IMAGES) {
          fields.extra_links =
            'A maximum of ' + MAX_EXTRA_QR_IMAGES + ' uploaded QR code images is allowed.';
        }
      }
    }

    return {
      ok: Object.keys(fields).length === 0,
      fields: fields,
    };
  }

  function clearErrors() {
    if (sectionErrorEl) {
      sectionErrorEl.textContent = '';
      sectionErrorEl.hidden = true;
    }

    var cards = getAllCards();
    for (var i = 0; i < cards.length; i += 1) {
      clearRowError(cards[i]);
    }
  }

  function appendSectionError(message) {
    if (!sectionErrorEl || !message) return;
    sectionErrorEl.textContent = sectionErrorEl.textContent
      ? sectionErrorEl.textContent + ' ' + message
      : message;
    sectionErrorEl.hidden = false;
  }

  function showError(fieldsMap) {
    if (!fieldsMap || typeof fieldsMap !== 'object') return;

    if (fieldsMap.extra_links) {
      appendSectionError(String(fieldsMap.extra_links));
    }

    var nonEmptyEntries = getNonEmptyEntries();
    var allCards = getAllCards();
    var keys = Object.keys(fieldsMap);

    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      var match = /^extra_links\.(\d+)$/.exec(key);
      if (!match) continue;

      var idx = Number(match[1]);
      var msg = String(fieldsMap[key] || '');
      if (!msg) continue;

      var entry = nonEmptyEntries[idx];
      var card = entry ? entry.card : allCards[idx];
      if (card) {
        var data = readCardData(card);
        var focusSel = !data.type ? '.extra-link-type' : '.extra-link-value';
        setRowError(card, msg, focusSel);
      } else {
        appendSectionError(msg);
      }
    }
  }

  function renderPreviewHtml(extraLinks) {
    if (!Array.isArray(extraLinks) || extraLinks.length === 0) {
      return '';
    }

    var itemsMarkup = [];
    var limit = Math.min(extraLinks.length, MAX_EXTRA_LINKS);

    for (var i = 0; i < limit; i += 1) {
      var item = extraLinks[i];
      if (!item || typeof item !== 'object') continue;

      var platform = getPlatformInfo(typeof item.type === 'string' ? item.type.trim() : '');
      if (!platform) continue;

      var value = typeof item.value === 'string' ? item.value.trim() : '';
      var label = typeof item.label === 'string' ? item.label.trim() : '';
      var displayLabel = label || platform.name;
      var qrImage = isSafeQrImageDataUrl(item.qr_image) ? item.qr_image.trim() : '';
      var hasQr = qrImage.length > 0;
      var iconMarkup = iconHtml(platform.icon, 'nfc-icon') || iconHtml('link', 'nfc-icon');

      if (platform.behavior === 'open') {
        if (!value) continue;
        itemsMarkup.push(
          '<a href="#preview-extra-link" class="nfc-extra-item nfc-extra-open" tabindex="-1">' +
            iconMarkup +
            '<span class="nfc-extra-label">' +
            escapeHtml(displayLabel) +
            '</span>' +
            '</a>'
        );
      } else if (platform.behavior === 'copy') {
        if (!value) continue;
        itemsMarkup.push(
          '<button type="button" class="nfc-extra-item nfc-extra-copy" tabindex="-1">' +
            iconMarkup +
            '<span class="nfc-extra-text">' +
            '<span class="nfc-extra-label">' +
            escapeHtml(displayLabel) +
            '</span>' +
            '<span class="nfc-extra-value">' +
            escapeHtml(value) +
            '</span>' +
            '</span>' +
            '<span class="nfc-extra-action-label">Copy</span>' +
            '</button>'
        );
      } else if (platform.behavior === 'copy_or_qr') {
        if (!value && !hasQr) continue;

        if (value && hasQr) {
          itemsMarkup.push(
            '<div class="nfc-extra-row-split">' +
              '<button type="button" class="nfc-extra-item nfc-extra-copy" tabindex="-1">' +
              iconMarkup +
              '<span class="nfc-extra-text">' +
              '<span class="nfc-extra-label">' +
              escapeHtml(displayLabel) +
              '</span>' +
              '<span class="nfc-extra-value">' +
              escapeHtml(value) +
              '</span>' +
              '</span>' +
              '<span class="nfc-extra-action-label">Copy</span>' +
              '</button>' +
              '<button type="button" class="nfc-extra-qr-trigger" tabindex="-1" aria-label="Show ' +
              escapeHtml(displayLabel) +
              ' QR code" title="Show ' +
              escapeHtml(displayLabel) +
              ' QR code">' +
              iconHtml('qr-code', 'nfc-icon') +
              '</button>' +
              '</div>'
          );
        } else if (value) {
          itemsMarkup.push(
            '<button type="button" class="nfc-extra-item nfc-extra-copy" tabindex="-1">' +
              iconMarkup +
              '<span class="nfc-extra-text">' +
              '<span class="nfc-extra-label">' +
              escapeHtml(displayLabel) +
              '</span>' +
              '<span class="nfc-extra-value">' +
              escapeHtml(value) +
              '</span>' +
              '</span>' +
              '<span class="nfc-extra-action-label">Copy</span>' +
              '</button>'
          );
        } else {
          itemsMarkup.push(
            '<button type="button" class="nfc-extra-item nfc-extra-qr" tabindex="-1">' +
              iconMarkup +
              '<span class="nfc-extra-label">' +
              escapeHtml(displayLabel) +
              '</span>' +
              '<span class="nfc-extra-action-label">QR</span>' +
              '</button>'
          );
        }
      } else if (platform.behavior === 'qr') {
        if (!value && !hasQr) continue;
        itemsMarkup.push(
          '<button type="button" class="nfc-extra-item nfc-extra-qr" tabindex="-1">' +
            iconMarkup +
            '<span class="nfc-extra-label">' +
            escapeHtml(displayLabel) +
            '</span>' +
            '<span class="nfc-extra-action-label">QR</span>' +
            '</button>'
        );
      }
    }

    if (itemsMarkup.length === 0) {
      return '';
    }

    return (
      '<section class="nfc-extra-links" aria-label="More links">' +
      itemsMarkup.join('') +
      '</section>'
    );
  }

  window.AdminExtraLinks = {
    init: init,
    populate: populate,
    read: read,
    validateClientSide: validateClientSide,
    clearErrors: clearErrors,
    showError: showError,
    renderPreviewHtml: renderPreviewHtml,
  };
})();
