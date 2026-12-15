CREATE TABLE scanner_cards (
 user_id INTEGER PRIMARY KEY REFERENCES users(id),
 token_hash TEXT NOT NULL UNIQUE,
 issued_at TEXT NOT NULL,
 issued_by INTEGER NOT NULL REFERENCES users(id)
);
CREATE TABLE scanner_stations (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 active INTEGER NOT NULL DEFAULT 1,
 run_id TEXT,
 server_epoch TEXT,
 created_at TEXT NOT NULL,
 created_by INTEGER NOT NULL REFERENCES users(id)
);
CREATE TABLE scanner_bindings (
 station_id INTEGER NOT NULL REFERENCES scanner_stations(id),
 device_key TEXT NOT NULL,
 run_id TEXT NOT NULL,
 work_date TEXT NOT NULL,
 user_id INTEGER NOT NULL REFERENCES users(id),
 bound_at TEXT NOT NULL,
 PRIMARY KEY(station_id, device_key)
);
CREATE TABLE scanner_events (
 station_id INTEGER NOT NULL REFERENCES scanner_stations(id),
 event_id TEXT NOT NULL,
 result_json TEXT,
 created_at TEXT NOT NULL,
 PRIMARY KEY(station_id, event_id)
);
