CREATE TABLE people (
  name TEXT PRIMARY KEY
);

CREATE TABLE tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  area        TEXT NOT NULL DEFAULT 'andet',   -- hovedhus | anneks | udenfor | andet
  status      TEXT NOT NULL DEFAULT 'todo',    -- todo | doing | done
  assignee    TEXT,                            -- frit tekstfelt, kan være "Camilla/Rasmus"
  note        TEXT,
  is_last     INTEGER NOT NULL DEFAULT 0,      -- "skal ske som det sidste"
  archived    INTEGER NOT NULL DEFAULT 0,      -- ingen hård sletning, kun arkiv
  sort_order  REAL NOT NULL DEFAULT 0,
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE task_deps (
  task_id     INTEGER NOT NULL REFERENCES tasks(id),
  depends_on  INTEGER NOT NULL REFERENCES tasks(id),
  PRIMARY KEY (task_id, depends_on)
);

CREATE TABLE milestones (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  title  TEXT NOT NULL,
  date   TEXT NOT NULL            -- ISO-dato
);

-- Append-only. Ingen UPDATE eller DELETE på denne tabel nogensinde.
CREATE TABLE changelog (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         TEXT NOT NULL DEFAULT (datetime('now')),
  who        TEXT,
  entity     TEXT NOT NULL,       -- 'task' | 'dep' | 'milestone'
  entity_id  INTEGER NOT NULL,
  action     TEXT NOT NULL,       -- create | update | move | archive | unarchive | restore | dep_add | dep_remove
  before     TEXT,                -- JSON af hele rækken før (NULL ved create)
  after      TEXT                 -- JSON af hele rækken efter
);

CREATE INDEX idx_changelog_entity ON changelog(entity, entity_id);
CREATE INDEX idx_changelog_ts ON changelog(ts DESC);
CREATE INDEX idx_task_deps_depends_on ON task_deps(depends_on);

-- Håndhæv append-only i selve databasen.
CREATE TRIGGER changelog_no_update BEFORE UPDATE ON changelog
BEGIN
  SELECT RAISE(ABORT, 'changelog er append-only');
END;

CREATE TRIGGER changelog_no_delete BEFORE DELETE ON changelog
BEGIN
  SELECT RAISE(ABORT, 'changelog er append-only');
END;
