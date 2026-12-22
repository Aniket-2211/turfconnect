CREATE TABLE IF NOT EXISTS split_shares (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 booking_id bigint NOT NULL REFERENCES bookings(id),
 token text UNIQUE NOT NULL,
 position integer NOT NULL CHECK(position>0),
 amount_paise integer NOT NULL CHECK(amount_paise>0),
 provider_order_id text UNIQUE,
 provider_payment_id text UNIQUE,
 paid_at timestamptz,
 UNIQUE(booking_id,position)
);
CREATE TABLE IF NOT EXISTS review_links (
 booking_id bigint PRIMARY KEY REFERENCES bookings(id),
 token text UNIQUE NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION flag_expired_split_payments() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IN ('cancelled','expired') AND OLD.status<>NEW.status AND EXISTS(SELECT 1 FROM split_shares WHERE booking_id=NEW.id) THEN
  UPDATE payments SET status='refund_required' WHERE booking_id=NEW.id AND status='captured';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER split_expiry AFTER UPDATE OF status ON bookings FOR EACH ROW EXECUTE FUNCTION flag_expired_split_payments();
