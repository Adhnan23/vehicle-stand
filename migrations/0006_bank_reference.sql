-- Empty means cash. The same bank reference cannot be used for two payments, so a copied slip is caught.
ALTER TABLE payments ADD COLUMN reference TEXT;
CREATE UNIQUE INDEX payments_reference ON payments(reference) WHERE reference IS NOT NULL AND cancelled_at IS NULL;
