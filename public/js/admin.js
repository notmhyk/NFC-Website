(function () {
  'use strict';

  const MAX_PHONES = 5;
  const MAX_EMAILS = 5;
  const MAX_CUSTOM_LINKS = 3;
  const MAX_PHOTO_DIM = 400;
  const MAX_PHOTO_CHARS = 250000;
  const SEARCH_DEBOUNCE_MS = 200;

  const SOCIAL_META = [
    { key: 'linkedin', label: 'LinkedIn', icon: 'linkedin' },
    { key: 'facebook', label: 'Facebook', icon: 'facebook' },
    { key: 'instagram', label: 'Instagram', icon: 'instagram' },
    { key: 'tiktok', label: 'TikTok', icon: 'tiktok' },
    { key: 'x', label: 'X', icon: 'x' },
    { key: 'youtube', label: 'YouTube', icon: 'youtube' }
  ];

  // Application state
  const state = {
    view: 'list', // 'list' | 'editor'
    clients: [],
    searchQuery: '',
    editingId: null,
    slugManuallyEdited: false,
    photoDataUrl: '',
    pendingDeleteClient: null,
    statusTimer: null
  };

  // DOM references
  const els = {
    brandHomeLink: document.getElementById('brand-home-link'),
    btnNewClient: document.getElementById('btn-new-client'),
    btnSignOut: document.getElementById('btn-sign-out'),
    statusBanner: document.getElementById('status-banner'),

    // List view
    viewList: document.getElementById('view-list'),
    searchInput: document.getElementById('search-input'),
    clientCount: document.getElementById('client-count'),
    clientLoading: document.getElementById('client-loading'),
    clientEmpty: document.getElementById('client-empty'),
    clientEmptyText: document.getElementById('client-empty-text'),
    btnEmptyNew: document.getElementById('btn-empty-new'),
    clientTableWrap: document.getElementById('client-table-wrap'),
    clientListBody: document.getElementById('client-list-body'),

    // Editor view
    viewEditor: document.getElementById('view-editor'),
    btnBack: document.getElementById('btn-back'),
    editorTitle: document.getElementById('editor-title'),
    fieldIsActive: document.getElementById('field-is-active'),
    fieldIsActiveLabel: document.getElementById('field-is-active-label'),
    clientForm: document.getElementById('client-form'),
    formErrorSummary: document.getElementById('form-error-summary'),

    photoPreviewBox: document.getElementById('photo-preview-box'),
    fieldPhotoInput: document.getElementById('field-photo-input'),
    btnRemovePhoto: document.getElementById('btn-remove-photo'),
    photoMeta: document.getElementById('photo-meta'),

    fieldFullName: document.getElementById('field-full-name'),
    fieldSlug: document.getElementById('field-slug'),
    slugPreview: document.getElementById('slug-preview'),
    fieldTitle: document.getElementById('field-title'),
    fieldCompany: document.getElementById('field-company'),
    fieldBio: document.getElementById('field-bio'),
    bioCount: document.getElementById('bio-count'),

    phonesList: document.getElementById('phones-list'),
    btnAddPhone: document.getElementById('btn-add-phone'),
    emailsList: document.getElementById('emails-list'),
    btnAddEmail: document.getElementById('btn-add-email'),

    fieldWebsite: document.getElementById('field-website'),
    fieldAddress: document.getElementById('field-address'),
    fieldMapsUrl: document.getElementById('field-maps-url'),

    customLinksList: document.getElementById('custom-links-list'),
    btnAddLink: document.getElementById('btn-add-link'),

    brandColorGroup: document.getElementById('brand-color-group'),
    fieldBrandColorPicker: document.getElementById('field-brand-color-picker'),
    fieldBrandColor: document.getElementById('field-brand-color'),

    btnSaveClient: document.getElementById('btn-save-client'),
    btnCancelEdit: document.getElementById('btn-cancel-edit'),

    previewUrl: document.getElementById('preview-url'),
    livePreviewRoot: document.getElementById('live-preview-root'),

    // Delete dialog
    deleteDialog: document.getElementById('delete-dialog'),
    deleteDialogBody: document.getElementById('delete-dialog-body'),
    btnConfirmDelete: document.getElementById('btn-confirm-delete'),
    btnCancelDelete: document.getElementById('btn-cancel-delete')
  };

  // --- Utilities ---

  function iconHtml(name, className) {
    if (typeof window.renderIcon === 'function') {
      return window.renderIcon(name, className || 'icon');
    }
    return '';
  }

  function hydrateStaticIcons() {
    const nodes = document.querySelectorAll('[data-icon]');
    for (let i = 0; i < nodes.length; i += 1) {
      const name = nodes[i].getAttribute('data-icon');
      nodes[i].innerHTML = iconHtml(name, 'icon');
    }
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugify(text) {
    return String(text || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/g, '');
  }

  function getInitials(fullName) {
    const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'NC';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatByteSizeFromDataUrl(dataUrl) {
    if (!dataUrl) return '';
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return '';
    const b64Len = dataUrl.length - commaIdx - 1;
    const bytes = Math.round((b64Len * 3) / 4);
    if (bytes < 1024) return bytes + ' B';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function isValidHexColor(hex) {
    return /^#[0-9a-fA-F]{6}$/.test(String(hex || ''));
  }

  function isSafePhotoDataUrl(value) {
    return typeof value === 'string' &&
      value.length > 0 &&
      value.length <= MAX_PHOTO_CHARS &&
      /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
  }

  function formatDisplayUrl(url) {
    return String(url || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
  }

  function showStatus(message, type) {
    if (state.statusTimer) {
      clearTimeout(state.statusTimer);
      state.statusTimer = null;
    }
    els.statusBanner.textContent = message;
    els.statusBanner.className = 'status-banner' +
      (type === 'success' ? ' status-banner-success' : '') +
      (type === 'error' ? ' status-banner-error' : '');
    els.statusBanner.hidden = false;

    state.statusTimer = setTimeout(function () {
      els.statusBanner.hidden = true;
      els.statusBanner.textContent = '';
    }, 4000);
  }

  // --- Color Theme Computation (Exact Parity with lib/theme.js) ---

  function linearizeChannel(channel255) {
    const srgb = channel255 / 255;
    return srgb <= 0.04045
      ? srgb / 12.92
      : Math.pow((srgb + 0.055) / 1.055, 2.4);
  }

  function getRelativeLuminance(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (
      0.2126 * linearizeChannel(r) +
      0.7152 * linearizeChannel(g) +
      0.0722 * linearizeChannel(b)
    );
  }

  function getColorThemeVars(hexColor) {
    const hex = isValidHexColor(hexColor) ? hexColor : '#141414';
    const luminance = getRelativeLuminance(hex);

    if (luminance > 0.1791) {
      return {
        bg: hex,
        surface: hex,
        surfaceSubtle: 'rgba(0, 0, 0, 0.08)',
        text: '#000000',
        textMuted: 'rgba(0, 0, 0, 0.85)',
        border: 'rgba(0, 0, 0, 0.24)',
        accent: '#111111',
        accentText: '#FFFFFF',
        accentHover: '#2A2A2A'
      };
    }

    return {
      bg: hex,
      surface: hex,
      surfaceSubtle: 'rgba(255, 255, 255, 0.10)',
      text: '#FFFFFF',
      textMuted: 'rgba(255, 255, 255, 0.90)',
      border: 'rgba(255, 255, 255, 0.28)',
      accent: '#FFFFFF',
      accentText: '#111111',
      accentHover: '#E5E5E5'
    };
  }

  function buildThemeStyleAttr(theme, brandColor) {
    if (theme !== 'color') return '';
    const v = getColorThemeVars(brandColor);
    return [
      '--bg:' + v.bg,
      '--surface:' + v.surface,
      '--surface-subtle:' + v.surfaceSubtle,
      '--text:' + v.text,
      '--text-muted:' + v.textMuted,
      '--border:' + v.border,
      '--accent:' + v.accent,
      '--accent-text:' + v.accentText,
      '--accent-hover:' + v.accentHover
    ].join(';') + ';';
  }

  // --- API Helpers ---

  async function apiFetch(url, options) {
    const opts = Object.assign({ credentials: 'same-origin' }, options || {});
    const response = await fetch(url, opts);

    if (response.status === 401) {
      window.location.href = '/admin/login';
      throw new Error('Unauthorized');
    }

    let data = null;
    try {
      data = await response.json();
    } catch (_) {
      data = null;
    }

    return { ok: response.ok, status: response.status, data: data };
  }

  async function checkSession() {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
      if (res.status === 401) {
        window.location.href = '/admin/login';
        return false;
      }
      return res.ok;
    } catch (_) {
      return true;
    }
  }

  async function handleSignOut() {
    els.btnSignOut.disabled = true;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } catch (_) {
      // Redirect regardless
    }
    window.location.href = '/admin/login';
  }

  // --- View Switching ---

  function showListView() {
    state.view = 'list';
    state.editingId = null;
    els.viewEditor.hidden = true;
    els.viewList.hidden = false;
    loadClients(state.searchQuery);
  }

  function showEditorView(client) {
    state.view = 'editor';
    els.viewList.hidden = true;
    els.viewEditor.hidden = false;
    populateForm(client || null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // --- Client List View ---

  async function loadClients(query) {
    els.clientLoading.hidden = false;
    els.clientEmpty.hidden = true;
    els.clientTableWrap.hidden = true;

    const q = String(query || '').trim();
    const url = q ? '/api/clients?q=' + encodeURIComponent(q) : '/api/clients';

    try {
      const res = await apiFetch(url, { method: 'GET' });
      els.clientLoading.hidden = true;

      if (!res.ok || !res.data || !Array.isArray(res.data.clients)) {
        showStatus('Could not load clients. Please refresh the page.', 'error');
        return;
      }

      state.clients = res.data.clients;
      renderClientList();
    } catch (err) {
      if (err && err.message === 'Unauthorized') return;
      els.clientLoading.hidden = true;
      showStatus('Network error while loading clients.', 'error');
    }
  }

  function renderClientList() {
    const clients = state.clients;
    const count = clients.length;
    const hasQuery = Boolean(state.searchQuery.trim());

    els.clientCount.textContent = count === 1 ? '1 client' : count + ' clients';

    if (count === 0) {
      els.clientTableWrap.hidden = true;
      els.clientEmpty.hidden = false;
      els.clientEmptyText.textContent = hasQuery
        ? 'No clients match "' + state.searchQuery.trim() + '".'
        : 'No clients yet. Create your first NFC card to get started.';
      els.btnEmptyNew.hidden = hasQuery;
      return;
    }

    els.clientEmpty.hidden = true;
    els.clientTableWrap.hidden = false;
    els.clientListBody.innerHTML = '';

    const fragment = document.createDocumentFragment();

    for (let i = 0; i < clients.length; i += 1) {
      const client = clients[i];
      const tr = document.createElement('tr');
      tr.dataset.clientId = String(client.id);

      // Cell 1: Client info
      const tdClient = document.createElement('td');
      tdClient.className = 'cell-client';

      const cellWrap = document.createElement('div');
      cellWrap.className = 'client-cell';

      if (isSafePhotoDataUrl(client.photo)) {
        const img = document.createElement('img');
        img.className = 'client-avatar';
        img.src = client.photo;
        img.alt = client.full_name;
        cellWrap.appendChild(img);
      } else {
        const fallback = document.createElement('div');
        fallback.className = 'client-avatar client-avatar-fallback';
        fallback.setAttribute('aria-hidden', 'true');
        fallback.textContent = getInitials(client.full_name);
        cellWrap.appendChild(fallback);
      }

      const infoDiv = document.createElement('div');
      infoDiv.className = 'client-info';

      const nameDiv = document.createElement('div');
      nameDiv.className = 'client-name';
      nameDiv.textContent = client.full_name;
      infoDiv.appendChild(nameDiv);

      const metaDiv = document.createElement('div');
      metaDiv.className = 'client-meta';

      const slugLink = document.createElement('a');
      slugLink.className = 'client-slug-link';
      slugLink.href = '/' + encodeURIComponent(client.slug);
      slugLink.target = '_blank';
      slugLink.rel = 'noopener noreferrer';
      slugLink.textContent = '/' + client.slug;
      metaDiv.appendChild(slugLink);

      const roleParts = [client.title, client.company].filter(Boolean);
      if (roleParts.length > 0) {
        const roleSpan = document.createElement('span');
        roleSpan.textContent = roleParts.join(' - ');
        metaDiv.appendChild(roleSpan);
      }

      infoDiv.appendChild(metaDiv);
      cellWrap.appendChild(infoDiv);
      tdClient.appendChild(cellWrap);
      tr.appendChild(tdClient);

      // Cell 2: Views
      const tdViews = document.createElement('td');
      tdViews.className = 'cell-views';
      const viewsSpan = document.createElement('span');
      viewsSpan.className = 'views-readout';
      viewsSpan.innerHTML = iconHtml('eye', 'icon');
      const viewsNum = document.createElement('span');
      viewsNum.textContent = String(Number(client.views) || 0);
      viewsSpan.appendChild(viewsNum);
      tdViews.appendChild(viewsSpan);
      tr.appendChild(tdViews);

      // Cell 3: Status toggle
      const tdStatus = document.createElement('td');
      tdStatus.className = 'cell-status';

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'toggle-control';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(client.is_active);
      checkbox.dataset.action = 'toggle-status';
      checkbox.dataset.clientId = String(client.id);
      checkbox.setAttribute('aria-label', 'Toggle active status for ' + client.full_name);

      const statusText = document.createElement('span');
      statusText.textContent = client.is_active ? 'Active' : 'Disabled';

      toggleLabel.appendChild(checkbox);
      toggleLabel.appendChild(statusText);
      tdStatus.appendChild(toggleLabel);
      tr.appendChild(tdStatus);

      // Cell 4: Actions
      const tdActions = document.createElement('td');
      tdActions.className = 'cell-actions';

      const actionsDiv = document.createElement('div');
      actionsDiv.className = 'row-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-outline btn-sm';
      copyBtn.dataset.action = 'copy-link';
      copyBtn.dataset.slug = client.slug;
      copyBtn.setAttribute('aria-label', 'Copy link for ' + client.full_name);
      copyBtn.innerHTML = '<span class="btn-icon">' + iconHtml('copy', 'icon') + '</span><span class="btn-label">Copy Link</span>';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-outline btn-sm';
      editBtn.dataset.action = 'edit-client';
      editBtn.dataset.clientId = String(client.id);
      editBtn.setAttribute('aria-label', 'Edit ' + client.full_name);
      editBtn.innerHTML = '<span class="btn-icon">' + iconHtml('edit', 'icon') + '</span><span>Edit</span>';

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger-outline btn-sm';
      deleteBtn.dataset.action = 'delete-client';
      deleteBtn.dataset.clientId = String(client.id);
      deleteBtn.setAttribute('aria-label', 'Delete ' + client.full_name);
      deleteBtn.innerHTML = '<span class="btn-icon">' + iconHtml('trash', 'icon') + '</span><span>Delete</span>';

      actionsDiv.appendChild(copyBtn);
      actionsDiv.appendChild(editBtn);
      actionsDiv.appendChild(deleteBtn);
      tdActions.appendChild(actionsDiv);
      tr.appendChild(tdActions);

      fragment.appendChild(tr);
    }

    els.clientListBody.appendChild(fragment);
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }

  async function handleCopyLink(button) {
    const slug = button.dataset.slug || '';
    const fullUrl = window.location.origin + '/' + slug;
    const labelEl = button.querySelector('.btn-label');

    try {
      await copyTextToClipboard(fullUrl);
      if (labelEl) {
        labelEl.textContent = 'Copied';
        setTimeout(function () {
          labelEl.textContent = 'Copy Link';
        }, 1800);
      }
    } catch (_) {
      showStatus('Could not copy link. URL: ' + fullUrl, 'error');
    }
  }

  async function handleToggleStatus(checkbox) {
    const id = Number(checkbox.dataset.clientId);
    const nextActive = checkbox.checked;
    const labelSpan = checkbox.nextElementSibling;
    checkbox.disabled = true;

    try {
      const res = await apiFetch('/api/clients/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive })
      });

      if (!res.ok) {
        checkbox.checked = !nextActive;
        showStatus((res.data && res.data.error) || 'Could not update status.', 'error');
      } else {
        if (labelSpan) {
          labelSpan.textContent = nextActive ? 'Active' : 'Disabled';
        }
        const match = state.clients.find(function (c) { return c.id === id; });
        if (match) match.is_active = nextActive;
      }
    } catch (err) {
      if (err && err.message === 'Unauthorized') return;
      checkbox.checked = !nextActive;
      showStatus('Network error while updating status.', 'error');
    } finally {
      checkbox.disabled = false;
    }
  }

  async function handleEditClick(clientId) {
    try {
      const res = await apiFetch('/api/clients/' + clientId, { method: 'GET' });
      if (!res.ok || !res.data || !res.data.client) {
        showStatus((res.data && res.data.error) || 'Could not load client.', 'error');
        return;
      }
      showEditorView(res.data.client);
    } catch (err) {
      if (err && err.message === 'Unauthorized') return;
      showStatus('Network error while loading client.', 'error');
    }
  }

  function openDeleteDialog(client) {
    state.pendingDeleteClient = client;
    els.deleteDialogBody.textContent =
      'Delete "' + client.full_name + '" (/' + client.slug + ')? This cannot be undone.';
    els.deleteDialog.hidden = false;
    els.btnCancelDelete.focus();
  }

  function closeDeleteDialog() {
    state.pendingDeleteClient = null;
    els.deleteDialog.hidden = true;
    els.btnConfirmDelete.disabled = false;
    els.btnConfirmDelete.textContent = 'Delete';
  }

  async function confirmDeleteClient() {
    if (!state.pendingDeleteClient) return;
    const target = state.pendingDeleteClient;
    els.btnConfirmDelete.disabled = true;
    els.btnConfirmDelete.textContent = 'Deleting...';

    try {
      const res = await apiFetch('/api/clients/' + target.id, { method: 'DELETE' });
      if (!res.ok) {
        showStatus((res.data && res.data.error) || 'Could not delete client.', 'error');
        closeDeleteDialog();
        return;
      }
      closeDeleteDialog();
      showStatus('Deleted ' + target.full_name + '.', 'success');
      loadClients(state.searchQuery);
    } catch (err) {
      if (err && err.message === 'Unauthorized') return;
      showStatus('Network error while deleting client.', 'error');
      closeDeleteDialog();
    }
  }

  // --- Repeatable Rows ---

  function createPhoneRow(label, number) {
    const row = document.createElement('div');
    row.className = 'repeatable-row';

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'input repeatable-label-input';
    labelInput.setAttribute('list', 'phone-label-presets');
    labelInput.maxLength = 30;
    labelInput.placeholder = 'Mobile';
    labelInput.value = label || '';
    labelInput.setAttribute('aria-label', 'Phone label');

    const numInput = document.createElement('input');
    numInput.type = 'tel';
    numInput.className = 'input repeatable-value-input';
    numInput.maxLength = 30;
    numInput.placeholder = '+63 917 555 0142';
    numInput.value = number || '';
    numInput.setAttribute('aria-label', 'Phone number');

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-outline repeatable-row-remove';
    removeBtn.dataset.action = 'remove-row';
    removeBtn.setAttribute('aria-label', 'Remove phone');
    removeBtn.innerHTML = iconHtml('trash', 'icon');

    row.appendChild(labelInput);
    row.appendChild(numInput);
    row.appendChild(removeBtn);
    return row;
  }

  function createEmailRow(label, address) {
    const row = document.createElement('div');
    row.className = 'repeatable-row';

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'input repeatable-label-input';
    labelInput.setAttribute('list', 'email-label-presets');
    labelInput.maxLength = 30;
    labelInput.placeholder = 'Work';
    labelInput.value = label || '';
    labelInput.setAttribute('aria-label', 'Email label');

    const addrInput = document.createElement('input');
    addrInput.type = 'email';
    addrInput.className = 'input repeatable-value-input';
    addrInput.maxLength = 120;
    addrInput.placeholder = 'name@company.com';
    addrInput.value = address || '';
    addrInput.setAttribute('aria-label', 'Email address');

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-outline repeatable-row-remove';
    removeBtn.dataset.action = 'remove-row';
    removeBtn.setAttribute('aria-label', 'Remove email');
    removeBtn.innerHTML = iconHtml('trash', 'icon');

    row.appendChild(labelInput);
    row.appendChild(addrInput);
    row.appendChild(removeBtn);
    return row;
  }

  function createCustomLinkRow(label, url) {
    const row = document.createElement('div');
    row.className = 'repeatable-row';

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'input repeatable-label-input';
    labelInput.maxLength = 60;
    labelInput.placeholder = 'Portfolio';
    labelInput.value = label || '';
    labelInput.setAttribute('aria-label', 'Link label');

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'input repeatable-value-input';
    urlInput.maxLength = 300;
    urlInput.placeholder = 'https://example.com';
    urlInput.value = url || '';
    urlInput.setAttribute('aria-label', 'Link URL');

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-outline repeatable-row-remove';
    removeBtn.dataset.action = 'remove-row';
    removeBtn.setAttribute('aria-label', 'Remove custom link');
    removeBtn.innerHTML = iconHtml('trash', 'icon');

    row.appendChild(labelInput);
    row.appendChild(urlInput);
    row.appendChild(removeBtn);
    return row;
  }

  function syncRepeatableLimits() {
    els.btnAddPhone.disabled = els.phonesList.children.length >= MAX_PHONES;
    els.btnAddEmail.disabled = els.emailsList.children.length >= MAX_EMAILS;
    els.btnAddLink.disabled = els.customLinksList.children.length >= MAX_CUSTOM_LINKS;
  }

  // --- Form Populate & Read ---

  function getSelectedTheme() {
    const checked = els.clientForm.querySelector('input[name="theme"]:checked');
    return checked ? checked.value : 'light';
  }

  function setSelectedTheme(theme) {
    const val = (theme === 'dark' || theme === 'color') ? theme : 'light';
    const radio = els.clientForm.querySelector('input[name="theme"][value="' + val + '"]');
    if (radio) radio.checked = true;
    updateColorFieldEmphasis();
  }

  function updateColorFieldEmphasis() {
    const isColor = getSelectedTheme() === 'color';
    els.brandColorGroup.classList.toggle('is-muted', !isColor);
  }

  function updatePhotoPreviewUI() {
    els.photoPreviewBox.innerHTML = '';
    if (isSafePhotoDataUrl(state.photoDataUrl)) {
      const img = document.createElement('img');
      img.src = state.photoDataUrl;
      img.alt = 'Client photo preview';
      els.photoPreviewBox.appendChild(img);
      els.btnRemovePhoto.hidden = false;
      els.photoMeta.textContent = 'Ready (' + formatByteSizeFromDataUrl(state.photoDataUrl) + ').';
    } else {
      state.photoDataUrl = '';
      els.photoPreviewBox.textContent = getInitials(els.fieldFullName.value);
      els.btnRemovePhoto.hidden = true;
      els.photoMeta.textContent = 'Resized automatically to max 400x400px JPEG.';
    }
  }

  function updateSlugPreviewUI() {
    const currentSlug = els.fieldSlug.value.trim() || slugify(els.fieldFullName.value) || 'client-slug';
    const urlText = window.location.origin + '/' + currentSlug;
    els.slugPreview.textContent = 'Card URL: ' + urlText;
    els.previewUrl.textContent = '/' + currentSlug;
  }

  function updateBioCountUI() {
    els.bioCount.textContent = els.fieldBio.value.length + ' / 280';
  }

  function populateForm(client) {
    clearFormErrors();

    state.editingId = client ? client.id : null;
    state.slugManuallyEdited = Boolean(client && client.slug);
    state.photoDataUrl = (client && isSafePhotoDataUrl(client.photo)) ? client.photo : '';

    els.editorTitle.textContent = client ? 'Edit Client' : 'New Client';
    els.fieldIsActive.checked = client ? Boolean(client.is_active) : true;
    els.fieldIsActiveLabel.textContent = els.fieldIsActive.checked ? 'Active' : 'Disabled';

    els.fieldPhotoInput.value = '';
    els.fieldFullName.value = (client && client.full_name) || '';
    els.fieldSlug.value = (client && client.slug) || '';
    els.fieldTitle.value = (client && client.title) || '';
    els.fieldCompany.value = (client && client.company) || '';
    els.fieldBio.value = (client && client.bio) || '';
    els.fieldWebsite.value = (client && client.website) || '';
    els.fieldAddress.value = (client && client.address) || '';
    els.fieldMapsUrl.value = (client && client.maps_url) || '';

    // Phones
    els.phonesList.innerHTML = '';
    const phones = (client && Array.isArray(client.phones)) ? client.phones : [];
    if (phones.length > 0) {
      phones.slice(0, MAX_PHONES).forEach(function (p) {
        els.phonesList.appendChild(createPhoneRow(p.label, p.number));
      });
    } else {
      els.phonesList.appendChild(createPhoneRow('Mobile', ''));
    }

    // Emails
    els.emailsList.innerHTML = '';
    const emails = (client && Array.isArray(client.emails)) ? client.emails : [];
    if (emails.length > 0) {
      emails.slice(0, MAX_EMAILS).forEach(function (e) {
        els.emailsList.appendChild(createEmailRow(e.label, e.address));
      });
    } else {
      els.emailsList.appendChild(createEmailRow('Work', ''));
    }

    // Socials
    const socials = (client && client.socials && typeof client.socials === 'object') ? client.socials : {};
    const socialInputs = els.clientForm.querySelectorAll('[data-social]');
    for (let i = 0; i < socialInputs.length; i += 1) {
      const key = socialInputs[i].getAttribute('data-social');
      socialInputs[i].value = socials[key] || '';
    }

    // Custom links
    els.customLinksList.innerHTML = '';
    const customLinks = (client && Array.isArray(client.custom_links)) ? client.custom_links : [];
    customLinks.slice(0, MAX_CUSTOM_LINKS).forEach(function (link) {
      els.customLinksList.appendChild(createCustomLinkRow(link.label, link.url));
    });

    // Extra platform links
    if (window.AdminExtraLinks && typeof window.AdminExtraLinks.populate === 'function') {
      window.AdminExtraLinks.populate(client && Array.isArray(client.extra_links) ? client.extra_links : []);
    }

    // Appearance
    const color = (client && isValidHexColor(client.brand_color)) ? client.brand_color : '#141414';
    els.fieldBrandColor.value = color;
    els.fieldBrandColorPicker.value = color;
    setSelectedTheme((client && client.theme) || 'light');

    syncRepeatableLimits();
    updatePhotoPreviewUI();
    updateSlugPreviewUI();
    updateBioCountUI();
    renderLivePreview();
  }

  function readFormData() {
    const phones = [];
    const phoneRows = els.phonesList.querySelectorAll('.repeatable-row');
    for (let i = 0; i < phoneRows.length; i += 1) {
      const label = phoneRows[i].querySelector('.repeatable-label-input').value.trim();
      const number = phoneRows[i].querySelector('.repeatable-value-input').value.trim();
      if (number) {
        phones.push({ label: label || 'Phone', number: number });
      }
    }

    const emails = [];
    const emailRows = els.emailsList.querySelectorAll('.repeatable-row');
    for (let i = 0; i < emailRows.length; i += 1) {
      const label = emailRows[i].querySelector('.repeatable-label-input').value.trim();
      const address = emailRows[i].querySelector('.repeatable-value-input').value.trim();
      if (address) {
        emails.push({ label: label || 'Email', address: address });
      }
    }

    const socials = {};
    const socialInputs = els.clientForm.querySelectorAll('[data-social]');
    for (let i = 0; i < socialInputs.length; i += 1) {
      const key = socialInputs[i].getAttribute('data-social');
      const val = socialInputs[i].value.trim();
      if (val) {
        socials[key] = val;
      }
    }

    const customLinks = [];
    const linkRows = els.customLinksList.querySelectorAll('.repeatable-row');
    for (let i = 0; i < linkRows.length; i += 1) {
      const label = linkRows[i].querySelector('.repeatable-label-input').value.trim();
      const url = linkRows[i].querySelector('.repeatable-value-input').value.trim();
      if (label || url) {
        customLinks.push({ label: label, url: url });
      }
    }

    const brandColor = els.fieldBrandColor.value.trim();

    return {
      full_name: els.fieldFullName.value.trim(),
      slug: els.fieldSlug.value.trim(),
      title: els.fieldTitle.value.trim(),
      company: els.fieldCompany.value.trim(),
      bio: els.fieldBio.value.trim(),
      photo: state.photoDataUrl,
      phones: phones,
      emails: emails,
      website: els.fieldWebsite.value.trim(),
      address: els.fieldAddress.value.trim(),
      maps_url: els.fieldMapsUrl.value.trim(),
      socials: socials,
      custom_links: customLinks,
      extra_links: (window.AdminExtraLinks && typeof window.AdminExtraLinks.read === 'function')
        ? window.AdminExtraLinks.read()
        : [],
      theme: getSelectedTheme(),
      brand_color: isValidHexColor(brandColor) ? brandColor : brandColor || '#141414',
      is_active: els.fieldIsActive.checked
    };
  }

  // --- Form Validation & Error Display ---

  function clearFormErrors() {
    els.formErrorSummary.hidden = true;
    els.formErrorSummary.textContent = '';

    const errorEls = els.clientForm.querySelectorAll('.field-error');
    for (let i = 0; i < errorEls.length; i += 1) {
      errorEls[i].textContent = '';
      errorEls[i].hidden = true;
    }

    const invalidInputs = els.clientForm.querySelectorAll('.is-invalid');
    for (let i = 0; i < invalidInputs.length; i += 1) {
      invalidInputs[i].classList.remove('is-invalid');
      invalidInputs[i].removeAttribute('aria-invalid');
    }

    if (window.AdminExtraLinks && typeof window.AdminExtraLinks.clearErrors === 'function') {
      window.AdminExtraLinks.clearErrors();
    }
  }

  function clearSingleFieldError(fieldKey) {
    const errEl = els.clientForm.querySelector('[data-error-for="' + fieldKey + '"]');
    if (errEl) {
      errEl.textContent = '';
      errEl.hidden = true;
    }
  }

  function showFormErrors(summaryMessage, fieldsMap) {
    clearFormErrors();

    const entries = fieldsMap && typeof fieldsMap === 'object' ? Object.entries(fieldsMap) : [];
    const summaryLines = [];

    if (summaryMessage) {
      summaryLines.push(summaryMessage);
    }

    for (let i = 0; i < entries.length; i += 1) {
      const key = entries[i][0];
      const msg = String(entries[i][1] || '');
      if (!msg) continue;

      if (window.AdminExtraLinks && (key === 'extra_links' || key.indexOf('extra_links.') === 0)) {
        summaryLines.push(key + ': ' + msg);
        continue;
      }

      let targetErr = null;
      if (/^[a-z0-9_.]+$/i.test(key)) {
        targetErr = els.clientForm.querySelector('[data-error-for="' + key + '"]');
        if (!targetErr && key.indexOf('.') !== -1) {
          const rootKey = key.split('.')[0];
          targetErr = els.clientForm.querySelector('[data-error-for="' + rootKey + '"]');
        }
      }

      if (targetErr) {
        targetErr.textContent = targetErr.textContent ? targetErr.textContent + ' ' + msg : msg;
        targetErr.hidden = false;

        const fieldWrap = targetErr.closest('.field');
        if (fieldWrap) {
          const input = fieldWrap.querySelector('input.input, textarea.input');
          if (input) {
            input.classList.add('is-invalid');
            input.setAttribute('aria-invalid', 'true');
          }
        }
      }

      summaryLines.push(key + ': ' + msg);
    }

    if (window.AdminExtraLinks && typeof window.AdminExtraLinks.showError === 'function') {
      window.AdminExtraLinks.showError(fieldsMap);
    }

    if (summaryLines.length > 0) {
      els.formErrorSummary.textContent = summaryLines.join(' | ');
      els.formErrorSummary.hidden = false;
      const scrollBehavior = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        ? 'auto'
        : 'smooth';
      els.formErrorSummary.scrollIntoView({ behavior: scrollBehavior, block: 'nearest' });
    }
  }

  // --- Photo Resize on Canvas ---

  function handlePhotoUpload(file) {
    clearSingleFieldError('photo');

    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      showFormErrors('', { photo: 'Please choose an image file (JPG, PNG, or WebP).' });
      els.fieldPhotoInput.value = '';
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = function () {
      URL.revokeObjectURL(objectUrl);

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) {
        showFormErrors('', { photo: 'Could not read image dimensions.' });
        return;
      }

      const scale = Math.min(1, MAX_PHOTO_DIM / Math.max(srcW, srcH));
      const dstW = Math.max(1, Math.round(srcW * scale));
      const dstH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = dstW;
      canvas.height = dstH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        showFormErrors('', { photo: 'Canvas is not available in this browser.' });
        return;
      }

      // Fill white so transparent PNGs compress cleanly as JPEG
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dstW, dstH);
      ctx.drawImage(img, 0, 0, dstW, dstH);

      let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      if (dataUrl.length > MAX_PHOTO_CHARS) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.7);
      }
      if (dataUrl.length > MAX_PHOTO_CHARS) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.6);
      }
      if (dataUrl.length > MAX_PHOTO_CHARS) {
        showFormErrors('', { photo: 'Image is still too large after compression. Choose a smaller photo.' });
        return;
      }

      state.photoDataUrl = dataUrl;
      updatePhotoPreviewUI();
      renderLivePreview();
    };

    img.onerror = function () {
      URL.revokeObjectURL(objectUrl);
      els.fieldPhotoInput.value = '';
      showFormErrors('', { photo: 'Could not decode image file. Choose a valid JPG, PNG, or WebP.' });
    };

    img.src = objectUrl;
  }

  // --- Live Preview Renderer (Exact CONTRACT.md Section 10 Structure) ---

  function renderLivePreview() {
    const data = readFormData();
    const displayName = data.full_name || 'Your Name';
    const roleParts = [data.title, data.company].filter(Boolean);
    const themeAttr = escapeHtml(data.theme);
    const styleAttr = buildThemeStyleAttr(data.theme, data.brand_color);

    const parts = [];
    parts.push(
      '<article class="nfc-card" data-theme="' + themeAttr + '"' +
      (styleAttr ? ' style="' + escapeHtml(styleAttr) + '"' : '') +
      '>'
    );

    // Header
    parts.push('<header class="nfc-header">');
    if (isSafePhotoDataUrl(data.photo)) {
      parts.push(
        '<img class="nfc-avatar" src="' + escapeHtml(data.photo) + '" alt="Portrait of ' + escapeHtml(displayName) + '" width="72" height="72">'
      );
    } else {
      parts.push(
        '<div class="nfc-avatar nfc-avatar-fallback" aria-hidden="true">' +
        escapeHtml(getInitials(displayName)) +
        '</div>'
      );
    }
    parts.push('<div class="nfc-identity">');
    parts.push('<h2 class="nfc-name">' + escapeHtml(displayName) + '</h2>');
    if (roleParts.length > 0) {
      parts.push('<p class="nfc-role">' + escapeHtml(roleParts.join(' \u00B7 ')) + '</p>');
    }
    if (data.bio) {
      parts.push('<p class="nfc-bio">' + escapeHtml(data.bio) + '</p>');
    }
    parts.push('</div>');
    parts.push('</header>');

    // Primary Save Contact button
    parts.push(
      '<a href="#preview-save" class="nfc-save-btn" tabindex="-1">' +
      iconHtml('download', 'nfc-icon') +
      '<span>Save Contact</span>' +
      '</a>'
    );

    // Quick Actions
    const quickActions = [];
    if (data.phones.length > 0) {
      quickActions.push({ icon: 'phone', label: 'Call' });
      quickActions.push({ icon: 'message', label: 'Text' });
    }
    if (data.emails.length > 0) {
      quickActions.push({ icon: 'mail', label: 'Email' });
    }
    if (data.socials.whatsapp) {
      quickActions.push({ icon: 'whatsapp', label: 'WhatsApp' });
    }
    if (data.socials.messenger) {
      quickActions.push({ icon: 'messenger', label: 'Messenger' });
    }

    if (quickActions.length > 0) {
      parts.push('<nav class="nfc-quick-actions" aria-label="Quick actions">');
      for (let i = 0; i < quickActions.length; i += 1) {
        parts.push(
          '<a href="#preview-action" class="nfc-action-btn" tabindex="-1">' +
          iconHtml(quickActions[i].icon, 'nfc-icon') +
          '<span>' + escapeHtml(quickActions[i].label) + '</span>' +
          '</a>'
        );
      }
      parts.push('</nav>');
    }

    // Contact Details
    const detailRows = [];
    for (let i = 0; i < data.phones.length; i += 1) {
      detailRows.push({
        label: data.phones[i].label || 'Phone',
        value: data.phones[i].number,
        isLink: true
      });
    }
    for (let i = 0; i < data.emails.length; i += 1) {
      detailRows.push({
        label: data.emails[i].label || 'Email',
        value: data.emails[i].address,
        isLink: true
      });
    }
    if (data.website) {
      detailRows.push({
        label: 'Website',
        value: formatDisplayUrl(data.website),
        isLink: true
      });
    }
    if (data.address) {
      detailRows.push({
        label: 'Address',
        value: data.address,
        isLink: false
      });
    }

    if (detailRows.length > 0) {
      parts.push('<section class="nfc-details" aria-label="Contact details">');
      for (let i = 0; i < detailRows.length; i += 1) {
        const valueMarkup = detailRows[i].isLink
          ? '<a href="#preview-detail" class="nfc-detail-value nfc-detail-link" tabindex="-1">' + escapeHtml(detailRows[i].value) + '</a>'
          : '<span class="nfc-detail-value">' + escapeHtml(detailRows[i].value) + '</span>';
        parts.push(
          '<div class="nfc-detail-row">' +
          '<span class="nfc-detail-label">' + escapeHtml(detailRows[i].label) + '</span>' +
          valueMarkup +
          '</div>'
        );
      }
      parts.push('</section>');
    }

    // Social Links + Website icon
    const socialButtons = [];
    for (let i = 0; i < SOCIAL_META.length; i += 1) {
      const item = SOCIAL_META[i];
      if (data.socials[item.key]) {
        socialButtons.push(item);
      }
    }
    if (data.website) {
      socialButtons.push({ key: 'website', label: 'Website', icon: 'globe' });
    }

    if (socialButtons.length > 0) {
      parts.push('<section class="nfc-socials" aria-label="Social links">');
      for (let i = 0; i < socialButtons.length; i += 1) {
        parts.push(
          '<a href="#preview-social" class="nfc-social-btn" tabindex="-1" aria-label="' +
          escapeHtml(socialButtons[i].label) +
          '" title="' + escapeHtml(socialButtons[i].label) + '">' +
          iconHtml(socialButtons[i].icon, 'nfc-icon') +
          '</a>'
        );
      }
      parts.push('</section>');
    }

    // Custom Links
    const validCustomLinks = data.custom_links.filter(function (l) {
      return l.label || l.url;
    });
    if (validCustomLinks.length > 0) {
      parts.push('<section class="nfc-custom-links" aria-label="Links">');
      for (let i = 0; i < validCustomLinks.length; i += 1) {
        const label = validCustomLinks[i].label || formatDisplayUrl(validCustomLinks[i].url) || 'Link';
        parts.push(
          '<a href="#preview-link" class="nfc-custom-link" tabindex="-1">' +
          iconHtml('link', 'nfc-icon') +
          '<span class="nfc-custom-link-label">' + escapeHtml(label) + '</span>' +
          '</a>'
        );
      }
      parts.push('</section>');
    }

    // Extra Platform Links
    if (window.AdminExtraLinks && typeof window.AdminExtraLinks.renderPreviewHtml === 'function') {
      const extraLinksMarkup = window.AdminExtraLinks.renderPreviewHtml(data.extra_links);
      if (extraLinksMarkup) {
        parts.push(extraLinksMarkup);
      }
    }

    // Utilities (Google Maps + Show QR)
    parts.push('<section class="nfc-utilities" aria-label="Card utilities">');
    if (data.maps_url) {
      parts.push(
        '<a href="#preview-maps" class="nfc-util-btn" tabindex="-1">' +
        iconHtml('map-pin', 'nfc-icon') +
        '<span>Directions</span>' +
        '</a>'
      );
    }
    parts.push(
      '<button type="button" class="nfc-util-btn" tabindex="-1">' +
      iconHtml('qr-code', 'nfc-icon') +
      '<span>QR Code</span>' +
      '</button>'
    );
    parts.push('</section>');

    parts.push('</article>');

    els.livePreviewRoot.innerHTML = parts.join('');
  }

  // --- Save Client ---

  async function handleFormSubmit(event) {
    event.preventDefault();
    clearFormErrors();

    const payload = readFormData();

    if (!payload.full_name) {
      showFormErrors('Please fix the highlighted fields.', {
        full_name: 'Full name is required.'
      });
      els.fieldFullName.focus();
      return;
    }

    if (window.AdminExtraLinks && typeof window.AdminExtraLinks.validateClientSide === 'function') {
      const extraValidation = window.AdminExtraLinks.validateClientSide();
      if (!extraValidation.ok) {
        showFormErrors('Please fix the highlighted link fields.', extraValidation.fields);
        return;
      }
    }

    // When creating without a custom slug, omit empty slug so API auto-generates cleanly
    if (!state.editingId && !payload.slug) {
      delete payload.slug;
    }

    const isEditing = state.editingId !== null;
    const url = isEditing ? '/api/clients/' + state.editingId : '/api/clients';
    const method = isEditing ? 'PUT' : 'POST';

    els.btnSaveClient.disabled = true;
    els.btnSaveClient.textContent = 'Saving...';

    try {
      const res = await apiFetch(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errMsg = (res.data && res.data.error) || 'Could not save client.';
        const fields = (res.data && res.data.fields) || {};
        showFormErrors(errMsg, fields);
        return;
      }

      const savedName = (res.data && res.data.client && res.data.client.full_name) || payload.full_name;
      showStatus(isEditing ? 'Updated ' + savedName + '.' : 'Created ' + savedName + '.', 'success');
      showListView();
    } catch (err) {
      if (err && err.message === 'Unauthorized') return;
      showFormErrors('Network error while saving client. Please try again.', {});
    } finally {
      els.btnSaveClient.disabled = false;
      els.btnSaveClient.textContent = 'Save Client';
    }
  }

  // --- Event Binding ---

  function bindEvents() {
    els.brandHomeLink.addEventListener('click', function (event) {
      event.preventDefault();
      if (state.view !== 'list') {
        showListView();
      }
    });

    els.btnNewClient.addEventListener('click', function () {
      showEditorView(null);
    });

    els.btnEmptyNew.addEventListener('click', function () {
      showEditorView(null);
    });

    els.btnSignOut.addEventListener('click', handleSignOut);

    els.btnBack.addEventListener('click', showListView);
    els.btnCancelEdit.addEventListener('click', showListView);

    // Debounced live search
    let searchTimer = null;
    els.searchInput.addEventListener('input', function () {
      state.searchQuery = els.searchInput.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        loadClients(state.searchQuery);
      }, SEARCH_DEBOUNCE_MS);
    });

    // Delegated table events
    els.clientListBody.addEventListener('click', function (event) {
      const target = event.target.closest('button[data-action]');
      if (!target) return;

      const action = target.dataset.action;
      if (action === 'copy-link') {
        handleCopyLink(target);
      } else if (action === 'edit-client') {
        handleEditClick(Number(target.dataset.clientId));
      } else if (action === 'delete-client') {
        const id = Number(target.dataset.clientId);
        const client = state.clients.find(function (c) { return c.id === id; });
        if (client) openDeleteDialog(client);
      }
    });

    els.clientListBody.addEventListener('change', function (event) {
      const target = event.target;
      if (target && target.dataset && target.dataset.action === 'toggle-status') {
        handleToggleStatus(target);
      }
    });

    // Delete dialog events
    els.btnConfirmDelete.addEventListener('click', confirmDeleteClient);
    els.btnCancelDelete.addEventListener('click', closeDeleteDialog);
    els.deleteDialog.addEventListener('click', function (event) {
      if (event.target === els.deleteDialog) {
        closeDeleteDialog();
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !els.deleteDialog.hidden) {
        closeDeleteDialog();
      }
    });

    // Editor status checkbox label
    els.fieldIsActive.addEventListener('change', function () {
      els.fieldIsActiveLabel.textContent = els.fieldIsActive.checked ? 'Active' : 'Disabled';
    });

    // Photo upload & remove
    els.fieldPhotoInput.addEventListener('change', function () {
      const file = els.fieldPhotoInput.files && els.fieldPhotoInput.files[0];
      handlePhotoUpload(file);
    });

    els.btnRemovePhoto.addEventListener('click', function () {
      state.photoDataUrl = '';
      els.fieldPhotoInput.value = '';
      clearSingleFieldError('photo');
      updatePhotoPreviewUI();
      renderLivePreview();
    });

    // Full name -> slug auto-generation & monogram update
    els.fieldFullName.addEventListener('input', function () {
      if (!state.editingId && !state.slugManuallyEdited) {
        els.fieldSlug.value = slugify(els.fieldFullName.value);
      }
      if (!state.photoDataUrl) {
        updatePhotoPreviewUI();
      }
      updateSlugPreviewUI();
    });

    els.fieldSlug.addEventListener('input', function () {
      const val = els.fieldSlug.value.trim();
      if (!state.editingId && val === '') {
        state.slugManuallyEdited = false;
      } else {
        state.slugManuallyEdited = true;
      }
      updateSlugPreviewUI();
    });

    els.fieldBio.addEventListener('input', updateBioCountUI);

    // Repeatable buttons
    els.btnAddPhone.addEventListener('click', function () {
      if (els.phonesList.children.length >= MAX_PHONES) return;
      const row = createPhoneRow('', '');
      els.phonesList.appendChild(row);
      syncRepeatableLimits();
      row.querySelector('.repeatable-value-input').focus();
    });

    els.btnAddEmail.addEventListener('click', function () {
      if (els.emailsList.children.length >= MAX_EMAILS) return;
      const row = createEmailRow('', '');
      els.emailsList.appendChild(row);
      syncRepeatableLimits();
      row.querySelector('.repeatable-value-input').focus();
    });

    els.btnAddLink.addEventListener('click', function () {
      if (els.customLinksList.children.length >= MAX_CUSTOM_LINKS) return;
      const row = createCustomLinkRow('', '');
      els.customLinksList.appendChild(row);
      syncRepeatableLimits();
      row.querySelector('.repeatable-label-input').focus();
    });

    // Remove repeatable row (delegated)
    els.clientForm.addEventListener('click', function (event) {
      const btn = event.target.closest('button[data-action="remove-row"]');
      if (!btn) return;
      const row = btn.closest('.repeatable-row');
      if (row) {
        row.remove();
        syncRepeatableLimits();
        renderLivePreview();
      }
    });

    // Sync color picker <-> hex input
    els.fieldBrandColorPicker.addEventListener('input', function () {
      els.fieldBrandColor.value = els.fieldBrandColorPicker.value.toUpperCase();
      renderLivePreview();
    });

    els.fieldBrandColor.addEventListener('input', function () {
      const val = els.fieldBrandColor.value.trim();
      if (isValidHexColor(val)) {
        els.fieldBrandColorPicker.value = val;
      }
      renderLivePreview();
    });

    // Theme radios + any form input/change updates live preview
    els.clientForm.addEventListener('input', function (event) {
      const target = event.target;
      if (target && target.classList && target.classList.contains('is-invalid')) {
        target.classList.remove('is-invalid');
        target.removeAttribute('aria-invalid');
      }
      renderLivePreview();
    });

    els.clientForm.addEventListener('change', function (event) {
      if (event.target && event.target.name === 'theme') {
        updateColorFieldEmphasis();
      }
      renderLivePreview();
    });

    // Prevent navigation when clicking links inside live preview
    els.livePreviewRoot.addEventListener('click', function (event) {
      event.preventDefault();
    });

    els.clientForm.addEventListener('submit', handleFormSubmit);
  }

  // --- Init ---

  async function init() {
    hydrateStaticIcons();
    if (window.AdminExtraLinks && typeof window.AdminExtraLinks.init === 'function') {
      window.AdminExtraLinks.init({
        container: document.getElementById('extra-links-list'),
        addButton: document.getElementById('btn-add-extra-link'),
        errorEl: els.clientForm.querySelector('[data-error-for="extra_links"]'),
        onChange: renderLivePreview
      });
    }
    bindEvents();
    const ok = await checkSession();
    if (!ok) return;
    loadClients('');
  }

  init();
})();
