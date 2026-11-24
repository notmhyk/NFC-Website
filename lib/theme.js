const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_HEX = '#141414';

function normalizeHexColor(hexColor) {
  if (typeof hexColor !== 'string') {
    return FALLBACK_HEX;
  }
  const trimmed = hexColor.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : FALLBACK_HEX;
}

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

  const rLin = linearizeChannel(r);
  const gLin = linearizeChannel(g);
  const bLin = linearizeChannel(b);

  return 0.2126 * rLin + 0.7152 * gLin + 0.0722 * bLin;
}

export function getColorThemeVars(hexColor) {
  const hex = normalizeHexColor(hexColor);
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
      accentHover: '#2A2A2A',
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
    accentHover: '#E5E5E5',
  };
}

export function buildThemeStyleAttr(theme, brandColor) {
  if (theme !== 'color') {
    return '';
  }

  const vars = getColorThemeVars(brandColor);
  return [
    `--bg:${vars.bg}`,
    `--surface:${vars.surface}`,
    `--surface-subtle:${vars.surfaceSubtle}`,
    `--text:${vars.text}`,
    `--text-muted:${vars.textMuted}`,
    `--border:${vars.border}`,
    `--accent:${vars.accent}`,
    `--accent-text:${vars.accentText}`,
    `--accent-hover:${vars.accentHover}`,
  ].join(';') + ';';
}
