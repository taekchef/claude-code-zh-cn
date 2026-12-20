-- Opted-in GenUI daily snapshots. The Claude Code installation table stays untouched.
CREATE TABLE IF NOT EXISTS genui_days (
  day TEXT NOT NULL,
  subject TEXT NOT NULL,
  version TEXT NOT NULL,
  os TEXT NOT NULL,
  total INTEGER NOT NULL CHECK(total>0),
  counts TEXT NOT NULL CHECK(json_valid(counts)),
  PRIMARY KEY(day,subject,version)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS genui_by_install ON genui_days(subject,day);
