-- Bonus rate for packers (rubles per counted item), edited by the manager on the statistics tab.
CREATE TABLE IF NOT EXISTS app_settings (
 key TEXT PRIMARY KEY NOT NULL,
 value TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 updated_by INTEGER REFERENCES users(id)
);
