ALTER TABLE users ADD COLUMN password_hash text;
CREATE TABLE sessions(token_hash text PRIMARY KEY,user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,expires_at timestamptz NOT NULL);
CREATE INDEX sessions_expiry_idx ON sessions(expires_at);
