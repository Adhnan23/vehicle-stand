-- When drivers go on and off, for the admin log. Taps on "Still available" are not kept.
CREATE TABLE driver_events (driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE, event TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX driver_events_at ON driver_events(at);
