(function () {
  'use strict';

  var cardEl = document.querySelector('.nfc-card');
  var dialog = document.getElementById('qr-dialog');
  var qrContainer = document.getElementById('qr-code-container');
  var openButtons = document.querySelectorAll('[data-action="open-qr"]');
  var closeButtons = document.querySelectorAll('[data-action="close-qr"]');
  var copyButton = document.querySelector('[data-action="copy-url"]');

  if (!dialog) {
    return;
  }

  var pageUrl =
    (cardEl && cardEl.getAttribute('data-page-url')) || window.location.href;
  var lastFocused = null;
  var qrRendered = false;
  var copyResetTimer = null;

  function renderQrIfNeeded() {
    if (qrRendered || !qrContainer) {
      return;
    }
    if (typeof window.generateQrSvg === 'function') {
      try {
        qrContainer.innerHTML = window.generateQrSvg(pageUrl, 220);
        qrRendered = true;
      } catch (_err) {
        qrContainer.textContent = pageUrl;
      }
    }
  }

  function openDialog() {
    lastFocused = document.activeElement;
    renderQrIfNeeded();
    dialog.hidden = false;
    document.body.style.overflow = 'hidden';

    var focusTarget = dialog.querySelector('[data-action="close-qr"]');
    if (focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus();
    }
  }

  function closeDialog() {
    if (dialog.hidden) {
      return;
    }
    dialog.hidden = true;
    document.body.style.overflow = '';
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
  }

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

  function setCopyFeedback() {
    if (!copyButton) return;
    var label = copyButton.querySelector('.nfc-copy-label') || copyButton;
    label.textContent = 'Copied';
    if (copyResetTimer) {
      window.clearTimeout(copyResetTimer);
    }
    copyResetTimer = window.setTimeout(function () {
      label.textContent = 'Copy Link';
      copyResetTimer = null;
    }, 2000);
  }

  function handleCopy() {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(pageUrl)
        .then(setCopyFeedback)
        .catch(function () {
          if (fallbackCopy(pageUrl)) {
            setCopyFeedback();
          }
        });
    } else if (fallbackCopy(pageUrl)) {
      setCopyFeedback();
    }
  }

  for (var i = 0; i < openButtons.length; i++) {
    openButtons[i].addEventListener('click', openDialog);
  }

  for (var j = 0; j < closeButtons.length; j++) {
    closeButtons[j].addEventListener('click', closeDialog);
  }

  dialog.addEventListener('click', function (event) {
    if (event.target === dialog) {
      closeDialog();
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !dialog.hidden) {
      event.preventDefault();
      closeDialog();
    }
  });

  if (copyButton) {
    copyButton.addEventListener('click', handleCopy);
  }
})();
