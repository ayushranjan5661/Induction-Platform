-- The built-in presenters (except the two founders, who stay 2D cartoons) are shown as 3D cartoons
-- (`appearance.toon3d`, data only; appearance is JSON). Presenters an admin already set keep theirs.
UPDATE "Avatar" SET "appearance" = "appearance" || '{"toon3d": true}'::jsonb
WHERE "name" IN ('Maya', 'Zara', 'Arjun', 'Priya', 'Kabir', 'Anika') AND NOT ("appearance" ? 'toon3d');
