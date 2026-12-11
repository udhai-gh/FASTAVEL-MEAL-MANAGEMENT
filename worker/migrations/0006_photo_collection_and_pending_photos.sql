-- Stage 1 & Stage 2: Student Photo Collection Links and Pending Student Photos
CREATE TABLE IF NOT EXISTS photo_collection_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    class_name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT,
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_photo_collection_links_token ON photo_collection_links(token);

CREATE TABLE IF NOT EXISTS pending_student_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collection_link_id INTEGER NOT NULL REFERENCES photo_collection_links(id) ON DELETE CASCADE,
    roll_number TEXT NOT NULL,
    submitted_name TEXT NOT NULL,
    photo_data_url TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    imported_at TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_pending_photos_link_roll ON pending_student_photos(collection_link_id, roll_number);
CREATE INDEX IF NOT EXISTS ix_pending_photos_status ON pending_student_photos(status);
