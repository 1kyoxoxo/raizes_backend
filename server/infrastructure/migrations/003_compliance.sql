ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'MOCK';
CREATE TABLE access_logs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  user_role TEXT,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
