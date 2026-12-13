-- Startdata. Alt oprettet af Rasmus, med create-rækker i changelog.

INSERT INTO people (name) VALUES ('Rasmus'), ('Camilla'), ('Jonas'), ('Allan');

INSERT INTO milestones (id, title, date) VALUES (1, 'Rasmus væk', '2026-12-20');

INSERT INTO tasks (id, title, area, assignee, is_last, sort_order, created_by) VALUES
  (1, 'Lave gulv køkken/entré', 'anneks', 'Jonas', 0, 1, 'Rasmus'),
  (2, 'Plane stuegulvet', 'anneks', NULL, 0, 2, 'Rasmus'),
  (3, 'Lave trævægge i stuen', 'anneks', NULL, 0, 3, 'Rasmus'),
  (4, 'Maling til træplader', 'anneks', NULL, 0, 4, 'Rasmus'),
  (5, 'Hænge radiatorer op', 'anneks', NULL, 0, 5, 'Rasmus'),
  (6, 'Vaske loft', 'anneks', NULL, 0, 6, 'Rasmus'),
  (7, 'Spartle loft', 'anneks', NULL, 0, 7, 'Rasmus'),
  (8, 'Spartle vægge', 'anneks', NULL, 0, 8, 'Rasmus'),
  (9, 'Pudse vægge', 'anneks', NULL, 0, 9, 'Rasmus'),
  (10, 'Male vægge', 'anneks', NULL, 0, 10, 'Rasmus'),
  (11, 'Tømme soveværelset', 'anneks', NULL, 0, 11, 'Rasmus'),
  (12, 'Strøm til emhætte', 'anneks', NULL, 0, 12, 'Rasmus'),
  (13, 'Gulvtæpper fjernes', 'hovedhus', NULL, 0, 13, 'Rasmus'),
  (14, 'Køleskabe/frysere flyttes', 'hovedhus', NULL, 0, 14, 'Rasmus'),
  (15, 'Opvaskemaskine flyttes til annekset', 'hovedhus', NULL, 0, 15, 'Rasmus'),
  (16, 'Køkken pilles ned', 'hovedhus', NULL, 0, 16, 'Rasmus'),
  (17, 'Fyrrum ryddes', 'hovedhus', NULL, 0, 17, 'Rasmus'),
  (18, 'Oliefyr skal ned', 'hovedhus', NULL, 0, 18, 'Rasmus'),
  (19, 'Olietank tømmes og sløjfes/fjernes + anmeldes til kommunen', 'hovedhus', NULL, 0, 19, 'Rasmus'),
  (20, 'Pejsen nedlægges', 'hovedhus', NULL, 1, 20, 'Rasmus'),
  (21, 'Campingvogn flyttes', 'udenfor', NULL, 0, 21, 'Rasmus'),
  (22, 'Strøm til campingvogn', 'udenfor', NULL, 0, 22, 'Rasmus'),
  (23, 'Campingvogn gøres ren', 'udenfor', NULL, 0, 23, 'Rasmus'),
  (24, 'Hvide opbevaringsvogn flyttes', 'udenfor', NULL, 0, 24, 'Rasmus'),
  (25, 'Rydde terrassen', 'udenfor', NULL, 0, 25, 'Rasmus'),
  (26, 'Gulv på lageret', 'udenfor', NULL, 0, 26, 'Rasmus'),
  (27, 'Hente madrasser', 'andet', NULL, 0, 27, 'Rasmus'),
  (28, 'Tømme chaiselong-delen', 'andet', 'Rasmus', 0, 28, 'Rasmus'),
  (29, 'Sortere tøj', 'andet', 'Camilla/Rasmus', 0, 29, 'Rasmus'),
  (30, 'Sortere elektronik til opbevaring', 'andet', NULL, 0, 30, 'Rasmus'),
  (31, 'Rydde game-rummet (fordeles til Allan / hvid container / stald)', 'andet', NULL, 0, 31, 'Rasmus'),
  (32, 'Bestille Starlink', 'andet', NULL, 0, 32, 'Rasmus'),
  (33, 'Opsige internet', 'andet', NULL, 0, 33, 'Rasmus');

INSERT INTO task_deps (task_id, depends_on) VALUES
  (7, 6),
  (9, 8),
  (10, 9),
  (14, 1),
  (15, 1),
  (16, 1),
  (18, 17),
  (19, 18),
  (22, 21),
  (33, 32);

INSERT INTO changelog (who, entity, entity_id, action, before, after)
SELECT 'Rasmus', 'task', id, 'create', NULL,
  json_object('id', id, 'title', title, 'area', area, 'status', status, 'assignee', assignee, 'note', note, 'is_last', is_last, 'archived', archived, 'sort_order', sort_order, 'created_by', created_by, 'created_at', created_at, 'updated_at', updated_at)
FROM tasks ORDER BY id;

INSERT INTO changelog (who, entity, entity_id, action, before, after)
SELECT 'Rasmus', 'dep', task_id, 'dep_add', NULL, json_object('task_id', task_id, 'depends_on', depends_on)
FROM task_deps ORDER BY task_id, depends_on;

INSERT INTO changelog (who, entity, entity_id, action, before, after)
SELECT 'Rasmus', 'milestone', id, 'create', NULL, json_object('id', id, 'title', title, 'date', date)
FROM milestones;
