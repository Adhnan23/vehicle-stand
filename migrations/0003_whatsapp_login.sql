-- The office sends login links on WhatsApp instead of SMS codes. One active link per driver; a new one replaces the old.
DROP TABLE login_codes;
DROP TABLE sms_log;
CREATE TABLE login_links (
  driver_id INTEGER PRIMARY KEY REFERENCES drivers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
-- Language chosen when registering, used for the WhatsApp message.
ALTER TABLE drivers ADD COLUMN lang TEXT NOT NULL DEFAULT 'si';
