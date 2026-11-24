const HTML_SECURITY_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

const INDEX_HTML = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Digital Contact Cards</title>
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/card.css">
</head>
<body>
  <main class="nfc-page">
    <section class="nfc-card nfc-status-card" data-theme="light">
      <h1 class="nfc-status-title">Digital Contact Cards</h1>
      <p class="nfc-status-message">Each card is available at its direct link, such as <code>/your-name</code>. Tap an NFC card or scan its QR code to open a profile.</p>
    </section>
  </main>
</body>
</html>`;

export function onRequestGet() {
  return new Response(INDEX_HTML, {
    status: 200,
    headers: HTML_SECURITY_HEADERS,
  });
}
