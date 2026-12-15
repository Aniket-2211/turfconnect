BEGIN;
INSERT INTO users(email,role) VALUES ('owner@example.invalid','owner'),('player@example.invalid','customer');
INSERT INTO turfs(owner_id,name,locality,approved) SELECT id,'Demo Arena (fictional)','Wakad',true FROM users WHERE email='owner@example.invalid';
INSERT INTO grounds(turf_id,sport,name,hourly_paise) SELECT id,'Football','Ground A',200000 FROM turfs WHERE name='Demo Arena (fictional)';
COMMIT;