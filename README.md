# NFC Digital Card Generator

A self-hosted digital business card app built for NFC cards and QR codes. You manage client profiles from a private `/admin` dashboard, and each client gets a public card page at `/{slug}` that opens when someone taps their NFC card or scans their QR code.

It runs on Cloudflare's free tier using Cloudflare Pages, Pages Functions, and Cloudflare D1 (SQLite). There is no R2 bucket, no frontend framework, and no build step.

## What It Includes

- **Public card pages (`/{slug}`)**: Displays a client's photo (or initials), name, title, company, bio, phone numbers, email addresses, website, office address, social links, and up to 3 custom links. Includes a **Save Contact** button that downloads a `.vcf` vCard file, quick action buttons, a Google Maps link, a built-in QR code dialog, and a view counter.
- **Themes**: Each card can use a Light theme, Dark theme, or Custom Brand Color theme with automatic contrast adjustment.
- **Private admin dashboard (`/admin`)**: Password-protected dashboard to create, search, edit, preview, enable/disable, and delete client cards. Uploaded profile photos are resized in the browser to at most 400x400 JPEG and stored directly in D1 as base64 data URLs.

## Project Structure

```text
/
  docs/
    CONTRACT.md               Shared architecture and API specification
  functions/                  Cloudflare Pages Functions (server routes)
    index.js                  Root route handler (/)
    [slug].js                 Public client card renderer (/{slug})
    admin/
      _middleware.js          Protects /admin routes using session cookie
      index.js                Serves the admin dashboard
      login.js                Serves the admin login page
    api/
      auth/
        login.js              POST /api/auth/login
        logout.js             POST /api/auth/logout
        me.js                 GET /api/auth/me
      clients/
        index.js              GET and POST /api/clients
        [id].js               GET, PUT, PATCH, and DELETE /api/clients/:id
      vcard/
        [slug].js             GET /api/vcard/:slug (.vcf download)
  lib/                        Shared server-side helper modules
    auth.js                   Session cookies, password check, rate limiting
    card-template.js          HTML templates for public cards and error pages
    icons.js                  Inline SVG icon helpers for server rendering
    theme.js                  Brand color contrast and CSS variable builder
    validation.js             Input validation, slug rules, URL helpers
    vcard.js                  RFC 2426 vCard 3.0 generator
    views.js                  Client view counter helper
  public/                     Static files served by Cloudflare Pages
    admin/
      index.html              Admin dashboard UI
      login.html              Admin login UI
    css/
      admin.css               Admin dashboard styles
      card.css                Public card and live preview styles
      tokens.css              Shared CSS variables and theme defaults
    icons/
      LICENSES.txt            Icon sources and license notices
      *.svg                   23 local SVG icons
    js/
      admin-login.js          Login form logic
      admin.js                Admin dashboard and live preview logic
      card.js                 Public card QR dialog and copy link logic
      icons.js                Inline SVG icons for browser rendering
      qr.js                   Client-side SVG QR code generator
  .dev.vars.example           Template for local secret environment variables
  .gitignore                  Excludes local secrets and Wrangler state
  README.md                   Setup and deployment guide
  schema.sql                  D1 database tables and indexes
  seed.sql                    Optional sample client records
  wrangler.toml               Cloudflare Pages and D1 configuration
```

## Setup and Deployment Guide

### Step 1: Install Node.js and Wrangler

