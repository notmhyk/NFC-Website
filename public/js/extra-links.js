(function () {
  'use strict';

  var dialog = document.getElementById('extra-qr-dialog');
  var titleEl = document.getElementById('extra-qr-title');
  var qrContainer = document.getElementById('extra-qr-code-container');
  var valueEl = document.getElementById('extra-qr-value');
  var dialogCopyBtn = document.getElementById('extra-qr-copy-btn');

  var lastFocused = null;
  var currentDialogCopyValue = '';
  var dialogCopyTimer = null;
  var buttonTimers = typeof WeakMap === 'function' ? new WeakMap() : null;
  var TPL_ID_RE = /^extra-qr-tpl-\d+$/;
  var QR_IMG_SRC_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

  function fallbackCopy(text) {
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_err) {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }

  function copyText(text, onSuccess) {
    if (!text) {
      return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(text)
        .then(onSuccess)
        .catch(function () {
          if (fallbackCopy(text)) {
            onSuccess();
          }
        });
    } else if (fallbackCopy(text)) {
      onSuccess();
    }
  }

  function showRowCopyFeedback(button) {
    var labelEl = button.querySelector('.nfc-extra-action-label');
    if (!labelEl) {
      return;
    }
    labelEl.textContent = 'Copied';
    var prevTimer = buttonTimers ? buttonTimers.get(button) : null;
    if (prevTimer) {
      window.clearTimeout(prevTimer);
    }
    var timerId = window.setTimeout(function () {
      labelEl.textContent = 'Copy';
      if (buttonTimers) {
        buttonTimers.delete(button);
      }
    }, 2000);
    if (buttonTimers) {
      buttonTimers.set(button, timerId);
    }
  }

  function resetDialogCopyLabel() {
    if (dialogCopyTimer) {
      window.clearTimeout(dialogCopyTimer);
      dialogCopyTimer = null;
    }
    if (!dialogCopyBtn) {
      return;
    }
    var labelEl = dialogCopyBtn.querySelector('.nfc-copy-label');
    if (labelEl) {
      labelEl.textContent = 'Copy';
    }
  }

  function showDialogCopyFeedback() {
    if (!dialogCopyBtn) {
      return;
    }
    var labelEl = dialogCopyBtn.querySelector('.nfc-copy-label') || dialogCopyBtn;
    labelEl.textContent = 'Copied';
    if (dialogCopyTimer) {
      window.clearTimeout(dialogCopyTimer);
    }
    dialogCopyTimer = window.setTimeout(function () {
      labelEl.textContent = 'Copy';
      dialogCopyTimer = null;
    }, 2000);
  }

  function clearContainer(el) {
    if (!el) {
      return;
    }
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function openExtraQrDialog(trigger) {
    if (!dialog || !qrContainer) {
      return;
    }

    lastFocused = trigger || document.activeElement;

    var qrTitle = trigger.getAttribute('data-qr-title') || 'QR Code';
    var tplId = trigger.getAttribute('data-qr-template') || '';
    var qrValue = trigger.getAttribute('data-qr-value') || '';

    if (titleEl) {
      titleEl.textContent = qrTitle;
    }

    clearContainer(qrContainer);

    var rendered = false;
    if (tplId && TPL_ID_RE.test(tplId)) {
      var tpl = document.getElementById(tplId);
      if (tpl && tpl.tagName === 'TEMPLATE' && tpl.content) {
        var tplImg = tpl.content.querySelector('img.nfc-extra-qr-img');
        var src = tplImg ? tplImg.getAttribute('src') || '' : '';
        if (tplImg && QR_IMG_SRC_RE.test(src)) {
          var img = document.createElement('img');
          img.className = 'nfc-extra-qr-img';
          img.src = src;
          img.alt = tplImg.getAttribute('alt') || qrTitle + ' QR code';
          qrContainer.appendChild(img);
          rendered = true;
        }
      }
    }

    if (!rendered && qrValue && typeof window.generateQrSvg === 'function') {
      try {
        qrContainer.innerHTML = window.generateQrSvg(qrValue, 220);
        rendered = true;
      } catch (_err) {
        clearContainer(qrContainer);
        rendered = false;
      }
    }

    if (rendered) {
      qrContainer.hidden = false;
    } else {
      clearContainer(qrContainer);
      qrContainer.hidden = true;
    }

    resetDialogCopyLabel();
    if (qrValue) {
      currentDialogCopyValue = qrValue;
      if (valueEl) {
        valueEl.textContent = qrValue;
        valueEl.hidden = false;
      }
      if (dialogCopyBtn) {
        dialogCopyBtn.hidden = false;
      }
    } else {
      currentDialogCopyValue = '';
      if (valueEl) {
        valueEl.textContent = '';
        valueEl.hidden = true;
      }
      if (dialogCopyBtn) {
        dialogCopyBtn.hidden = true;
      }
    }

    dialog.hidden = false;
    document.body.style.overflow = 'hidden';

    var closeBtn = dialog.querySelector('[data-extra-action="close-extra-qr"]');
    if (closeBtn && typeof closeBtn.focus === 'function') {
      closeBtn.focus();
    }
  }

  function closeExtraQrDialog() {
    if (!dialog || dialog.hidden) {
      return;
    }
    dialog.hidden = true;
    document.body.style.overflow = '';
    resetDialogCopyLabel();
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
    lastFocused = null;
  }

  document.addEventListener('click', function (event) {
    if (dialog && !dialog.hidden && event.target === dialog) {
      closeExtraQrDialog();
      return;
    }

    var target =
      event.target && typeof event.target.closest === 'function'
        ? event.target.closest('[data-extra-action]')
        : null;
    if (!target) {
      return;
    }

    var action = target.getAttribute('data-extra-action');
    if (action === 'copy') {
      var copyValue = target.getAttribute('data-copy-value') || '';
      if (copyValue) {
        copyText(copyValue, function () {
          showRowCopyFeedback(target);
        });
      }
    } else if (action === 'open-extra-qr') {
      openExtraQrDialog(target);
    } else if (action === 'close-extra-qr') {
      closeExtraQrDialog();
    } else if (action === 'copy-dialog') {
      if (currentDialogCopyValue) {
        copyText(currentDialogCopyValue, showDialogCopyFeedback);
      }
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && dialog && !dialog.hidden) {
      event.preventDefault();
      closeExtraQrDialog();
    }
  });
})();
