-- Jonas ud af personlisten, Karin ind.
DELETE FROM people WHERE name = 'Jonas';
INSERT OR IGNORE INTO people (name) VALUES ('Karin');
