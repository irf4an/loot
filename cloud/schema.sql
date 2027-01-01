-- Use a dedicated D1 database for this installation. The session binds each operation to its owner.
CREATE TABLE IF NOT EXISTS public_grants (
  code TEXT PRIMARY KEY, challenge TEXT NOT NULL, expires INTEGER NOT NULL,
  scope TEXT NOT NULL, email TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS grant_expiration ON public_grants(expires);
CREATE TABLE IF NOT EXISTS public_sessions (
  digest TEXT PRIMARY KEY, scope TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiration ON public_sessions(expires);
CREATE TABLE IF NOT EXISTS public_cards (
  scope TEXT NOT NULL, id TEXT NOT NULL, rev TEXT NOT NULL, payload TEXT NOT NULL,
  bytes INTEGER NOT NULL, PRIMARY KEY(scope,id)
);
CREATE INDEX IF NOT EXISTS card_usage ON public_cards(scope,bytes);
