-- Additive migration: existing gateway shares retain test mode and verified payment history.
ALTER TABLE split_shares ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'test' CHECK (mode IN ('test','tracking'));
ALTER TABLE split_shares ADD COLUMN IF NOT EXISTS pledged_at timestamptz;
ALTER TABLE split_shares ADD COLUMN IF NOT EXISTS reported_received_at timestamptz;
-- A tracking-only record must never be treated as a verified gateway payment.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='split_shares'::regclass AND conname='split_tracking_no_gateway_payment') THEN
  ALTER TABLE split_shares ADD CONSTRAINT split_tracking_no_gateway_payment CHECK (
   mode<>'tracking' OR (provider_order_id IS NULL AND provider_payment_id IS NULL AND paid_at IS NULL)
  );
 END IF;
END $$;
