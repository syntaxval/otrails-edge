-- Incremental live tracks (added via weekly Garmin sync or browser upload)
-- Rendered alongside pre-baked historical vector tiles and merged into /api/summary.

CREATE TABLE IF NOT EXISTS live_tracks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  feature_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, activity_id)
);

CREATE INDEX IF NOT EXISTS idx_live_tracks_user ON live_tracks(user_id);
