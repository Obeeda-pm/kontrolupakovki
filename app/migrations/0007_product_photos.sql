CREATE TABLE IF NOT EXISTS product_photos (
  article TEXT PRIMARY KEY NOT NULL,
  image_base64 TEXT NOT NULL,
  content_type TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
