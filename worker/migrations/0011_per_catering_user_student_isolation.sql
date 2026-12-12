-- Isolate users, students, and food_servers per catering company so different caterings
-- can independently register students/servers without cross-catering ID or email collisions.

PRAGMA foreign_keys = OFF;

-- 1. Rebuild users with per-catering uniqueness (and global uniqueness for SUPER_ADMIN where catering_id IS NULL)
CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE',
  first_login_completed INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_login_at TEXT,
  catering_id INTEGER REFERENCES caterings(id) ON DELETE CASCADE,
  CONSTRAINT uq_catering_username UNIQUE (catering_id, username),
  CONSTRAINT uq_catering_email UNIQUE (catering_id, email)
);
INSERT INTO users_new (id, username, email, password_hash, role, account_status, first_login_completed, is_active, created_at, updated_at, last_login_at, catering_id)
SELECT id, username, email, password_hash, role, account_status, first_login_completed, is_active, created_at, updated_at, last_login_at, catering_id FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role);
CREATE INDEX IF NOT EXISTS ix_users_catering_id ON users (catering_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_superadmin_username ON users (username) WHERE catering_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_superadmin_email ON users (email) WHERE catering_id IS NULL;

-- 2. Rebuild students with per-catering uniqueness
CREATE TABLE students_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  student_id TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  hostel_name TEXT NOT NULL,
  food_category TEXT NOT NULL DEFAULT 'VEG',
  first_login_completed INTEGER NOT NULL DEFAULT 0,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  profile_photo_url TEXT,
  year TEXT,
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  CONSTRAINT uq_catering_student_id UNIQUE (catering_id, student_id),
  CONSTRAINT uq_catering_student_email UNIQUE (catering_id, email)
);
INSERT INTO students_new (id, user_id, student_id, email, password_hash, name, department, hostel_name, food_category, first_login_completed, account_status, is_active, created_at, updated_at, profile_photo_url, year, catering_id)
SELECT id, user_id, student_id, email, password_hash, name, department, hostel_name, food_category, first_login_completed, account_status, is_active, created_at, updated_at, profile_photo_url, year, catering_id FROM students;
DROP TABLE students;
ALTER TABLE students_new RENAME TO students;
CREATE INDEX IF NOT EXISTS ix_students_catering_id ON students (catering_id);

-- 3. Rebuild food_servers with per-catering uniqueness
CREATE TABLE food_servers_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  server_code TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  counter_name TEXT NOT NULL DEFAULT 'Main Counter',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  catering_id INTEGER NOT NULL DEFAULT 1 REFERENCES caterings(id) ON DELETE CASCADE,
  CONSTRAINT uq_catering_server_code UNIQUE (catering_id, server_code),
  CONSTRAINT uq_catering_server_email UNIQUE (catering_id, email)
);
INSERT INTO food_servers_new (id, user_id, server_code, email, name, counter_name, is_active, created_at, updated_at, catering_id)
SELECT id, user_id, server_code, email, name, counter_name, is_active, created_at, updated_at, catering_id FROM food_servers;
DROP TABLE food_servers;
ALTER TABLE food_servers_new RENAME TO food_servers;
CREATE INDEX IF NOT EXISTS ix_food_servers_catering_id ON food_servers (catering_id);

PRAGMA foreign_keys = ON;
