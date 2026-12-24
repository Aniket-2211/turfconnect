ALTER TABLE turfs ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE turfs ADD COLUMN IF NOT EXISTS longitude double precision;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='turfs_valid_coordinate_pair' AND conrelid='turfs'::regclass) THEN
  ALTER TABLE turfs ADD CONSTRAINT turfs_valid_coordinate_pair CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180));
 END IF;
END $$;
