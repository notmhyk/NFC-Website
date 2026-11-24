(function () {
  'use strict';

  const form = document.getElementById('login-form');
  const passwordInput = document.getElementById('password');
  const errorBox = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit');

  if (!form || !passwordInput || !errorBox || !submitBtn) {
    return;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.hidden = true;
  }

  function formatRetryAfter(seconds) {
    const total = Math.max(1, Math.ceil(seconds));
    if (total < 60) {
      return total === 1 ? '1 second' : total + ' seconds';
    }
    const mins = Math.ceil(total / 60);
    return mins === 1 ? '1 minute' : mins + ' minutes';
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    clearError();

    const password = passwordInput.value;
    if (!password) {
      showError('Enter your password.');
      passwordInput.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ password: password })
      });

      let data = null;
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }

      if (response.ok) {
        window.location.href = '/admin/';
        return;
      }

      let message = (data && typeof data.error === 'string' && data.error)
        ? data.error
        : 'Sign in failed. Please try again.';

      if (data && typeof data.retryAfter === 'number' && data.retryAfter > 0) {
        message += ' Try again in ' + formatRetryAfter(data.retryAfter) + '.';
      }

      showError(message);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
      passwordInput.focus();
      passwordInput.select();
    } catch (_) {
      showError('Network error. Check your connection and try again.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
    }
  });
})();
