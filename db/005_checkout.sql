CREATE TABLE checkout_orders(booking_id bigint PRIMARY KEY REFERENCES bookings,provider_order_id text UNIQUE NOT NULL,amount_paise integer NOT NULL CHECK(amount_paise>0));
CREATE TABLE payment_events(event_id text PRIMARY KEY,received_at timestamptz NOT NULL DEFAULT now());
