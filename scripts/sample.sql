-- Local testing only: bun run sample. Safe to run again; it resets these three drivers.
INSERT INTO drivers (status, name, nic, phone, phone_verified_at, vehicle_type, vehicle_number, model, colour, waiting_since, last_confirmed_at, consented_at, created_at, paid_until) VALUES
('approved', 'Sample Nimal', '199000000001', '0770000001', 1, 'three_wheeler', 'ABC-1234', 'Bajaj RE', 'Green', unixepoch()*1000-1500000, unixepoch()*1000, 1, 1, date('now', '+60 days')),
('approved', 'Sample Fathima', '199000000002', '0770000002', 1, 'van', 'PB-4321', 'Toyota HiAce', 'White', unixepoch()*1000-600000, unixepoch()*1000, 1, 1, date('now', '+2 days')),
('approved', 'Sample Kumar', '199000000003', '0770000003', 1, 'lorry', 'LK-9876', 'Isuzu Elf', 'Blue', NULL, NULL, 1, 1, date('now', '-5 days'))
ON CONFLICT (phone) DO UPDATE SET waiting_since = excluded.waiting_since, last_confirmed_at = excluded.last_confirmed_at, paid_until = excluded.paid_until, colour = excluded.colour, blocked_reason = NULL;
