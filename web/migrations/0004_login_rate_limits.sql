-- otrails-edge: app-layer login brute-force protection

CREATE TABLE IF NOT EXISTS login_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
