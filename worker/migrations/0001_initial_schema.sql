-- Phase 1: Initial Cloudflare D1 (SQLite) schema for Fastavel Meal Management
-- Matches existing SQLAlchemy models and Alembic constraints/indexes.

PRAGMA foreign_keys = ON;

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE',
  first_login_completed INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_login_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role);

-- 2. students
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  student_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  hostel_name TEXT NOT NULL,
  food_category TEXT NOT NULL DEFAULT 'VEG',
  first_login_completed INTEGER NOT NULL DEFAULT 0,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- 3. food_servers
CREATE TABLE IF NOT EXISTS food_servers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  server_code TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  counter_name TEXT NOT NULL DEFAULT 'Main Counter',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- 4. meal_session_configs
CREATE TABLE IF NOT EXISTS meal_session_configs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meal_type TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  veg_menu TEXT NOT NULL DEFAULT '',
  non_veg_menu TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- 5. meal_sessions
CREATE TABLE IF NOT EXISTS meal_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  veg_menu TEXT NOT NULL DEFAULT '',
  non_veg_menu TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_session_date_meal_type UNIQUE (session_date, meal_type)
);
CREATE INDEX IF NOT EXISTS ix_meal_sessions_session_date ON meal_sessions (session_date);
CREATE INDEX IF NOT EXISTS ix_meal_sessions_meal_type ON meal_sessions (meal_type);

-- 6. meal_tokens
CREATE TABLE IF NOT EXISTS meal_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  meal_session_id INTEGER NOT NULL REFERENCES meal_sessions (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  expires_at TEXT NOT NULL,
  generated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  used_at TEXT,
  used_by_server_id INTEGER REFERENCES food_servers (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_meal_tokens_student_id ON meal_tokens (student_id);
CREATE INDEX IF NOT EXISTS ix_meal_tokens_meal_session_id ON meal_tokens (meal_session_id);
CREATE INDEX IF NOT EXISTS ix_meal_tokens_status ON meal_tokens (status);

-- 7. meal_collections
CREATE TABLE IF NOT EXISTS meal_collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  meal_session_id INTEGER NOT NULL REFERENCES meal_sessions (id) ON DELETE CASCADE,
  meal_type TEXT NOT NULL,
  food_category TEXT NOT NULL,
  token_id INTEGER NOT NULL UNIQUE REFERENCES meal_tokens (id) ON DELETE RESTRICT,
  server_id INTEGER REFERENCES food_servers (id) ON DELETE SET NULL,
  collected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_student_meal_session UNIQUE (student_id, meal_session_id)
);
CREATE INDEX IF NOT EXISTS ix_meal_collections_student_id ON meal_collections (student_id);
CREATE INDEX IF NOT EXISTS ix_meal_collections_meal_session_id ON meal_collections (meal_session_id);
CREATE INDEX IF NOT EXISTS ix_meal_collections_meal_type ON meal_collections (meal_type);
CREATE INDEX IF NOT EXISTS ix_meal_collections_server_id ON meal_collections (server_id);

-- 8. meal_transactions
CREATE TABLE IF NOT EXISTS meal_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  meal_id INTEGER NOT NULL REFERENCES meal_sessions (id) ON DELETE CASCADE,
  meal_type TEXT NOT NULL,
  meal_date TEXT NOT NULL,
  collection_status TEXT NOT NULL DEFAULT 'Not Received',
  collected_at TEXT,
  server_id INTEGER REFERENCES food_servers (id) ON DELETE SET NULL,
  CONSTRAINT uq_meal_tx_student_meal_date UNIQUE (student_id, meal_id, meal_date)
);
CREATE INDEX IF NOT EXISTS ix_meal_transactions_student_id ON meal_transactions (student_id);
CREATE INDEX IF NOT EXISTS ix_meal_transactions_meal_id ON meal_transactions (meal_id);
CREATE INDEX IF NOT EXISTS ix_meal_transactions_meal_type ON meal_transactions (meal_type);
CREATE INDEX IF NOT EXISTS ix_meal_transactions_meal_date ON meal_transactions (meal_date);
CREATE INDEX IF NOT EXISTS ix_meal_transactions_collection_status ON meal_transactions (collection_status);

-- 9. weekly_menu_entries
CREATE TABLE IF NOT EXISTS weekly_menu_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day_of_week INTEGER NOT NULL,
  meal_type TEXT NOT NULL,
  veg_dish TEXT NOT NULL DEFAULT '',
  non_veg_dish TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CONSTRAINT uq_weekly_day_meal UNIQUE (day_of_week, meal_type)
);
CREATE INDEX IF NOT EXISTS ix_weekly_menu_entries_day_of_week ON weekly_menu_entries (day_of_week);
CREATE INDEX IF NOT EXISTS ix_weekly_menu_entries_meal_type ON weekly_menu_entries (meal_type);

-- 10. otp_verifications
CREATE TABLE IF NOT EXISTS otp_verifications (
  otp_id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  student_id INTEGER REFERENCES students (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL DEFAULT 'LOGIN',
  otp_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  invalidated INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS ix_otp_verifications_user_id ON otp_verifications (user_id);
CREATE INDEX IF NOT EXISTS ix_otp_verifications_student_id ON otp_verifications (student_id);

-- 11. revoked_refresh_tokens
CREATE TABLE IF NOT EXISTS revoked_refresh_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jti TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  revoked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- 12. rejected_scan_attempts
CREATE TABLE IF NOT EXISTS rejected_scan_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER REFERENCES meal_tokens (id) ON DELETE SET NULL,
  student_id INTEGER REFERENCES students (id) ON DELETE SET NULL,
  server_id INTEGER REFERENCES food_servers (id) ON DELETE SET NULL,
  meal_type TEXT,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS ix_rejected_scan_attempts_reason ON rejected_scan_attempts (reason);

-- 13. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS ix_audit_logs_user_id ON audit_logs (user_id);
CREATE INDEX IF NOT EXISTS ix_audit_logs_action ON audit_logs (action);
