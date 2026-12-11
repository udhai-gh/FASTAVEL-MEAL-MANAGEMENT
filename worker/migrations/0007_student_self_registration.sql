-- Student Self-Registration System: dropdown options, student year, and pending_student_registrations
ALTER TABLE students ADD COLUMN year TEXT;

CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS academic_years (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS hostels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO departments (name, is_active) VALUES
  ('Computer Science and Engineering', 1),
  ('Information Technology', 1),
  ('Electronics and Communication Engineering', 1),
  ('Electrical and Electronics Engineering', 1),
  ('Mechanical Engineering', 1);

INSERT OR IGNORE INTO academic_years (name, sort_order, is_active) VALUES
  ('1st Year', 1, 1),
  ('2nd Year', 2, 1),
  ('3rd Year', 3, 1),
  ('4th Year', 4, 1);

INSERT OR IGNORE INTO hostels (name, is_active) VALUES
  ('Emerald Hostel', 1),
  ('Pearl Hostel', 1),
  ('Ruby Hostel', 1),
  ('Sapphire Hostel', 1);

CREATE TABLE IF NOT EXISTS pending_student_registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collection_link_id INTEGER NOT NULL REFERENCES photo_collection_links(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    department TEXT NOT NULL,
    year TEXT NOT NULL,
    food_category TEXT NOT NULL,
    hostel_name TEXT NOT NULL,
    photo_data_url TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    rejection_reason TEXT,
    reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS ix_pending_reg_status ON pending_student_registrations(status);
CREATE INDEX IF NOT EXISTS ix_pending_reg_student_id ON pending_student_registrations(student_id);
CREATE INDEX IF NOT EXISTS ix_pending_reg_dept_year ON pending_student_registrations(department, year);
