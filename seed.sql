-- Sample client records for local development and initial setup
-- Photos are left empty so the monogram fallback renders cleanly without large payloads

INSERT OR IGNORE INTO clients (
  slug,
  full_name,
  title,
  company,
  bio,
  photo,
  phones,
  emails,
  website,
  address,
  maps_url,
  socials,
  custom_links,
  theme,
  brand_color,
  is_active
) VALUES (
  'john-magdangal',
  'John Magdangal',
  'Operations Director',
  'Northgate Logistics',
  'Helping retail teams move freight faster across Luzon.',
  '',
  '[{"label":"Mobile","number":"+63 917 555 0142"},{"label":"Office","number":"+63 2 8555 0190"}]',
  '[{"label":"Work","address":"john@northgatelogistics.ph"}]',
  'https://northgatelogistics.ph',
  'Makati City, Metro Manila, Philippines',
  'https://maps.google.com/?q=Makati+City,+Metro+Manila',
  '{"linkedin":"https://linkedin.com/in/johnmagdangal","facebook":"","instagram":"","tiktok":"","x":"","youtube":"","whatsapp":"+639175550142","messenger":"john.magdangal"}',
  '[{"label":"Book a Call","url":"https://cal.com/john-magdangal"}]',
  'light',
  '#141414',
  1
);

INSERT OR IGNORE INTO clients (
  slug,
  full_name,
  title,
  company,
  bio,
  photo,
  phones,
  emails,
  website,
  address,
  maps_url,
  socials,
  custom_links,
  theme,
  brand_color,
  is_active
) VALUES (
  'claire-santos',
  'Claire Santos',
  'Creative Director',
  'Verde Studio',
  'Brand identity and packaging design for independent hospitality and food businesses.',
  '',
  '[{"label":"Mobile","number":"+63 918 555 0188"}]',
  '[{"label":"Studio","address":"claire@verdestudio.ph"}]',
  'https://verdestudio.ph',
  'Bonifacio Global City, Taguig, Philippines',
  'https://maps.google.com/?q=Bonifacio+Global+City,+Taguig',
  '{"linkedin":"https://linkedin.com/in/clairesantos","facebook":"","instagram":"https://instagram.com/verdestudio.ph","tiktok":"https://tiktok.com/@verdestudio.ph","x":"","youtube":"","whatsapp":"","messenger":""}',
  '[{"label":"View Portfolio","url":"https://verdestudio.ph/work"},{"label":"Start a Project","url":"https://verdestudio.ph/inquire"}]',
  'color',
  '#1B4332',
  1
);
