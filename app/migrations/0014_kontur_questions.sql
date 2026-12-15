-- Вопросы из «Справки» руководителю (Контур v85).
CREATE TABLE IF NOT EXISTS kontur_questions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 device_hash TEXT NOT NULL,
 author TEXT NOT NULL,
 question TEXT NOT NULL,
 context TEXT,
 created_at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open',
 answer TEXT,
 answered_at TEXT,
 answered_by INTEGER,
 seen_at TEXT
);
CREATE INDEX IF NOT EXISTS kontur_questions_status ON kontur_questions (status, id);
CREATE INDEX IF NOT EXISTS kontur_questions_device ON kontur_questions (device_hash, id);
