-- paid_until is the last paid day (YYYY-MM-DD, Sri Lanka time).
ALTER TABLE drivers ADD COLUMN paid_until TEXT;
ALTER TABLE drivers ADD COLUMN blocked_reason TEXT;
ALTER TABLE drivers ADD COLUMN prompted_at INTEGER;
ALTER TABLE drivers ADD COLUMN reminded_for TEXT;

CREATE TABLE payments (
  id INTEGER PRIMARY KEY,
  driver_id INTEGER NOT NULL REFERENCES drivers(id),
  kind TEXT NOT NULL CHECK (kind IN ('registration', 'monthly')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  paid_at INTEGER NOT NULL,
  recorded_by TEXT NOT NULL,
  paid_until_before TEXT,
  cancelled_at INTEGER,
  cancelled_by TEXT,
  cancelled_note TEXT
);
CREATE INDEX payments_driver ON payments(driver_id);
CREATE TABLE admin_log (id INTEGER PRIMARY KEY, driver_id INTEGER NOT NULL, action TEXT NOT NULL, reason TEXT, staff TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX admin_log_driver ON admin_log(driver_id);
-- One phone per driver: the latest phone gets the notifications.
CREATE TABLE push_subscriptions (driver_id INTEGER PRIMARY KEY REFERENCES drivers(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE);
CREATE TABLE call_taps (driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE, at INTEGER NOT NULL);
CREATE INDEX call_taps_driver ON call_taps(driver_id, at);

-- Text values, because a phone number loses its leading 0 in an integer column.
DROP TABLE settings;
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
