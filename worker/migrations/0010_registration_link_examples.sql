-- Add per-link example roll number and college email (for dynamic email domain validation per catering/college)
ALTER TABLE photo_collection_links ADD COLUMN example_roll_number TEXT NOT NULL DEFAULT '717825F255';
ALTER TABLE photo_collection_links ADD COLUMN example_email TEXT NOT NULL DEFAULT '717825f255@kce.ac.in';
