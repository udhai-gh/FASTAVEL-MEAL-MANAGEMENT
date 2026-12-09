-- Phase 5: Add date_meal_menus table and meal_tokens.raw_token for manual admin token generation

CREATE TABLE IF NOT EXISTS date_meal_menus (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meal_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  veg_dish TEXT NOT NULL DEFAULT '',
  non_veg_dish TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_date_meal_menu UNIQUE (meal_date, meal_type)
);
CREATE INDEX IF NOT EXISTS ix_date_meal_menus_meal_date ON date_meal_menus (meal_date);
CREATE INDEX IF NOT EXISTS ix_date_meal_menus_meal_type ON date_meal_menus (meal_type);

ALTER TABLE meal_tokens ADD COLUMN raw_token TEXT;
