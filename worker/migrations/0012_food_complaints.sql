-- Food complaints submitted by students to their Catering Admin
CREATE TABLE IF NOT EXISTS food_complaints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  catering_id INTEGER NOT NULL DEFAULT 1,
  student_id INTEGER NOT NULL,
  student_roll_no TEXT NOT NULL,
  student_name TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  meal_date TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  admin_reply TEXT NOT NULL DEFAULT '',
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (catering_id) REFERENCES caterings(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_food_complaints_catering_created
  ON food_complaints(catering_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_food_complaints_student_created
  ON food_complaints(student_id, created_at DESC);
