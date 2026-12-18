-- One public repository snapshot. No Traffic responses, credentials or installation data.
CREATE TABLE IF NOT EXISTS github_public (
  repo TEXT PRIMARY KEY,
  as_of TEXT NOT NULL,
  payload TEXT NOT NULL
);
