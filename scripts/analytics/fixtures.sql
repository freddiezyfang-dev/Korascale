-- Load only into an empty, isolated QA database with the public-site schema.
-- All records are invented. Conflicts abort the transaction.
BEGIN;
INSERT INTO journeys (id, title, slug, description, status, journey_type_slug, region, image,
                      price, duration, category, page_title, meta_description, hero_image_url, hero_image_alt, data, created_at, updated_at)
VALUES
 ('00000000-0000-4000-8000-000000000101', 'Fixture Museum Walk', 'qa-museum-walk',
  'A synthetic museum itinerary.', 'active', 'deep-discovery', 'Southwest China', '/logo.png', 100, '1 day', 'Culture',
  'Fixture Museum Walk', 'Museum itinerary.', '/logo.png', 'Fixture museum',
  '{"itinerary":[],"highlights":[],"included":[],"excluded":[]}', '2026-01-01', '2026-01-01'),
 ('00000000-0000-4000-8000-000000000102', 'Fixture Quiet Walk', 'qa-quiet-walk',
  'Synthetic medical recovery itinerary.', 'active', 'deep-discovery', 'Southwest China', '/logo.png', 100, '1 day', 'Culture',
  'Fixture Quiet Walk', 'Synthetic recovery itinerary.', '/logo.png', 'Fixture walk',
  '{}', '2026-01-01', '2026-01-01');
INSERT INTO articles (id, title, slug, author, category, content, status, cover_image, created_at, updated_at)
VALUES
 ('00000000-0000-4000-8000-000000000201', 'Fixture City Guide', 'qa-city-guide', 'QA', 'China Travel Planning',
  '<p>A synthetic guide to museums.</p>', 'active', '/logo.png', '2026-01-01', '2026-01-01'),
 ('00000000-0000-4000-8000-000000000202', 'Fixture City Notes', 'qa-city-notes', 'QA', 'China Travel Planning',
  '<p>Synthetic treatment and recovery guide.</p>', 'active', '/logo.png', '2026-01-01', '2026-01-01');
COMMIT;
