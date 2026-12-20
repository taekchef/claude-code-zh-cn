-- Single administrator. The password verification key stays in Worker secrets.
CREATE TABLE IF NOT EXISTS admin_login (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  verifier TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  digest TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
) WITHOUT ROWID;
