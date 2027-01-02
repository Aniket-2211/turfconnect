ALTER TABLE turfs ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE turfs ADD COLUMN IF NOT EXISTS photo_gallery text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS password_resets (
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 token_hash text NOT NULL UNIQUE,
 requested_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL
);
