-- All times are Unix milliseconds.
CREATE TABLE drivers (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  name TEXT NOT NULL,
  nic TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('three_wheeler', 'motorbike', 'car', 'van', 'lorry')),
  vehicle_number TEXT NOT NULL UNIQUE,
  model TEXT NOT NULL,
  colour TEXT NOT NULL,
  waiting_since INTEGER,
  last_confirmed_at INTEGER,
  phone_verified_at INTEGER,
  consented_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  approved_by TEXT,
  approved_at INTEGER
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_driver ON sessions(driver_id);
CREATE TABLE login_codes (
  phone TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
CREATE TABLE sms_log (phone TEXT NOT NULL, sent_at INTEGER NOT NULL);
CREATE INDEX sms_log_sent ON sms_log(sent_at);
CREATE TABLE settings (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO settings VALUES ('ask_minutes', 30), ('grace_minutes', 10);
