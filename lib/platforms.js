// Central platform catalog, URL builders, validation, and storage helpers for extra_links.
// Pure Web APIs / ES modules for Cloudflare Pages Functions (zero Node built-ins).

export const MAX_EXTRA_LINKS = 30;
export const MAX_RAW_EXTRA_LINKS = 50;
export const MAX_EXTRA_QR_IMAGES = 5;
export const MAX_EXTRA_QR_IMAGE_LENGTH = 150000;

export const ALLOWED_EXTRA_SCHEMES = Object.freeze(['https:', 'http:', 'viber:', 'skype:']);

export const PLATFORM_CATEGORIES = Object.freeze([
  'Messaging',
  'Social',
  'Gaming',
  'Professional',
  'Music and creators',
  'Payments',
  'Food and local',
  'Other',
]);

const CONTROL_CHARS_REGEX = /[\u0000-\u001f\u007f]/;
const WHITESPACE_OR_CONTROL_REGEX = /[\u0000-\u0020\u007f\s]/;
const QR_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const VIBER_URL_REGEX = /^viber:\/\/chat\?number=%2B[0-9]{6,15}$/;
const SKYPE_URL_REGEX = /^skype:[A-Za-z0-9._-](?:[A-Za-z0-9._-]|%3[Aa]|%2[Cc]){0,99}\?chat$/;
const PHONE_INPUT_REGEX = /^\+?[0-9()\-\s]+$/;
const SUBDOMAIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const DISCORD_USER_ID_REGEX = /^[0-9]{15,22}$/;
const ROBLOX_USER_ID_REGEX = /^[0-9]{1,20}$/;
const MASTODON_HANDLE_REGEX = /^@?([a-zA-Z0-9._-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;
const HOSTNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const SKYPE_HANDLE_REGEX = /^[a-zA-Z0-9._-][a-zA-Z0-9._:,-]{0,99}$/;
const CASHTAG_REGEX = /^\$?([a-zA-Z0-9_]{1,30})$/;
const HANDLE_FORBIDDEN_REGEX = /[\s?#/\\:<>"'\u0000-\u001f\u007f]/;
const SCHEME_PREFIX_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

const RAW_PLATFORMS = [
  // Category 1: Messaging (7)
  {
    type: 'viber',
    name: 'Viber',
    category: 'Messaging',
    behavior: 'open',
    inputMode: 'digits_phone',
    hint: 'Country code and number, digits only, no + (e.g. 639175550142)',
    icon: 'viber',
  },
  {
    type: 'telegram',
    name: 'Telegram',
    category: 'Messaging',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Username without @ or https://t.me/... link',
    icon: 'telegram',
  },
  {
    type: 'signal',
    name: 'Signal',
    category: 'Messaging',
    behavior: 'open',
    inputMode: 'signal_phone_or_url',
    hint: 'Country code and phone number or https://signal.me/... link',
    icon: 'signal',
  },
  {
    type: 'line',
    name: 'LINE',
    category: 'Messaging',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'LINE ID or https://line.me/ti/p/... link',
    icon: 'line',
  },
  {
    type: 'kakaotalk',
    name: 'KakaoTalk',
    category: 'Messaging',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Open chat code or https://open.kakao.com/o/... link',
    icon: 'kakaotalk',
  },
  {
    type: 'wechat',
    name: 'WeChat',
    category: 'Messaging',
    behavior: 'copy_or_qr',
    inputMode: 'optional_copy_text',
    hint: 'WeChat ID to copy, or upload your WeChat QR code image',
    icon: 'wechat',
  },
  {
    type: 'skype',
    name: 'Skype',
    category: 'Messaging',
    behavior: 'open',
    inputMode: 'skype_handle',
    hint: 'Skype username or live ID (e.g. live:username)',
    icon: 'message-circle',
  },

  // Category 2: Social (9)
  {
    type: 'threads',
    name: 'Threads',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Username or full Threads profile URL',
    icon: 'threads',
  },
  {
    type: 'snapchat',
    name: 'Snapchat',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Snapchat username or full profile URL',
    icon: 'snapchat',
  },
  {
    type: 'pinterest',
    name: 'Pinterest',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Pinterest username or full profile URL',
    icon: 'pinterest',
  },
  {
    type: 'reddit',
    name: 'Reddit',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Reddit username or full profile URL',
    icon: 'reddit',
  },
  {
    type: 'tumblr',
    name: 'Tumblr',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Tumblr blog name or full URL',
    icon: 'tumblr',
  },
  {
    type: 'bluesky',
    name: 'Bluesky',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Bluesky handle (e.g. name.bsky.social) or full URL',
    icon: 'bluesky',
  },
  {
    type: 'mastodon',
    name: 'Mastodon',
    category: 'Social',
    behavior: 'open',
    inputMode: 'mastodon',
    hint: 'Handle (@user@instance.social) or full profile URL',
    icon: 'mastodon',
  },
  {
    type: 'truth_social',
    name: 'Truth Social',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Username or full Truth Social profile URL',
    icon: 'at-sign',
  },
  {
    type: 'vimeo',
    name: 'Vimeo',
    category: 'Social',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Vimeo username or full channel URL',
    icon: 'vimeo',
  },

  // Category 3: Gaming (19)
  {
    type: 'discord_server',
    name: 'Discord Server',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Invite code or https://discord.gg/... link',
    icon: 'discord',
  },
  {
    type: 'discord_user',
    name: 'Discord User',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'numeric_id_or_url',
    hint: 'Discord numeric User ID (15-22 digits) or full URL',
    icon: 'discord',
  },
  {
    type: 'twitch',
    name: 'Twitch',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Twitch username or full channel URL',
    icon: 'twitch',
  },
  {
    type: 'kick',
    name: 'Kick',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Kick username or full channel URL',
    icon: 'kick',
  },
  {
    type: 'steam',
    name: 'Steam',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Steam custom ID or full profile URL',
    icon: 'steam',
  },
  {
    type: 'roblox',
    name: 'Roblox',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'numeric_id_or_url',
    hint: 'Roblox numeric User ID or full profile URL',
    icon: 'roblox',
  },
  {
    type: 'facebook_gaming',
    name: 'Facebook Gaming',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Page username or full Facebook Gaming URL',
    icon: 'facebook',
  },
  {
    type: 'itch_io',
    name: 'itch.io',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'subdomain_or_url',
    hint: 'itch.io username or full profile URL',
    icon: 'itch-io',
  },
  {
    type: 'rumble',
    name: 'Rumble',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Channel name or full Rumble URL',
    icon: 'rumble',
  },
  {
    type: 'trovo',
    name: 'Trovo',
    category: 'Gaming',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Trovo username or full channel URL',
    icon: 'gamepad',
  },
  {
    type: 'xbox',
    name: 'Xbox',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'Xbox Gamertag (e.g. PlayerOne#1234)',
    icon: 'gamepad',
  },
  {
    type: 'playstation',
    name: 'PlayStation',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'PlayStation Network (PSN) Online ID',
    icon: 'playstation',
  },
  {
    type: 'epic_games',
    name: 'Epic Games',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'Epic Games display name',
    icon: 'epic-games',
  },
  {
    type: 'battlenet',
    name: 'Battle.net',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'BattleTag (e.g. Player#1234)',
    icon: 'battlenet',
  },
  {
    type: 'riot_id',
    name: 'Riot ID',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'Riot ID with tagline (e.g. Name#TAG)',
    icon: 'riot-games',
  },
  {
    type: 'mobile_legends',
    name: 'Mobile Legends',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'Game ID and server (e.g. 123456789 (1234))',
    icon: 'gamepad',
  },
  {
    type: 'cod_mobile',
    name: 'Call of Duty Mobile',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'COD Mobile UID or in-game name',
    icon: 'gamepad',
  },
  {
    type: 'genshin_impact',
    name: 'Genshin Impact',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'Genshin Impact UID (e.g. 800123456)',
    icon: 'gamepad',
  },
  {
    type: 'game_id',
    name: 'Game ID',
    category: 'Gaming',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'Enter the game name in Label and your ID/handle in Value',
    icon: 'gamepad',
    labelPlaceholder: 'Game name (e.g. Valorant)',
  },

  // Category 4: Professional (17)
  {
    type: 'github',
    name: 'GitHub',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'GitHub username or full profile URL',
    icon: 'github',
  },
  {
    type: 'gitlab',
    name: 'GitLab',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'GitLab username or full profile URL',
    icon: 'gitlab',
  },
  {
    type: 'behance',
    name: 'Behance',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Behance username or full portfolio URL',
    icon: 'behance',
  },
  {
    type: 'dribbble',
    name: 'Dribbble',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Dribbble username or full profile URL',
    icon: 'dribbble',
  },
  {
    type: 'medium',
    name: 'Medium',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Medium username or full profile URL',
    icon: 'medium',
  },
  {
    type: 'substack',
    name: 'Substack',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Substack handle or full newsletter URL',
    icon: 'substack',
  },
  {
    type: 'notion',
    name: 'Notion',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full public Notion page URL (https://...)',
    icon: 'notion',
  },
  {
    type: 'google_drive',
    name: 'Google Drive',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full shared Google Drive link (https://drive.google.com/...)',
    icon: 'google-drive',
  },
  {
    type: 'calendly',
    name: 'Calendly',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Calendly path/username or full booking URL',
    icon: 'calendly',
  },
  {
    type: 'cal_com',
    name: 'Cal.com',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Cal.com username or full booking URL',
    icon: 'cal-com',
  },
  {
    type: 'online_store',
    name: 'Online Store',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full online store URL (https://...)',
    icon: 'shopping-bag',
  },
  {
    type: 'fiverr',
    name: 'Fiverr',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Fiverr username or full profile URL',
    icon: 'fiverr',
  },
  {
    type: 'upwork',
    name: 'Upwork',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full Upwork profile URL (https://www.upwork.com/...)',
    icon: 'upwork',
  },
  {
    type: 'freelancer',
    name: 'Freelancer',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Freelancer username or full profile URL',
    icon: 'freelancer',
  },
  {
    type: 'onlinejobs_ph',
    name: 'OnlineJobs.ph',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full OnlineJobs.ph profile URL (https://...)',
    icon: 'briefcase',
  },
  {
    type: 'google_reviews',
    name: 'Google Reviews',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full Google Reviews link (https://g.page/r/...)',
    icon: 'star',
  },
  {
    type: 'tripadvisor',
    name: 'Tripadvisor',
    category: 'Professional',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full Tripadvisor listing URL (https://www.tripadvisor.com/...)',
    icon: 'tripadvisor',
  },

  // Category 5: Music and creators (11)
  {
    type: 'spotify',
    name: 'Spotify',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full Spotify artist, profile, or playlist URL',
    icon: 'spotify',
  },
  {
    type: 'apple_music',
    name: 'Apple Music',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full Apple Music artist or album URL',
    icon: 'apple-music',
  },
  {
    type: 'soundcloud',
    name: 'SoundCloud',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'SoundCloud username or full profile URL',
    icon: 'soundcloud',
  },
  {
    type: 'bandcamp',
    name: 'Bandcamp',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'subdomain_or_url',
    hint: 'Bandcamp artist subdomain or full URL',
    icon: 'bandcamp',
  },
  {
    type: 'patreon',
    name: 'Patreon',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Patreon username or full page URL',
    icon: 'patreon',
  },
  {
    type: 'ko_fi',
    name: 'Ko-fi',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Ko-fi username or full page URL',
    icon: 'ko-fi',
  },
  {
    type: 'buy_me_a_coffee',
    name: 'Buy Me a Coffee',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Username or full Buy Me a Coffee URL',
    icon: 'buy-me-a-coffee',
  },
  {
    type: 'etsy',
    name: 'Etsy',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Etsy shop name or full shop URL',
    icon: 'etsy',
  },
  {
    type: 'shopee',
    name: 'Shopee',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Shopee store username or full store URL',
    icon: 'shopee',
  },
  {
    type: 'lazada',
    name: 'Lazada',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full Lazada store URL (https://...)',
    icon: 'shopping-bag',
  },
  {
    type: 'tiktok_shop',
    name: 'TikTok Shop',
    category: 'Music and creators',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full TikTok Shop URL (https://...)',
    icon: 'tiktok',
  },

  // Category 6: Payments (7)
  {
    type: 'paypal_me',
    name: 'PayPal.me',
    category: 'Payments',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'PayPal.me username or full https://paypal.me/... link',
    icon: 'paypal',
  },
  {
    type: 'wise',
    name: 'Wise',
    category: 'Payments',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Wise Wisetag or full https://wise.com/pay/me/... link',
    icon: 'wise',
  },
  {
    type: 'cash_app',
    name: 'Cash App',
    category: 'Payments',
    behavior: 'open',
    inputMode: 'cashtag_or_url',
    hint: '$cashtag or full https://cash.app/... link',
    icon: 'cash-app',
  },
  {
    type: 'venmo',
    name: 'Venmo',
    category: 'Payments',
    behavior: 'open',
    inputMode: 'handle_or_url',
    hint: 'Venmo username or full https://venmo.com/... link',
    icon: 'venmo',
  },
  {
    type: 'gcash',
    name: 'GCash',
    category: 'Payments',
    behavior: 'copy_or_qr',
    inputMode: 'optional_copy_text',
    hint: 'GCash number/account name to copy, and/or upload GCash QR image',
    icon: 'wallet',
  },
  {
    type: 'maya',
    name: 'Maya',
    category: 'Payments',
    behavior: 'copy_or_qr',
    inputMode: 'optional_copy_text',
    hint: 'Maya number/handle to copy, and/or upload Maya QR image',
    icon: 'wallet',
  },
  {
    type: 'bank_transfer',
    name: 'Bank Transfer',
    category: 'Payments',
    behavior: 'copy_or_qr',
    inputMode: 'optional_copy_text',
    hint: 'Bank name and account number to copy, and/or upload QR Ph image',
    icon: 'landmark',
  },

  // Category 7: Food and local (5)
  {
    type: 'grabfood',
    name: 'GrabFood',
    category: 'Food and local',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full GrabFood store link (https://...)',
    icon: 'utensils',
  },
  {
    type: 'foodpanda',
    name: 'foodpanda',
    category: 'Food and local',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full foodpanda restaurant link (https://...)',
    icon: 'foodpanda',
  },
  {
    type: 'menu_link',
    name: 'Menu Link',
    category: 'Food and local',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full online menu or PDF URL (https://...)',
    icon: 'utensils',
  },
  {
    type: 'booking_page',
    name: 'Booking Page',
    category: 'Food and local',
    behavior: 'open',
    inputMode: 'url_only',
    hint: 'Full reservation or booking URL (https://...)',
    icon: 'calendar',
  },
  {
    type: 'waze',
    name: 'Waze',
    category: 'Food and local',
    behavior: 'open',
    inputMode: 'waze_query_or_url',
    hint: 'Address/place name or full https://waze.com/ul?... link',
    icon: 'waze',
  },

  // Category 8: Other (2)
  {
    type: 'copy_value',
    name: 'Copy Value',
    category: 'Other',
    behavior: 'copy',
    inputMode: 'copy_text',
    hint: 'Enter a label (e.g. Wi-Fi Password) and the text to copy',
    icon: 'copy',
    labelPlaceholder: 'Label (e.g. Wi-Fi Password)',
  },
  {
    type: 'show_qr',
    name: 'Show QR',
    category: 'Other',
    behavior: 'qr',
    inputMode: 'optional_copy_text',
    hint: 'Upload a QR image, or enter text/URL to generate a QR code',
    icon: 'qr-code',
    labelPlaceholder: 'QR Title (e.g. Menu QR)',
  },
];

const HANDLE_URL_TEMPLATES = Object.freeze({
  telegram: (h) => `https://t.me/${h}`,
  line: (h) => `https://line.me/ti/p/${h}`,
  kakaotalk: (h) => `https://open.kakao.com/o/${h}`,
  threads: (h) => `https://www.threads.net/@${h}`,
  snapchat: (h) => `https://snapchat.com/add/${h}`,
  pinterest: (h) => `https://www.pinterest.com/${h}`,
  reddit: (h) => `https://www.reddit.com/user/${h}`,
  tumblr: (h) => `https://www.tumblr.com/${h}`,
  bluesky: (h) => `https://bsky.app/profile/${h}`,
  truth_social: (h) => `https://truthsocial.com/@${h}`,
  vimeo: (h) => `https://vimeo.com/${h}`,
  discord_server: (h) => `https://discord.gg/${h}`,
  twitch: (h) => `https://twitch.tv/${h}`,
  kick: (h) => `https://kick.com/${h}`,
  steam: (h) => `https://steamcommunity.com/id/${h}`,
  facebook_gaming: (h) => `https://www.facebook.com/gaming/${h}`,
  rumble: (h) => `https://rumble.com/c/${h}`,
  trovo: (h) => `https://trovo.live/s/${h}`,
  github: (h) => `https://github.com/${h}`,
  gitlab: (h) => `https://gitlab.com/${h}`,
  behance: (h) => `https://www.behance.net/${h}`,
  dribbble: (h) => `https://dribbble.com/${h}`,
  medium: (h) => `https://medium.com/@${h}`,
  substack: (h) => `https://substack.com/@${h}`,
  calendly: (h) => `https://calendly.com/${h}`,
  cal_com: (h) => `https://cal.com/${h}`,
  fiverr: (h) => `https://www.fiverr.com/${h}`,
  freelancer: (h) => `https://www.freelancer.com/u/${h}`,
  soundcloud: (h) => `https://soundcloud.com/${h}`,
  patreon: (h) => `https://www.patreon.com/${h}`,
  ko_fi: (h) => `https://ko-fi.com/${h}`,
  buy_me_a_coffee: (h) => `https://buymeacoffee.com/${h}`,
  etsy: (h) => `https://www.etsy.com/shop/${h}`,
  shopee: (h) => `https://shopee.ph/${h}`,
  paypal_me: (h) => `https://paypal.me/${h}`,
  wise: (h) => `https://wise.com/pay/me/${h}`,
  venmo: (h) => `https://venmo.com/${h}`,
});

const SUBDOMAIN_TEMPLATES = Object.freeze({
  itch_io: (s) => `https://${s}.itch.io`,
  bandcamp: (s) => `https://${s}.bandcamp.com`,
});

const platformMapObj = Object.create(null);
for (let i = 0; i < RAW_PLATFORMS.length; i += 1) {
  const entry = Object.freeze(RAW_PLATFORMS[i]);
  platformMapObj[entry.type] = entry;
}

export const PLATFORMS = Object.freeze(RAW_PLATFORMS);
export const PLATFORM_MAP = Object.freeze(platformMapObj);

/**
 * Safe own-property lookup for a platform definition by type key.
 */
export function getPlatform(type) {
  if (typeof type !== 'string' || type.length === 0) {
    return null;
  }
  return Object.prototype.hasOwnProperty.call(PLATFORM_MAP, type)
    ? PLATFORM_MAP[type]
    : null;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasDisallowedHttpAuthority(urlStr, parsed) {
  if (urlStr.indexOf('\\') !== -1) {
    return true;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return true;
  }
  const schemeEnd = urlStr.indexOf('://');
  if (schemeEnd === -1) {
    return true;
  }
  const authority = urlStr.slice(schemeEnd + 3).split(/[/?#]/, 1)[0];
  return authority.indexOf('@') !== -1;
}

function isValidHttpUrlStrict(str) {
  if (typeof str !== 'string' || str.length === 0 || str.length > 300) {
    return false;
  }
  if (WHITESPACE_OR_CONTROL_REGEX.test(str)) {
    return false;
  }
  if (!/^https?:\/\//i.test(str)) {
    return false;
  }
  try {
    const parsed = new URL(str);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.length > 0 &&
      !hasDisallowedHttpAuthority(str, parsed)
    );
  } catch {
    return false;
  }
}

/**
 * Validates that a built extra-link URL uses only allowed schemes and safe syntax.
 */
export function isAllowedExtraUrl(urlStr) {
  if (typeof urlStr !== 'string' || urlStr.length === 0) {
    return false;
  }
  if (WHITESPACE_OR_CONTROL_REGEX.test(urlStr)) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    return false;
  }
  if (ALLOWED_EXTRA_SCHEMES.indexOf(parsed.protocol) === -1) {
    return false;
  }
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    return (
      /^https?:\/\//i.test(urlStr) &&
      parsed.hostname.length > 0 &&
      !hasDisallowedHttpAuthority(urlStr, parsed)
    );
  }
  if (parsed.protocol === 'viber:') {
    return VIBER_URL_REGEX.test(urlStr);
  }
  if (parsed.protocol === 'skype:') {
    return SKYPE_URL_REGEX.test(urlStr);
  }
  return false;
}

function encodeHandleSegment(segment) {
  if (
    !segment ||
    segment === '.' ||
    segment === '..' ||
    HANDLE_FORBIDDEN_REGEX.test(segment)
  ) {
    return '';
  }
  return encodeURIComponent(segment);
}

/**
 * Builds and validates the final URL for an 'open' platform entry.
 * Returns an empty string if the type is invalid, not 'open', or the value is invalid.
 */
export function buildPlatformUrl(type, value) {
  const platform = getPlatform(type);
  if (!platform || platform.behavior !== 'open') {
    return '';
  }
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 300 ||
    CONTROL_CHARS_REGEX.test(trimmed)
  ) {
    return '';
  }

  let result = '';

  switch (platform.inputMode) {
    case 'digits_phone': {
      if (!PHONE_INPUT_REGEX.test(trimmed)) {
        return '';
      }
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length < 6 || digits.length > 15) {
        return '';
      }
      result = `viber://chat?number=%2B${encodeURIComponent(digits)}`;
      break;
    }

    case 'signal_phone_or_url': {
      if (/^https?:\/\//i.test(trimmed)) {
        if (!isValidHttpUrlStrict(trimmed)) {
          return '';
        }
        result = trimmed;
      } else {
        if (!PHONE_INPUT_REGEX.test(trimmed)) {
          return '';
        }
        const digits = trimmed.replace(/\D/g, '');
        if (digits.length < 6 || digits.length > 15) {
          return '';
        }
        result = `https://signal.me/#p/+${encodeURIComponent(digits)}`;
      }
      break;
    }

    case 'url_only': {
      if (!isValidHttpUrlStrict(trimmed)) {
        return '';
      }
      result = trimmed;
      break;
    }

    case 'handle_or_url': {
      if (/^https?:\/\//i.test(trimmed)) {
        if (!isValidHttpUrlStrict(trimmed)) {
          return '';
        }
        result = trimmed;
        break;
      }
      if (
        trimmed.includes('://') ||
        trimmed.startsWith('//') ||
        trimmed.includes(':')
      ) {
        return '';
      }
      let handle = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
      if (type === 'reddit' && /^u\//i.test(handle)) {
        handle = handle.slice(2);
      }
      if (handle.length === 0 || handle.length > 100) {
        return '';
      }

      const templateFn = HANDLE_URL_TEMPLATES[type];
      if (typeof templateFn !== 'function') {
        return '';
      }

      if (type === 'calendly' && handle.includes('/')) {
        const parts = handle.split('/');
        if (parts.length !== 2) {
          return '';
        }
        const seg1 = encodeHandleSegment(parts[0]);
        const seg2 = encodeHandleSegment(parts[1]);
        if (!seg1 || !seg2) {
          return '';
        }
        result = templateFn(`${seg1}/${seg2}`);
      } else {
        const encoded = encodeHandleSegment(handle);
        if (!encoded) {
          return '';
        }
        result = templateFn(encoded);
      }
      break;
    }

    case 'subdomain_or_url': {
      if (/^https?:\/\//i.test(trimmed)) {
        if (!isValidHttpUrlStrict(trimmed)) {
          return '';
        }
        result = trimmed;
        break;
      }
      if (!SUBDOMAIN_REGEX.test(trimmed)) {
        return '';
      }
      const subTemplateFn = SUBDOMAIN_TEMPLATES[type];
      if (typeof subTemplateFn !== 'function') {
        return '';
      }
      result = subTemplateFn(encodeURIComponent(trimmed));
      break;
    }

    case 'numeric_id_or_url': {
      if (/^https?:\/\//i.test(trimmed)) {
        if (!isValidHttpUrlStrict(trimmed)) {
          return '';
        }
        result = trimmed;
        break;
      }
      if (type === 'discord_user') {
        if (!DISCORD_USER_ID_REGEX.test(trimmed)) {
          return '';
        }
        result = `https://discord.com/users/${encodeURIComponent(trimmed)}`;
      } else if (type === 'roblox') {
        if (!ROBLOX_USER_ID_REGEX.test(trimmed)) {
          return '';
        }
        result = `https://roblox.com/users/${encodeURIComponent(trimmed)}/profile`;
      } else {
        return '';
      }
      break;
    }

    case 'mastodon': {
      if (/^https?:\/\//i.test(trimmed)) {
        if (!isValidHttpUrlStrict(trimmed)) {
          return '';
        }
        result = trimmed;
        break;
      }
      const match = MASTODON_HANDLE_REGEX.exec(trimmed);
      if (!match) {
        return '';
      }
      const user = match[1];
      const host = match[2].toLowerCase();
      if (!HOSTNAME_REGEX.test(host)) {
        return '';
      }
      result = `https://${host}/@${encodeURIComponent(user)}`;
      break;
    }

    case 'skype_handle': {
      if (!SKYPE_HANDLE_REGEX.test(trimmed)) {
        return '';
      }
      result = `skype:${encodeURIComponent(trimmed)}?chat`;
      break;
    }

    case 'cashtag_or_url': {
      if (/^https?:\/\//i.test(trimmed)) {
        if (!isValidHttpUrlStrict(trimmed)) {
          return '';
        }
        result = trimmed;
        break;
      }
      const match = CASHTAG_REGEX.exec(trimmed);
      if (!match) {
        return '';
      }
      result = `https://cash.app/$${encodeURIComponent(match[1])}`;
      break;
    }

    case 'waze_query_or_url': {
      if (/^https?:\/\//i.test(trimmed)) {
        if (!isValidHttpUrlStrict(trimmed)) {
          return '';
        }
        result = trimmed;
        break;
      }
      if (
        trimmed.length > 240 ||
        trimmed.startsWith('//') ||
        SCHEME_PREFIX_REGEX.test(trimmed)
      ) {
        return '';
      }
      result = `https://waze.com/ul?q=${encodeURIComponent(trimmed)}`;
      break;
    }

    default:
      return '';
  }

  return isAllowedExtraUrl(result) ? result : '';
}

function validateSingleExtraLinkRow(type, value, label, qrImage) {
  const platform = getPlatform(type);
  if (!platform) {
    return 'Unsupported platform type.';
  }

  if (label.length > 60) {
    return `${platform.name}: Label must be 60 characters or fewer.`;
  }
  if (CONTROL_CHARS_REGEX.test(label)) {
    return `${platform.name}: Label cannot contain control characters.`;
  }

  if (value.length > 300) {
    return `${platform.name}: Value must be 300 characters or fewer.`;
  }
  if (CONTROL_CHARS_REGEX.test(value)) {
    return `${platform.name}: Value cannot contain control characters.`;
  }

  if (qrImage.length > 0) {
    if (platform.behavior !== 'copy_or_qr' && platform.behavior !== 'qr') {
      return `${platform.name}: QR code images are not supported for this platform.`;
    }
    if (qrImage.length > MAX_EXTRA_QR_IMAGE_LENGTH) {
      return `${platform.name}: QR code image exceeds the maximum allowed size.`;
    }
    if (!QR_DATA_URL_REGEX.test(qrImage)) {
      return `${platform.name}: QR code image must be a base64 JPEG, PNG, or WebP data URL.`;
    }
  }

  if (platform.behavior === 'open') {
    if (value.length === 0) {
      return `${platform.name}: Value is required.`;
    }
    if (buildPlatformUrl(type, value) === '') {
      return `${platform.name}: Enter a valid value (${platform.hint}).`;
    }
  } else if (platform.behavior === 'copy') {
    if (value.length === 0) {
      return `${platform.name}: Value is required.`;
    }
  } else if (platform.behavior === 'copy_or_qr' || platform.behavior === 'qr') {
    if (value.length === 0 && qrImage.length === 0) {
      return `${platform.name}: Enter a value or upload a QR code image.`;
    }
  }

  return null;
}

/**
 * Validates and normalizes an array of extra_links submitted to the API.
 * Returns { ok: true, data } or { ok: false, fields }.
 */
export function validateExtraLinks(rawExtraLinks) {
  if (rawExtraLinks === undefined || rawExtraLinks === null) {
    return { ok: true, data: [] };
  }
  if (!Array.isArray(rawExtraLinks)) {
    return {
      ok: false,
      fields: { extra_links: 'Extra links must be an array.' },
    };
  }
  if (rawExtraLinks.length > MAX_RAW_EXTRA_LINKS) {
    return {
      ok: false,
      fields: {
        extra_links: `Too many extra link entries submitted (maximum ${MAX_RAW_EXTRA_LINKS} rows).`,
      },
    };
  }

  const fields = {};
  const cleaned = [];
  let qrCount = 0;

  for (let i = 0; i < rawExtraLinks.length; i += 1) {
    const item = rawExtraLinks[i];
    if (!isPlainObject(item)) {
      fields[`extra_links.${i}`] = 'Each extra link entry must be an object.';
      continue;
    }

    const rawType = item.type === undefined || item.type === null ? '' : item.type;
    const rawValue = item.value === undefined || item.value === null ? '' : item.value;
    const rawLabel = item.label === undefined || item.label === null ? '' : item.label;
    const rawQrImage =
      item.qr_image === undefined || item.qr_image === null ? '' : item.qr_image;

    if (
      typeof rawType !== 'string' ||
      typeof rawValue !== 'string' ||
      typeof rawLabel !== 'string' ||
      typeof rawQrImage !== 'string'
    ) {
      fields[`extra_links.${i}`] = 'Extra link fields must be text.';
      continue;
    }

    const type = rawType.trim();
    const value = rawValue.trim();
    const label = rawLabel.trim();
    const qrImage = rawQrImage.trim();

    // Skip completely empty rows
    if (!type && !value && !label && !qrImage) {
      continue;
    }

    if (cleaned.length >= MAX_EXTRA_LINKS) {
      fields.extra_links = `A maximum of ${MAX_EXTRA_LINKS} extra links is allowed.`;
      break;
    }

    const rowError = validateSingleExtraLinkRow(type, value, label, qrImage);
    if (rowError) {
      fields[`extra_links.${i}`] = rowError;
      continue;
    }

    if (qrImage.length > 0) {
      qrCount += 1;
      if (qrCount > MAX_EXTRA_QR_IMAGES) {
        fields.extra_links = `A maximum of ${MAX_EXTRA_QR_IMAGES} uploaded QR code images is allowed.`;
        continue;
      }
    }

    cleaned.push({
      type,
      value,
      label,
      qr_image: qrImage,
    });
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }

  return { ok: true, data: cleaned };
}

/**
 * Safely parses and normalizes stored _extra_links from a D1 row.
 * Silently drops corrupt entries so public cards never crash.
 */
export function normalizeStoredExtraLinks(raw) {
  if (!Array.isArray(raw)) {
    return [];
  }

  const normalized = [];
  let qrCount = 0;

  for (let i = 0; i < raw.length && normalized.length < MAX_EXTRA_LINKS; i += 1) {
    const item = raw[i];
    if (!isPlainObject(item)) {
      continue;
    }

    const type = typeof item.type === 'string' ? item.type.trim() : '';
    const platform = getPlatform(type);
    if (!platform) {
      continue;
    }

    const value = typeof item.value === 'string' ? item.value.trim() : '';
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    let qrImage = typeof item.qr_image === 'string' ? item.qr_image.trim() : '';

    if (label.length > 60 || CONTROL_CHARS_REGEX.test(label)) {
      continue;
    }
    if (value.length > 300 || CONTROL_CHARS_REGEX.test(value)) {
      continue;
    }

    if (qrImage.length > 0) {
      const qrAllowed =
        (platform.behavior === 'copy_or_qr' || platform.behavior === 'qr') &&
        qrImage.length <= MAX_EXTRA_QR_IMAGE_LENGTH &&
        QR_DATA_URL_REGEX.test(qrImage) &&
        qrCount < MAX_EXTRA_QR_IMAGES;
      if (!qrAllowed) {
        qrImage = '';
      }
    }

    if (platform.behavior === 'open') {
      if (!value || buildPlatformUrl(type, value) === '') {
        continue;
      }
      qrImage = '';
    } else if (platform.behavior === 'copy') {
      if (!value) {
        continue;
      }
      qrImage = '';
    } else if (platform.behavior === 'copy_or_qr' || platform.behavior === 'qr') {
      if (!value && !qrImage) {
        continue;
      }
    }

    if (qrImage.length > 0) {
      qrCount += 1;
    }

    normalized.push({
      type,
      value,
      label,
      qr_image: qrImage,
    });
  }

  return normalized;
}

/**
 * Serializes socials + optional extraLinks for storage in D1 clients.socials.
 * When extraLinks is empty, returns JSON.stringify(socials) verbatim with no _extra_links key.
 */
export function serializeSocialsForDb(socials, extraLinks) {
  if (!Array.isArray(extraLinks) || extraLinks.length === 0) {
    return JSON.stringify(socials);
  }

  const payload = Object.assign({}, socials);
  payload._extra_links = extraLinks.map((item) => {
    const entry = {
      type: item.type,
      value: item.value,
      label: item.label,
    };
    if (typeof item.qr_image === 'string' && item.qr_image.length > 0) {
      entry.qr_image = item.qr_image;
    }
    return entry;
  });

  return JSON.stringify(payload);
}
