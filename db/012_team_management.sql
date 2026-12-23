-- Additive: retain every existing booking, team and member.
ALTER TABLE teams ADD COLUMN IF NOT EXISTS sport text NOT NULL DEFAULT 'Football';
ALTER TABLE teams ADD COLUMN IF NOT EXISTS locality text NOT NULL DEFAULT '';
ALTER TABLE teams ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE teams ADD COLUMN IF NOT EXISTS capacity integer NOT NULL DEFAULT 100 CHECK(capacity BETWEEN 2 AND 100);
ALTER TABLE teams ADD COLUMN IF NOT EXISTS accepting boolean NOT NULL DEFAULT true;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT 'Player';
