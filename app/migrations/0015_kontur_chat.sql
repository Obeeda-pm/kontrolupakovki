-- Чат «Справки»: сборщик ↔ руководитель (Контур v86). thread — отпечаток ключа рабочего места.
CREATE TABLE IF NOT EXISTS kontur_chat (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 thread TEXT NOT NULL,
 sender TEXT NOT NULL,
 author TEXT NOT NULL,
 body TEXT NOT NULL,
 created_at TEXT NOT NULL,
 seen_at TEXT,
 manager_id INTEGER
);
CREATE INDEX IF NOT EXISTS kontur_chat_thread ON kontur_chat (thread, id);
CREATE INDEX IF NOT EXISTS kontur_chat_unseen ON kontur_chat (sender, seen_at);
