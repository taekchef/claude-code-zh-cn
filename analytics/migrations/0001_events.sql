CREATE TABLE IF NOT EXISTS days (
  day TEXT NOT NULL,
  subject TEXT NOT NULL,
  rev INTEGER NOT NULL,
  channel TEXT NOT NULL,
  method TEXT NOT NULL,
  os TEXT NOT NULL,
  version TEXT NOT NULL,
  fresh INTEGER NOT NULL CHECK(fresh IN(0,1)),
  first_active INTEGER NOT NULL CHECK(first_active IN(0,1)),
  ready INTEGER NOT NULL CHECK(ready IN(0,1)),
  fallback INTEGER NOT NULL CHECK(fallback IN(0,1)),
  active INTEGER NOT NULL CHECK(active IN(0,1)),
  sessions INTEGER NOT NULL,
  sid_gap INTEGER NOT NULL CHECK(sid_gap IN(0,1)),
  PRIMARY KEY(day,subject)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS by_subject_day ON days(subject,day);
CREATE UNIQUE INDEX IF NOT EXISTS one_fresh ON days(subject) WHERE fresh=1;
CREATE UNIQUE INDEX IF NOT EXISTS one_first ON days(subject) WHERE first_active=1;
-- A daily revision may carry a newer version, but cannot re-attribute an installation.
CREATE TRIGGER IF NOT EXISTS consistent_dimensions
BEFORE INSERT ON days
WHEN EXISTS (
 SELECT 1 FROM days WHERE subject = NEW.subject
 AND (channel <> NEW.channel OR method <> NEW.method OR os <> NEW.os)
)
BEGIN
 SELECT RAISE(ABORT, 'inconsistent_dimensions');
END;