1. Install **Node.js (LTS)** from [https://nodejs.org](https://nodejs.org).
2. Open a terminal in this project folder and install Wrangler globally (or prefix every `wrangler` command below with `npx `):

```bash
npm install -g wrangler
```

3. Log in to your Cloudflare account:

```bash
wrangler login
```

This opens a browser window to authorize Wrangler with your Cloudflare account.

### Step 2: Create the D1 Database and Apply the Schema

1. Create the D1 database named `nfc-cards-db`:

```bash
wrangler d1 create nfc-cards-db
```

2. Wrangler prints a `database_id` in the terminal. Open `wrangler.toml` and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` with that ID:

```toml
[[d1_databases]]
binding = "DB"
database_name = "nfc-cards-db"
database_id = "your-actual-database-id-here"
```

3. Apply `schema.sql` to your local D1 database (and optionally load the 2 sample clients from `seed.sql`):

```bash
wrangler d1 execute nfc-cards-db --local --file=./schema.sql
wrangler d1 execute nfc-cards-db --local --file=./seed.sql
```

4. Apply `schema.sql` to your remote Cloudflare D1 database (and optionally load `seed.sql` if you want the sample cards live to test with):

```bash
wrangler d1 execute nfc-cards-db --remote --file=./schema.sql
wrangler d1 execute nfc-cards-db --remote --file=./seed.sql
```

### Step 3: Set `ADMIN_PASSWORD` and `SESSION_SECRET`

The app needs two secret environment variables:
- `ADMIN_PASSWORD`: the password you type to sign in at `/admin/login`.
- `SESSION_SECRET`: a random string (at least 32 characters) used to sign login cookies.

Generate a random 64-character hex string for `SESSION_SECRET` using Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

#### Local development

1. Copy `.dev.vars.example` to `.dev.vars`:

On macOS / Linux:

```bash
cp .dev.vars.example .dev.vars
```

On Windows PowerShell:

```powershell
Copy-Item .dev.vars.example .dev.vars
```

2. Open `.dev.vars` and fill in your values:

```env
ADMIN_PASSWORD=your-strong-admin-password
SESSION_SECRET=paste-the-64-char-hex-string-here
```

`.dev.vars` is listed in `.gitignore` and should never be committed to Git.

#### Production (Cloudflare Pages)

You can set production secrets in the Cloudflare Dashboard or through Wrangler:

- **Option A (Cloudflare Dashboard)**: Open your Pages project -> **Settings** -> **Environment variables** -> **Add variable**. Add `ADMIN_PASSWORD` and `SESSION_SECRET`, and check **Encrypt** for both.
- **Option B (Wrangler CLI)**: After your Pages project exists, run:

```bash
wrangler pages secret put ADMIN_PASSWORD
wrangler pages secret put SESSION_SECRET
```

### Step 4: Run Locally

Start the local Cloudflare Pages server:

```bash
wrangler pages dev public
```

Open these URLs in your browser:

- `http://localhost:8788/john-magdangal` -- sample card (Light theme, from `seed.sql`)
- `http://localhost:8788/claire-santos` -- sample card (Custom Brand Color theme, from `seed.sql`)
- `http://localhost:8788/admin` -- admin dashboard (redirects to `/admin/login` until you sign in)

### Step 5: Deploy to Cloudflare Pages

#### Recommended: Deploy via GitHub

1. Push this project to a GitHub repository (make sure `wrangler.toml` has your `database_id` and `.dev.vars` is not committed).
2. In the Cloudflare Dashboard, go to **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Select your GitHub repository and click **Begin setup**.
4. Use these build settings:
   - **Framework preset**: None
   - **Build command**: *(leave empty)*
   - **Build output directory**: `public`
5. Click **Save and Deploy**.
6. Bind your D1 database to the Pages project:
   - Go to your Pages project -> **Settings** -> **Functions** -> **D1 database bindings** -> **Add binding**.
   - **Variable name**: `DB`
   - **D1 database**: `nfc-cards-db`
   - Save the binding.
7. Add your secrets under **Settings** -> **Environment variables**:
   - Add `ADMIN_PASSWORD` (encrypted)
   - Add `SESSION_SECRET` (encrypted)
8. Go to **Deployments** and retry the latest deployment (or push a new commit) so the new D1 binding and secrets take effect.

#### Alternative: Direct CLI Deployment

If you prefer deploying straight from your computer without connecting GitHub:

```bash
wrangler pages deploy public
```

On the first run, Wrangler will ask you to create or select the Pages project (`nfc-digital-card` by default from `wrangler.toml`). Afterward, make sure the `DB` D1 binding and the `ADMIN_PASSWORD` and `SESSION_SECRET` secrets are set on that project (either in the Cloudflare Dashboard or with `wrangler pages secret put`).

### Step 6: Connect a Custom Domain

1. In the Cloudflare Dashboard, open your Pages project and go to the **Custom domains** tab.
2. Click **Set up a custom domain** (or **Add domain**) and enter the domain or subdomain you want to use (for example, `yourdomain.com` or `cards.yourdomain.com`).
3. Follow the DNS step shown:
   - If your domain's DNS is already hosted on Cloudflare, Cloudflare creates the DNS record and provisions the SSL certificate automatically.
   - If your domain's DNS is managed at another provider, add the `CNAME` record shown by Cloudflare pointing to your `<project>.pages.dev` address and wait for verification to finish.

### Step 7: Write a Client URL to an NFC Card

Use the free **NFC Tools** app (available on iOS and Android) with blank **NTAG213**, **NTAG215**, or **NTAG216** cards or stickers:

1. Open **NFC Tools** on your phone.
2. Tap **Write** -> **Add a record** -> **URL / URI**.
3. Enter the client's full card URL, such as `https://yourdomain.com/john-magdangal`, and tap **OK**.
4. Tap **Write** (the button showing the record size in bytes).
5. Hold the blank NTAG213, NTAG215, or NTAG216 card against your phone's NFC reader (top edge on most iPhones, upper back on most Android phones) until the app confirms the write succeeded.
6. Close NFC Tools and test the card by tapping it against an unlocked phone. The client's card page should open in the browser.

Note: You can edit a client's details, photo, links, or theme in `/admin` at any time without rewriting the physical NFC card, as long as the client's slug stays the same.

## Icon Licenses

All 23 SVG icons are stored locally in `public/icons/` and are not loaded from third-party CDNs at runtime:

- **Brand icons (8 files)**: `linkedin`, `facebook`, `instagram`, `tiktok`, `x`, `youtube`, `whatsapp`, `messenger` -- sourced from [simple-icons](https://github.com/simple-icons/simple-icons), licensed under **CC0-1.0**.
- **UI icons (15 files)**: `phone`, `message`, `mail`, `globe`, `map-pin`, `download`, `copy`, `search`, `edit`, `trash`, `eye`, `link`, `qr-code`, `plus`, `logout` -- sourced from [Lucide Icons](https://github.com/lucide-icons/lucide) (`lucide-static`), licensed under the **ISC License**.

Full upstream URLs and copyright notices are recorded in `public/icons/LICENSES.txt`.

## Security Notes

- **Sessions**: Signing in at `/admin/login` verifies your password against `ADMIN_PASSWORD` using a constant-time comparison and sets an `nfc_session` cookie signed with HMAC-SHA256 using `SESSION_SECRET`. The cookie is `HttpOnly`, `Secure`, `SameSite=Strict`, and expires after 24 hours (`Max-Age=86400`). Both `/admin` pages and `/api/clients` endpoints reject requests without a valid session cookie.
- **Login rate limiting**: Failed logins are tracked per client IP (stored as a SHA-256 hash in the `login_attempts` D1 table). After 5 failed attempts within 15 minutes, further login attempts from that IP are blocked for 15 minutes with HTTP `429`. A successful login clears the counter.
- **Active / disabled toggle**: Each client has an active toggle in `/admin`. Turning a card off immediately stops public access (`GET /{slug}` returns HTTP `410` "Card unavailable" and `GET /api/vcard/{slug}` returns HTTP `404`) without deleting the client's data, so the card can be re-enabled later.

## Additional Link and Contact Types

In addition to the built-in contact fields, core social links, and custom links, each client card supports up to 30 extra typed links across 77 platforms in `/admin`. Each entry uses one of three actions on the public card:

- **Open link**: Opens the platform profile, page, or chat link directly.
- **Copy value**: Copies an ID, username, account number, or text value to the clipboard on tap.
- **Show QR**: Opens a QR popup for uploaded QR images (such as GCash, Maya, Bank Transfer, or WeChat) or generates a QR code from text or a URL. Payment and WeChat entries support copying a value, showing an uploaded QR image, or both on the same row.

Supported categories and platforms:

- **Messaging**: Viber, Telegram, Signal, LINE, KakaoTalk, WeChat, Skype.
- **Social**: Threads, Snapchat, Pinterest, Reddit, Tumblr, Bluesky, Mastodon, Truth Social, Vimeo.
- **Gaming**: Discord Server, Discord User, Twitch, Kick, Steam, Roblox, Facebook Gaming, itch.io, Rumble, Trovo, Xbox, PlayStation, Epic Games, Battle.net, Riot ID, Mobile Legends, Call of Duty Mobile, Genshin Impact, Game ID.
- **Professional**: GitHub, GitLab, Behance, Dribbble, Medium, Substack, Notion, Google Drive, Calendly, Cal.com, Online Store, Fiverr, Upwork, Freelancer, OnlineJobs.ph, Google Reviews, Tripadvisor.
- **Music and creators**: Spotify, Apple Music, SoundCloud, Bandcamp, Patreon, Ko-fi, Buy Me a Coffee, Etsy, Shopee, Lazada, TikTok Shop.
- **Payments**: PayPal.me, Wise, Cash App, Venmo, GCash, Maya, Bank Transfer.
- **Food and local**: GrabFood, foodpanda, Menu Link, Booking Page, Waze.
- **Other**: Copy Value, Show QR.

Existing clients, database tables (`schema.sql`), and existing links remain unchanged. 64 new local platform icons (87 SVG icons total) are stored in `public/icons/` and follow the same license credits recorded in `public/icons/LICENSES.txt`.
