-- Multi-Catering SaaS Architecture Migration
PRAGMA foreign_keys = OFF;

-- 1. roles
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO roles (code, name, description) VALUES
  ('SUPER_ADMIN', 'Super Admin', 'Platform owner with full multi-catering visibility and control'),
  ('ADMIN', 'Catering Admin', 'Independent administrator scoped to a single Catering company'),
  ('STUDENT', 'Student', 'Hostel student scoped to their assigned Catering company'),
  ('FOOD_SERVER', 'Food Server', 'Counter staff scoped to their assigned Catering company');

-- 2. caterings
CREATE TABLE IF NOT EXISTS caterings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  is_active INTEGER NOT NULL DEFAULT 1,
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO caterings (id, code, name, contact_email, status, is_active, settings_json)
VALUES (1, 'DEFAULT', 'Fastavel Default Catering', 'udhayadurai.0804@gmail.com', 'ACTIVE', 1, '{}');

-- 3. platform_settings
CREATE TABLE IF NOT EXISTS platform_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  setting_key TEXT NOT NULL UNIQUE,
  setting_value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO platform_settings (setting_key, setting_value) VALUES
  ('platform_name', 'Fastavel Meal Management'),
  ('allow_self_registration', 'true'),
  ('default_timezone', 'Asia/Kolkata'),
  ('support_email', 'support@fastavel.edu');

-- 4. Add catering_id to users and create Super Admin
ALTER TABLE users ADD COLUMN catering_id INTEGER REFERENCES caterings(id) ON DELETE SET NULL;
UPDATE users SET catering_id = 1 WHERE role != 'SUPER_ADMIN' AND catering_id IS NULL;
CREATE INDEX IF NOT EXISTS ix_users_catering_id ON users(catering_id);

INSERT OR IGNORE INTO users (username, email, password_hash, role, catering_id, account_status, first_login_completed, is_active)
VALUES (
  'superadmin',
  'superadmin@fastavel.edu',
  'pbkdf2_sha256$100000$6VrJRQ9ve1aLuCeTUQuPSg==$SzP4/UmU2Dwj7vbz+/a9Bm9CG3Ojh7DSN63YqraWbVc=',
  'SUPER_ADMIN',
  NULL,
  'ACTIVE',
  1,
  1
);

-- 5. catering_admins
CREATE TABLE IF NOT EXISTS catering_admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL REFERENCES caterings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS ix_catering_admins_catering_id ON catering_admins(catering_id);

INSERT OR IGNORE INTO catering_admins (catering_id, user_id, name, is_active)
SELECT COALESCE(catering_id, 1), id, username, is_active FROM users WHERE role = 'ADMIN';

-- 6. Add catering_id to core entity & transaction tables (preserving all existing IDs and rows)
ALTER TABLE students ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_students_catering_id ON students(catering_id);

ALTER TABLE food_servers ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_food_servers_catering_id ON food_servers(catering_id);

ALTER TABLE meal_tokens ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_meal_tokens_catering_id ON meal_tokens(catering_id);

ALTER TABLE meal_collections ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_meal_collections_catering_id ON meal_collections(catering_id);

ALTER TABLE meal_transactions ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_meal_transactions_catering_id ON meal_transactions(catering_id);

ALTER TABLE photo_collection_links ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_photo_collection_links_catering_id ON photo_collection_links(catering_id);

ALTER TABLE pending_student_photos ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_pending_student_photos_catering_id ON pending_student_photos(catering_id);

ALTER TABLE pending_student_registrations ADD COLUMN catering_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS ix_pending_student_registrations_catering_id ON pending_student_registrations(catering_id);

ALTER TABLE rejected_scan_attempts ADD COLUMN catering_id INTEGER REFERENCES caterings(id);
UPDATE rejected_scan_attempts SET catering_id = 1 WHERE catering_id IS NULL;
CREATE INDEX IF NOT EXISTS ix_rejected_scan_attempts_catering_id ON rejected_scan_attempts(catering_id);

ALTER TABLE audit_logs ADD COLUMN catering_id INTEGER REFERENCES caterings(id);
UPDATE audit_logs SET catering_id = 1 WHERE catering_id IS NULL;
CREATE INDEX IF NOT EXISTS ix_audit_logs_catering_id ON audit_logs(catering_id);

-- 7. Rebuild config/menu/dropdown tables with composite (catering_id, ...) unique constraints
CREATE TABLE meal_session_configs_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  meal_type TEXT NOT NULL,
  display_name TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  veg_menu TEXT NOT NULL DEFAULT '',
  non_veg_menu TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_catering_meal_config UNIQUE (catering_id, meal_type)
);
INSERT INTO meal_session_configs_new (id, catering_id, meal_type, display_name, start_time, end_time, is_enabled, veg_menu, non_veg_menu, updated_at)
SELECT id, 1, meal_type, display_name, start_time, end_time, is_enabled, veg_menu, non_veg_menu, updated_at FROM meal_session_configs;
DROP TABLE meal_session_configs;
ALTER TABLE meal_session_configs_new RENAME TO meal_session_configs;
CREATE INDEX IF NOT EXISTS ix_meal_session_configs_catering_id ON meal_session_configs(catering_id);

