// Browser mirror of lib/platforms.js for Admin UI and client-side validation.
// Exposes window.PLATFORM_CATEGORIES, window.PLATFORMS, window.PLATFORM_MAP,
// window.getPlatform, window.buildPlatformUrl, and window.validateExtraLinkRow.
(function () {
  'use strict';

  var MAX_EXTRA_QR_IMAGE_LENGTH = 150000;
  var ALLOWED_EXTRA_SCHEMES = Object.freeze(['https:', 'http:', 'viber:', 'skype:']);

  var PLATFORM_CATEGORIES = Object.freeze([
    'Messaging',
    'Social',
    'Gaming',
    'Professional',
    'Music and creators',
    'Payments',
    'Food and local',
    'Other',
  ]);

  var CONTROL_CHARS_REGEX = /[\u0000-\u001f\u007f]/;
  var WHITESPACE_OR_CONTROL_REGEX = /[\u0000-\u0020\u007f\s]/;
  var QR_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  var VIBER_URL_REGEX = /^viber:\/\/chat\?number=%2B[0-9]{6,15}$/;
  var SKYPE_URL_REGEX = /^skype:[A-Za-z0-9._-](?:[A-Za-z0-9._-]|%3[Aa]|%2[Cc]){0,99}\?chat$/;
  var PHONE_INPUT_REGEX = /^\+?[0-9()\-\s]+$/;
  var SUBDOMAIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
  var DISCORD_USER_ID_REGEX = /^[0-9]{15,22}$/;
  var ROBLOX_USER_ID_REGEX = /^[0-9]{1,20}$/;
  var MASTODON_HANDLE_REGEX = /^@?([a-zA-Z0-9._-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;
  var HOSTNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  var SKYPE_HANDLE_REGEX = /^[a-zA-Z0-9._-][a-zA-Z0-9._:,-]{0,99}$/;
  var CASHTAG_REGEX = /^\$?([a-zA-Z0-9_]{1,30})$/;
  var HANDLE_FORBIDDEN_REGEX = /[\s?#/\\:<>"'\u0000-\u001f\u007f]/;
  var SCHEME_PREFIX_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

  var RAW_PLATFORMS = [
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

  var HANDLE_URL_TEMPLATES = Object.freeze({
    telegram: function (h) { return 'https://t.me/' + h; },
    line: function (h) { return 'https://line.me/ti/p/' + h; },
    kakaotalk: function (h) { return 'https://open.kakao.com/o/' + h; },
    threads: function (h) { return 'https://www.threads.net/@' + h; },
    snapchat: function (h) { return 'https://snapchat.com/add/' + h; },
    pinterest: function (h) { return 'https://www.pinterest.com/' + h; },
    reddit: function (h) { return 'https://www.reddit.com/user/' + h; },
    tumblr: function (h) { return 'https://www.tumblr.com/' + h; },
    bluesky: function (h) { return 'https://bsky.app/profile/' + h; },
    truth_social: function (h) { return 'https://truthsocial.com/@' + h; },
    vimeo: function (h) { return 'https://vimeo.com/' + h; },
    discord_server: function (h) { return 'https://discord.gg/' + h; },
    twitch: function (h) { return 'https://twitch.tv/' + h; },
    kick: function (h) { return 'https://kick.com/' + h; },
    steam: function (h) { return 'https://steamcommunity.com/id/' + h; },
    facebook_gaming: function (h) { return 'https://www.facebook.com/gaming/' + h; },
    rumble: function (h) { return 'https://rumble.com/c/' + h; },
    trovo: function (h) { return 'https://trovo.live/s/' + h; },
    github: function (h) { return 'https://github.com/' + h; },
    gitlab: function (h) { return 'https://gitlab.com/' + h; },
    behance: function (h) { return 'https://www.behance.net/' + h; },
    dribbble: function (h) { return 'https://dribbble.com/' + h; },
    medium: function (h) { return 'https://medium.com/@' + h; },
    substack: function (h) { return 'https://substack.com/@' + h; },
    calendly: function (h) { return 'https://calendly.com/' + h; },
    cal_com: function (h) { return 'https://cal.com/' + h; },
    fiverr: function (h) { return 'https://www.fiverr.com/' + h; },
    freelancer: function (h) { return 'https://www.freelancer.com/u/' + h; },
    soundcloud: function (h) { return 'https://soundcloud.com/' + h; },
    patreon: function (h) { return 'https://www.patreon.com/' + h; },
    ko_fi: function (h) { return 'https://ko-fi.com/' + h; },
    buy_me_a_coffee: function (h) { return 'https://buymeacoffee.com/' + h; },
    etsy: function (h) { return 'https://www.etsy.com/shop/' + h; },
    shopee: function (h) { return 'https://shopee.ph/' + h; },
    paypal_me: function (h) { return 'https://paypal.me/' + h; },
    wise: function (h) { return 'https://wise.com/pay/me/' + h; },
    venmo: function (h) { return 'https://venmo.com/' + h; },
  });

  var SUBDOMAIN_TEMPLATES = Object.freeze({
    itch_io: function (s) { return 'https://' + s + '.itch.io'; },
    bandcamp: function (s) { return 'https://' + s + '.bandcamp.com'; },
  });

  var platformMapObj = Object.create(null);
  for (var i = 0; i < RAW_PLATFORMS.length; i += 1) {
    var entry = Object.freeze(RAW_PLATFORMS[i]);
    platformMapObj[entry.type] = entry;
  }

  var PLATFORMS = Object.freeze(RAW_PLATFORMS);
  var PLATFORM_MAP = Object.freeze(platformMapObj);

  function getPlatform(type) {
    if (typeof type !== 'string' || type.length === 0) {
      return null;
    }
    return Object.prototype.hasOwnProperty.call(PLATFORM_MAP, type)
      ? PLATFORM_MAP[type]
      : null;
  }

  function hasDisallowedHttpAuthority(urlStr, parsed) {
    if (urlStr.indexOf('\\') !== -1) {
      return true;
    }
    if (parsed.username !== '' || parsed.password !== '') {
      return true;
    }
    var schemeEnd = urlStr.indexOf('://');
    if (schemeEnd === -1) {
      return true;
    }
    var authority = urlStr.slice(schemeEnd + 3).split(/[/?#]/, 1)[0];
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
      var parsed = new URL(str);
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.hostname.length > 0 &&
        !hasDisallowedHttpAuthority(str, parsed)
      );
    } catch (_err) {
      return false;
    }
  }

  function isAllowedExtraUrl(urlStr) {
    if (typeof urlStr !== 'string' || urlStr.length === 0) {
      return false;
    }
    if (WHITESPACE_OR_CONTROL_REGEX.test(urlStr)) {
      return false;
    }
    var parsed;
    try {
      parsed = new URL(urlStr);
    } catch (_err) {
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

  function buildPlatformUrl(type, value) {
    var platform = getPlatform(type);
    if (!platform || platform.behavior !== 'open') {
      return '';
    }
    if (typeof value !== 'string') {
      return '';
    }
    var trimmed = value.trim();
    if (
      trimmed.length === 0 ||
      trimmed.length > 300 ||
      CONTROL_CHARS_REGEX.test(trimmed)
    ) {
      return '';
    }

    var result = '';

    switch (platform.inputMode) {
      case 'digits_phone': {
        if (!PHONE_INPUT_REGEX.test(trimmed)) {
          return '';
        }
        var viberDigits = trimmed.replace(/\D/g, '');
        if (viberDigits.length < 6 || viberDigits.length > 15) {
          return '';
        }
        result = 'viber://chat?number=%2B' + encodeURIComponent(viberDigits);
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
          var signalDigits = trimmed.replace(/\D/g, '');
          if (signalDigits.length < 6 || signalDigits.length > 15) {
            return '';
          }
          result = 'https://signal.me/#p/+' + encodeURIComponent(signalDigits);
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
          trimmed.indexOf('://') !== -1 ||
          trimmed.indexOf('//') === 0 ||
          trimmed.indexOf(':') !== -1
        ) {
          return '';
        }
        var handle = trimmed.charAt(0) === '@' ? trimmed.slice(1) : trimmed;
        if (type === 'reddit' && /^u\//i.test(handle)) {
          handle = handle.slice(2);
        }
        if (handle.length === 0 || handle.length > 100) {
          return '';
        }

        var templateFn = HANDLE_URL_TEMPLATES[type];
        if (typeof templateFn !== 'function') {
          return '';
        }

        if (type === 'calendly' && handle.indexOf('/') !== -1) {
          var parts = handle.split('/');
          if (parts.length !== 2) {
            return '';
          }
          var seg1 = encodeHandleSegment(parts[0]);
          var seg2 = encodeHandleSegment(parts[1]);
          if (!seg1 || !seg2) {
            return '';
          }
          result = templateFn(seg1 + '/' + seg2);
        } else {
          var encoded = encodeHandleSegment(handle);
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
        var subTemplateFn = SUBDOMAIN_TEMPLATES[type];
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
          result = 'https://discord.com/users/' + encodeURIComponent(trimmed);
        } else if (type === 'roblox') {
          if (!ROBLOX_USER_ID_REGEX.test(trimmed)) {
            return '';
          }
          result = 'https://roblox.com/users/' + encodeURIComponent(trimmed) + '/profile';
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
        var mMatch = MASTODON_HANDLE_REGEX.exec(trimmed);
        if (!mMatch) {
          return '';
        }
        var mUser = mMatch[1];
        var mHost = mMatch[2].toLowerCase();
        if (!HOSTNAME_REGEX.test(mHost)) {
          return '';
        }
        result = 'https://' + mHost + '/@' + encodeURIComponent(mUser);
        break;
      }

      case 'skype_handle': {
        if (!SKYPE_HANDLE_REGEX.test(trimmed)) {
          return '';
        }
        result = 'skype:' + encodeURIComponent(trimmed) + '?chat';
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
        var cMatch = CASHTAG_REGEX.exec(trimmed);
        if (!cMatch) {
          return '';
        }
        result = 'https://cash.app/$' + encodeURIComponent(cMatch[1]);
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
          trimmed.indexOf('//') === 0 ||
          SCHEME_PREFIX_REGEX.test(trimmed)
        ) {
          return '';
        }
        result = 'https://waze.com/ul?q=' + encodeURIComponent(trimmed);
        break;
      }

      default:
        return '';
    }

    return isAllowedExtraUrl(result) ? result : '';
  }

  function validateExtraLinkRow(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Each extra link entry must be an object.' };
    }

    var rawType = item.type === undefined || item.type === null ? '' : item.type;
    var rawValue = item.value === undefined || item.value === null ? '' : item.value;
    var rawLabel = item.label === undefined || item.label === null ? '' : item.label;
    var rawQrImage =
      item.qr_image === undefined || item.qr_image === null ? '' : item.qr_image;

    if (
      typeof rawType !== 'string' ||
      typeof rawValue !== 'string' ||
      typeof rawLabel !== 'string' ||
      typeof rawQrImage !== 'string'
    ) {
      return { ok: false, error: 'Extra link fields must be text.' };
    }

    var type = rawType.trim();
    var value = rawValue.trim();
    var label = rawLabel.trim();
    var qrImage = rawQrImage.trim();

    if (!type && !value && !label && !qrImage) {
      return { ok: true, error: '' };
    }

    var platform = getPlatform(type);
    if (!platform) {
      return { ok: false, error: 'Unsupported platform type.' };
    }

    if (label.length > 60) {
      return { ok: false, error: platform.name + ': Label must be 60 characters or fewer.' };
    }
    if (CONTROL_CHARS_REGEX.test(label)) {
      return { ok: false, error: platform.name + ': Label cannot contain control characters.' };
    }

    if (value.length > 300) {
      return { ok: false, error: platform.name + ': Value must be 300 characters or fewer.' };
    }
    if (CONTROL_CHARS_REGEX.test(value)) {
      return { ok: false, error: platform.name + ': Value cannot contain control characters.' };
    }

    if (qrImage.length > 0) {
      if (platform.behavior !== 'copy_or_qr' && platform.behavior !== 'qr') {
        return {
          ok: false,
          error: platform.name + ': QR code images are not supported for this platform.',
        };
      }
      if (qrImage.length > MAX_EXTRA_QR_IMAGE_LENGTH) {
        return {
          ok: false,
          error: platform.name + ': QR code image exceeds the maximum allowed size.',
        };
      }
      if (!QR_DATA_URL_REGEX.test(qrImage)) {
        return {
          ok: false,
          error: platform.name + ': QR code image must be a base64 JPEG, PNG, or WebP data URL.',
        };
      }
    }

    if (platform.behavior === 'open') {
      if (value.length === 0) {
        return { ok: false, error: platform.name + ': Value is required.' };
      }
      if (buildPlatformUrl(type, value) === '') {
        return {
          ok: false,
          error: platform.name + ': Enter a valid value (' + platform.hint + ').',
        };
      }
    } else if (platform.behavior === 'copy') {
      if (value.length === 0) {
        return { ok: false, error: platform.name + ': Value is required.' };
      }
    } else if (platform.behavior === 'copy_or_qr' || platform.behavior === 'qr') {
      if (value.length === 0 && qrImage.length === 0) {
        return {
          ok: false,
          error: platform.name + ': Enter a value or upload a QR code image.',
        };
      }
    }

    return { ok: true, error: '' };
  }

  window.PLATFORM_CATEGORIES = PLATFORM_CATEGORIES;
  window.PLATFORMS = PLATFORMS;
  window.PLATFORM_MAP = PLATFORM_MAP;
  window.getPlatform = getPlatform;
  window.buildPlatformUrl = buildPlatformUrl;
  window.validateExtraLinkRow = validateExtraLinkRow;
})();
