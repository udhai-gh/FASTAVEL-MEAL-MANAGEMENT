-- Replace initial placeholder hostels with H BLOCK, J BLOCK, K BLOCK
DELETE FROM hostels WHERE name IN ('Emerald Hostel', 'Pearl Hostel', 'Ruby Hostel', 'Sapphire Hostel');

INSERT OR IGNORE INTO hostels (name, is_active) VALUES
  ('H BLOCK', 1),
  ('J BLOCK', 1),
  ('K BLOCK', 1);