CREATE TABLE meal_sessions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  session_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  veg_menu TEXT NOT NULL DEFAULT '',
  non_veg_menu TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_catering_session_date_meal UNIQUE (catering_id, session_date, meal_type)
);
INSERT INTO meal_sessions_new (id, catering_id, session_date, meal_type, start_time, end_time, is_enabled, veg_menu, non_veg_menu, created_at)
SELECT id, 1, session_date, meal_type, start_time, end_time, is_enabled, veg_menu, non_veg_menu, created_at FROM meal_sessions;
DROP TABLE meal_sessions;
ALTER TABLE meal_sessions_new RENAME TO meal_sessions;
CREATE INDEX IF NOT EXISTS ix_meal_sessions_catering_id ON meal_sessions(catering_id);
CREATE INDEX IF NOT EXISTS ix_meal_sessions_session_date ON meal_sessions(session_date);
CREATE INDEX IF NOT EXISTS ix_meal_sessions_meal_type ON meal_sessions(meal_type);

CREATE TABLE weekly_menu_entries_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL,
  meal_type TEXT NOT NULL,
  regular_dish TEXT NOT NULL DEFAULT '',
  veg_dish TEXT NOT NULL DEFAULT '',
  non_veg_dish TEXT NOT NULL DEFAULT '',
  veg_special_dish TEXT NOT NULL DEFAULT '',
  non_veg_special_dish TEXT NOT NULL DEFAULT '',
  special_dish TEXT NOT NULL DEFAULT '',
  special_dish_available INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_catering_weekly_day_meal UNIQUE (catering_id, day_of_week, meal_type)
);
INSERT INTO weekly_menu_entries_new (id, catering_id, day_of_week, meal_type, regular_dish, veg_dish, non_veg_dish, veg_special_dish, non_veg_special_dish, special_dish, special_dish_available, is_published, published_at, updated_at)
SELECT id, 1, day_of_week, meal_type, regular_dish, veg_dish, non_veg_dish, veg_special_dish, non_veg_special_dish, special_dish, special_dish_available, is_published, published_at, updated_at FROM weekly_menu_entries;
DROP TABLE weekly_menu_entries;
ALTER TABLE weekly_menu_entries_new RENAME TO weekly_menu_entries;
CREATE INDEX IF NOT EXISTS ix_weekly_menu_entries_catering_id ON weekly_menu_entries(catering_id);

CREATE TABLE date_meal_menus_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  meal_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  veg_dish TEXT NOT NULL DEFAULT '',
  non_veg_dish TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_catering_date_meal_menu UNIQUE (catering_id, meal_date, meal_type)
);
INSERT INTO date_meal_menus_new (id, catering_id, meal_date, meal_type, veg_dish, non_veg_dish, description, created_at, updated_at)
SELECT id, 1, meal_date, meal_type, veg_dish, non_veg_dish, description, created_at, updated_at FROM date_meal_menus;
DROP TABLE date_meal_menus;
ALTER TABLE date_meal_menus_new RENAME TO date_meal_menus;
CREATE INDEX IF NOT EXISTS ix_date_meal_menus_catering_id ON date_meal_menus(catering_id);

CREATE TABLE departments_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_catering_department UNIQUE (catering_id, name)
);
INSERT INTO departments_new (id, catering_id, name, is_active, created_at)
SELECT id, 1, name, is_active, created_at FROM departments;
DROP TABLE departments;
ALTER TABLE departments_new RENAME TO departments;
CREATE INDEX IF NOT EXISTS ix_departments_catering_id ON departments(catering_id);

CREATE TABLE academic_years_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_catering_year UNIQUE (catering_id, name)
);
INSERT INTO academic_years_new (id, catering_id, name, sort_order, is_active, created_at)
SELECT id, 1, name, sort_order, is_active, created_at FROM academic_years;
DROP TABLE academic_years;
ALTER TABLE academic_years_new RENAME TO academic_years;
CREATE INDEX IF NOT EXISTS ix_academic_years_catering_id ON academic_years(catering_id);

CREATE TABLE hostels_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_catering_hostel UNIQUE (catering_id, name)
);
INSERT INTO hostels_new (id, catering_id, name, is_active, created_at)
SELECT id, 1, name, is_active, created_at FROM hostels;
DROP TABLE hostels;
ALTER TABLE hostels_new RENAME TO hostels;
CREATE INDEX IF NOT EXISTS ix_hostels_catering_id ON hostels(catering_id);

PRAGMA foreign_keys = ON;
