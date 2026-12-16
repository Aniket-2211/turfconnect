ALTER TABLE bookings ADD COLUMN source text NOT NULL DEFAULT 'online' CHECK(source IN ('online','offline'));
ALTER TABLE bookings ADD COLUMN offline_reference text;
