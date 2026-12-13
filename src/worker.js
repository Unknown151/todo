// Renoveringstavle: auth (hemmeligt link -> cookie), JSON-API og statiske filer.

const COOKIE = 'tavle';
const COOKIE_MAX_AGE = 365 * 24 * 60 * 60;
const PUBLIC_PATHS = new Set(['/manifest.json', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png']);

const AREAS = ['hovedhus', 'anneks', 'udenfor', 'andet'];
const STATUSES = ['todo', 'doing', 'done'];
const TASK_COLS = ['id', 'title', 'area', 'status', 'assignee', 'note', 'is_last', 'archived', 'sort_order', 'created_by', 'created_at', 'updated_at'];
const CASTS = { id: 'INTEGER', is_last: 'INTEGER', archived: 'INTEGER', sort_order: 'REAL' };
const RESTORABLE = ['title', 'area', 'status', 'assignee', 'note', 'is_last', 'archived', 'sort_order'];

const enc = new TextEncoder();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (PUBLIC_PATHS.has(url.pathname)) return env.ASSETS.fetch(request);

    if (!env.ACCESS_KEY || !env.SESSION_SECRET) {
      return new Response('Mangler ACCESS_KEY eller SESSION_SECRET – se README.', { status: 500 });
    }

    if (url.searchParams.has('k')) return login(url, env);

    if (!(await isAuthed(request, env))) {
      if (url.pathname.startsWith('/api/')) return json({ error: 'Ikke logget ind' }, 401);
      return lockedPage(false);
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        console.error(err);
        return json({ error: 'Serverfejl – prøv igen' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};

// ---------- Auth ----------

async function sessionToken(env) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(env.ACCESS_KEY)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function safeEqual(a, b) {
  const A = enc.encode(a);
  const B = enc.encode(b);
  if (A.length !== B.length) return false;
  return crypto.subtle.timingSafeEqual(A, B);
}

async function isAuthed(request, env) {
  const cookies = request.headers.get('Cookie') || '';
  const m = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return !!m && safeEqual(m[1], await sessionToken(env));
}

async function login(url, env) {
  let k = (url.searchParams.get('k') || '').trim();
  // Tillad at hele linket bliver indsat i feltet på låst-siden.
  if (/^https?:\/\//i.test(k)) {
    try { k = new URL(k).searchParams.get('k') || ''; } catch { k = ''; }
  }
  if (!k || !safeEqual(k, env.ACCESS_KEY)) return lockedPage(true);
  return new Response(null, {
    status: 302,
    headers: {
      Location: '/',
      'Set-Cookie': `${COOKIE}=${await sessionToken(env)}; Max-Age=${COOKIE_MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      'Cache-Control': 'no-store',
    },
  });
}

function lockedPage(badKey) {
  const html = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<title>Renoveringstavle</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f1ea;color:#2b2b2b;font:18px/1.5 system-ui,sans-serif;padding:24px;box-sizing:border-box}
  main{max-width:420px;text-align:center}
  h1{font-size:24px;margin:0 0 8px}
  p{color:#5c5a55;margin:0 0 24px}
  .bad{color:#a33a2a}
  details{margin-top:8px;color:#5c5a55}
  summary{cursor:pointer;padding:12px}
  form{display:flex;gap:8px;margin-top:12px}
  input{flex:1;min-width:0;font:inherit;padding:12px;border:1px solid #cfcac0;border-radius:12px}
  button{font:inherit;padding:12px 18px;border:0;border-radius:12px;background:#3d6b55;color:#fff}
  @media (prefers-color-scheme: dark){
    body{background:#1b1a18;color:#ebe7df} p,details{color:#a29d93} .bad{color:#ec8f7b}
    input{background:#2a2825;color:#ebe7df;border-color:#3b3934} button{background:#467a60}
  }
</style></head>
<body><main>
  <h1>🔒 Du skal bruge linket fra Rasmus</h1>
  ${badKey ? '<p class="bad">Det link virker ikke (længere). Bed om et nyt.</p>' : '<p>Åbn linket, du har fået tilsendt, så er du inde.</p>'}
  <details><summary>Har du linket? Indsæt det her</summary>
    <form method="get" action="/"><input name="k" placeholder="https://todo.rsvn.dk/?k=…" autocomplete="off" required><button>Åbn</button></form>
  </details>
</main></body></html>`;
  return new Response(html, { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// ---------- API plumbing ----------

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

const ROUTES = [
  ['GET', /^\/api\/board$/, getBoard],
  ['POST', /^\/api\/tasks$/, createTask],
  ['PATCH', /^\/api\/tasks\/(\d+)$/, patchTask],
  ['POST', /^\/api\/tasks\/(\d+)\/archive$/, (c, id) => setArchived(c, id, 1)],
  ['POST', /^\/api\/tasks\/(\d+)\/unarchive$/, (c, id) => setArchived(c, id, 0)],
  ['POST', /^\/api\/tasks\/(\d+)\/deps$/, addDep],
  ['DELETE', /^\/api\/tasks\/(\d+)\/deps\/(\d+)$/, removeDep],
  ['GET', /^\/api\/tasks\/(\d+)\/history$/, getTaskHistory],
  ['GET', /^\/api\/archive$/, getArchive],
  ['GET', /^\/api\/changelog$/, getChangelog],
  ['POST', /^\/api\/changelog\/(\d+)\/restore$/, restore],
  ['POST', /^\/api\/milestones$/, createMilestone],
  ['PATCH', /^\/api\/milestones\/(\d+)$/, patchMilestone],
];

async function handleApi(request, env, url) {
  for (const [method, re, handler] of ROUTES) {
    const m = url.pathname.match(re);
    if (!m || request.method !== method) continue;
    const c = { request, env, url, db: env.DB, now: sqlNow(), who: null };
    if (method !== 'GET') {
      c.who = userName(request);
      if (!c.who) throw new HttpError(400, 'Vælg dit navn først');
    }
    return handler(c, ...m.slice(1).map(Number));
  }
  throw new HttpError(404, 'Findes ikke');
}

function userName(request) {
  let raw = request.headers.get('X-User-Name') || '';
  // Frontenden URI-koder navnet, så æ/ø/å overlever HTTP-headeren.
  try { raw = decodeURIComponent(raw); } catch { /* brug som det er */ }
  return raw.trim().slice(0, 40) || null;
}

function sqlNow() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19); // samme format som datetime('now')
}

async function readBody(c) {
  const b = await c.request.json().catch(() => null);
  if (!b || typeof b !== 'object') throw new HttpError(400, 'Ugyldig forespørgsel');
  return b;
}

// Navnet registreres automatisk første gang nogen skriver noget.
function addPerson(c) {
  return c.db.prepare('INSERT OR IGNORE INTO people (name) VALUES (?)').bind(c.who);
}

// ---------- Validering ----------

function cleanTaskFields(b, { requireTitle }) {
  const out = {};
  if ('title' in b || requireTitle) {
    const t = typeof b.title === 'string' ? b.title.trim().slice(0, 200) : '';
    if (!t) throw new HttpError(400, 'Opgaven skal have en titel');
    out.title = t;
  }
  if ('area' in b) {
    if (!AREAS.includes(b.area)) throw new HttpError(400, 'Ukendt område');
    out.area = b.area;
  }
  if ('status' in b) {
    if (!STATUSES.includes(b.status)) throw new HttpError(400, 'Ukendt status');
    out.status = b.status;
  }
  if ('assignee' in b) out.assignee = optText(b.assignee, 80);
  if ('note' in b) out.note = optText(b.note, 4000);
  if ('is_last' in b) out.is_last = b.is_last ? 1 : 0;
  if ('sort_order' in b) {
    const n = Number(b.sort_order);
    if (b.sort_order === null || !Number.isFinite(n)) throw new HttpError(400, 'Ugyldig sortering');
    out.sort_order = n;
  }
  return out;
}

function optText(v, max) {
  if (v == null) return null;
  const s = String(v).trim().slice(0, max);
  return s || null;
}

// ---------- Changelog-hjælpere ----------

// json_object(...) over en opgaverække; felter i `over` erstattes af bundne værdier.
function taskJson(over = {}) {
  const parts = [];
  const params = [];
  for (const col of TASK_COLS) {
    parts.push(`'${col}'`);
    if (col in over) {
      parts.push(CASTS[col] ? `CAST(? AS ${CASTS[col]})` : '?');
      params.push(over[col]);
    } else {
      parts.push(col);
    }
  }
  return { sql: `json_object(${parts.join(', ')})`, params };
}

// Ændring af én opgave: changelog-rækken (før/efter) og UPDATE i samme batch.
// Changelog-rækken skrives først, så `before` læses fra rækken inden ændringen.
// Hvis intet reelt ændres, sker der ingenting (ingen støj i historikken).
function taskChange(c, id, set, action) {
  const cols = Object.keys(set);
  const before = taskJson();
  const after = taskJson({ ...set, updated_at: c.now });
  const guard = ` AND NOT (${cols.map((k) => `${k} IS ?`).join(' AND ')})`;
  const guardParams = cols.map((k) => set[k]);
  return [
    c.db.prepare(
      `INSERT INTO changelog (ts, who, entity, entity_id, action, before, after)
       SELECT ?, ?, 'task', id, ?, ${before.sql}, ${after.sql} FROM tasks WHERE id = ?${guard}`,
    ).bind(c.now, c.who, action, ...after.params, id, ...guardParams),
    c.db.prepare(`UPDATE tasks SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?${guard}`)
      .bind(...guardParams, c.now, id, ...guardParams),
  ];
}

function depLog(c, action, taskId, before, after) {
  return c.db.prepare(
    `INSERT INTO changelog (ts, who, entity, entity_id, action, before, after) VALUES (?, ?, 'dep', ?, ?, ?, ?)`,
  ).bind(c.now, c.who, taskId, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null);
}

async function requireTask(c, id) {
  const row = await c.db.prepare('SELECT id, archived FROM tasks WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'Opgaven findes ikke');
  return row;
}

async function wouldCycle(c, taskId, dependsOn) {
  // Cirkel hvis taskId allerede (direkte eller indirekte) er noget dependsOn venter på.
  const hit = await c.db.prepare(
    `WITH RECURSIVE up(id) AS (
       SELECT ?
       UNION
       SELECT d.depends_on FROM task_deps d JOIN up ON d.task_id = up.id
     )
     SELECT 1 AS hit FROM up WHERE id = ? LIMIT 1`,
  ).bind(dependsOn, taskId).first();
  return !!hit;
}

async function runChange(c, stmts) {
  const results = await c.db.batch([...stmts, addPerson(c)]);
  return results[0].meta.changes > 0;
}

// ---------- Handlers ----------

async function getBoard(c) {
  const [tasks, deps, milestones, people] = await c.db.batch([
    c.db.prepare('SELECT * FROM tasks WHERE archived = 0 ORDER BY sort_order, id'),
    c.db.prepare(
      `SELECT d.task_id, d.depends_on FROM task_deps d
       JOIN tasks a ON a.id = d.task_id JOIN tasks b ON b.id = d.depends_on
       WHERE a.archived = 0 AND b.archived = 0`,
    ),
    c.db.prepare('SELECT * FROM milestones ORDER BY date, id'),
    c.db.prepare('SELECT name FROM people ORDER BY name COLLATE NOCASE'),
  ]);
  return json({
    tasks: tasks.results,
    deps: deps.results,
    milestones: milestones.results,
    people: people.results.map((p) => p.name),
  });
}

async function createTask(c) {
  const f = cleanTaskFields(await readBody(c), { requireTitle: true });
  const status = f.status || 'todo';
  const after = taskJson();
  const results = await c.db.batch([
    c.db.prepare(
      `INSERT INTO tasks (title, area, status, assignee, note, is_last, sort_order, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, (SELECT COALESCE(MIN(sort_order), 0) - 1 FROM tasks WHERE status = ? AND archived = 0)), ?, ?, ?)`,
    ).bind(f.title, f.area || 'andet', status, f.assignee ?? null, f.note ?? null, f.is_last || 0,
      f.sort_order ?? null, status, c.who, c.now, c.now),
    // Inde i batchen (én transaktion) er den nyeste opgave altid den, vi lige har indsat.
    c.db.prepare(
      `INSERT INTO changelog (ts, who, entity, entity_id, action, before, after)
       SELECT ?, ?, 'task', id, 'create', NULL, ${after.sql} FROM tasks WHERE id = (SELECT MAX(id) FROM tasks)`,
    ).bind(c.now, c.who),
    addPerson(c),
  ]);
  return json({ ok: true, id: results[0].meta.last_row_id }, 201);
}

async function patchTask(c, id) {
  const set = cleanTaskFields(await readBody(c), { requireTitle: false });
  if (!Object.keys(set).length) throw new HttpError(400, 'Intet at ændre');
  await requireTask(c, id);
  const isMove = Object.keys(set).every((k) => k === 'status' || k === 'sort_order');
  const changed = await runChange(c, taskChange(c, id, set, isMove ? 'move' : 'update'));
  return json({ ok: true, changed });
}

async function setArchived(c, id, archived) {
  await requireTask(c, id);
  const changed = await runChange(c, taskChange(c, id, { archived }, archived ? 'archive' : 'unarchive'));
  return json({ ok: true, changed });
}

async function addDep(c, id) {
  const b = await readBody(c);
  const dependsOn = Number(b.depends_on);
  if (!Number.isInteger(dependsOn)) throw new HttpError(400, 'Mangler depends_on');
  if (dependsOn === id) throw new HttpError(400, 'En opgave kan ikke vente på sig selv');
  await requireTask(c, id);
  await requireTask(c, dependsOn);
  const exists = await c.db.prepare('SELECT 1 AS x FROM task_deps WHERE task_id = ? AND depends_on = ?').bind(id, dependsOn).first();
  if (exists) return json({ ok: true, changed: false });
  if (await wouldCycle(c, id, dependsOn)) throw new HttpError(409, 'Det ville give en cirkel – den anden opgave venter allerede på denne');
  const row = { task_id: id, depends_on: dependsOn };
  await c.db.batch([
    depLog(c, 'dep_add', id, null, row),
    c.db.prepare('INSERT OR IGNORE INTO task_deps (task_id, depends_on) VALUES (?, ?)').bind(id, dependsOn),
    addPerson(c),
  ]);
  return json({ ok: true, changed: true }, 201);
}

async function removeDep(c, id, depId) {
  const exists = await c.db.prepare('SELECT 1 AS x FROM task_deps WHERE task_id = ? AND depends_on = ?').bind(id, depId).first();
  if (!exists) throw new HttpError(404, 'Afhængigheden findes ikke');
  await c.db.batch([
    depLog(c, 'dep_remove', id, { task_id: id, depends_on: depId }, null),
    c.db.prepare('DELETE FROM task_deps WHERE task_id = ? AND depends_on = ?').bind(id, depId),
    addPerson(c),
  ]);
  return json({ ok: true, changed: true });
}

async function getArchive(c) {
  const { results } = await c.db.prepare('SELECT * FROM tasks WHERE archived = 1 ORDER BY updated_at DESC, id DESC').all();
  return json({ tasks: results });
}

const LOG_SELECT = `
  SELECT c.*, t.title AS task_title, d.title AS dep_title
  FROM changelog c
  LEFT JOIN tasks t ON c.entity IN ('task', 'dep') AND t.id = c.entity_id
  LEFT JOIN tasks d ON c.entity = 'dep' AND d.id = json_extract(COALESCE(c.after, c.before), '$.depends_on')`;

function parseLog(rows) {
  return rows.map((r) => ({ ...r, before: r.before ? JSON.parse(r.before) : null, after: r.after ? JSON.parse(r.after) : null }));
}

async function getChangelog(c) {
  const limit = Math.min(Math.max(parseInt(c.url.searchParams.get('limit'), 10) || 50, 1), 200);
  const before = parseInt(c.url.searchParams.get('before'), 10);
  const { results } = Number.isFinite(before)
    ? await c.db.prepare(`${LOG_SELECT} WHERE c.id < ? ORDER BY c.id DESC LIMIT ?`).bind(before, limit).all()
    : await c.db.prepare(`${LOG_SELECT} ORDER BY c.id DESC LIMIT ?`).bind(limit).all();
  return json({ entries: parseLog(results), next_before: results.length === limit ? results[results.length - 1].id : null });
}

async function getTaskHistory(c, id) {
  const { results } = await c.db.prepare(
    `${LOG_SELECT}
     WHERE (c.entity = 'task' AND c.entity_id = ?1)
        OR (c.entity = 'dep' AND (c.entity_id = ?1 OR json_extract(COALESCE(c.after, c.before), '$.depends_on') = ?1))
     ORDER BY c.id DESC LIMIT 200`,
  ).bind(id).all();
  return json({ entries: parseLog(results) });
}

// Skriv `before`-tilstanden fra en logrække tilbage. Er `before` tom (en oprettelse),
// betyder "før" at tingen ikke fandtes: opgaver arkiveres, afhængigheder og milepæle fjernes.
async function restore(c, logId) {
  const row = await c.db.prepare('SELECT * FROM changelog WHERE id = ?').bind(logId).first();
  if (!row) throw new HttpError(404, 'Logrækken findes ikke');
  const before = row.before ? JSON.parse(row.before) : null;
  const after = row.after ? JSON.parse(row.after) : null;

  if (row.entity === 'task') {
    await requireTask(c, row.entity_id);
    const set = {};
    if (before) for (const k of RESTORABLE) { if (k in before) set[k] = before[k]; }
    else set.archived = 1;
    return json({ ok: true, changed: await runChange(c, taskChange(c, row.entity_id, set, 'restore')) });
  }

  if (row.entity === 'dep') {
    const dep = before || after;
    const exists = await c.db.prepare('SELECT 1 AS x FROM task_deps WHERE task_id = ? AND depends_on = ?')
      .bind(dep.task_id, dep.depends_on).first();
    if (before) {
      if (exists) return json({ ok: true, changed: false });
      if (await wouldCycle(c, dep.task_id, dep.depends_on)) throw new HttpError(409, 'Kan ikke gendanne – det ville give en cirkel');
      await c.db.batch([
        depLog(c, 'restore', dep.task_id, null, dep),
        c.db.prepare('INSERT OR IGNORE INTO task_deps (task_id, depends_on) VALUES (?, ?)').bind(dep.task_id, dep.depends_on),
        addPerson(c),
      ]);
    } else {
      if (!exists) return json({ ok: true, changed: false });
      await c.db.batch([
        depLog(c, 'restore', dep.task_id, dep, null),
        c.db.prepare('DELETE FROM task_deps WHERE task_id = ? AND depends_on = ?').bind(dep.task_id, dep.depends_on),
        addPerson(c),
      ]);
    }
    return json({ ok: true, changed: true });
  }

  if (row.entity === 'milestone') {
    const id = row.entity_id;
    const current = `(SELECT json_object('id', id, 'title', title, 'date', date) FROM milestones WHERE id = ?)`;
    let stmts;
    if (before) {
      stmts = [
        c.db.prepare(
          `INSERT INTO changelog (ts, who, entity, entity_id, action, before, after)
           SELECT ?, ?, 'milestone', ?, 'restore', ${current}, json_object('id', ?, 'title', ?, 'date', ?)
           WHERE NOT EXISTS (SELECT 1 FROM milestones WHERE id = ? AND title IS ? AND date IS ?)`,
        ).bind(c.now, c.who, id, id, id, before.title, before.date, id, before.title, before.date),
        c.db.prepare(
          `INSERT INTO milestones (id, title, date) VALUES (?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, date = excluded.date`,
        ).bind(id, before.title, before.date),
      ];
    } else {
      stmts = [
        c.db.prepare(
          `INSERT INTO changelog (ts, who, entity, entity_id, action, before, after)
           SELECT ?, ?, 'milestone', ?, 'restore', ${current}, NULL WHERE EXISTS (SELECT 1 FROM milestones WHERE id = ?)`,
        ).bind(c.now, c.who, id, id, id),
        c.db.prepare('DELETE FROM milestones WHERE id = ?').bind(id),
      ];
    }
    return json({ ok: true, changed: await runChange(c, stmts) });
  }

  throw new HttpError(400, 'Kan ikke gendanne denne type');
}

function cleanMilestone(b, { partial }) {
  const out = {};
  if ('title' in b || !partial) {
    const t = typeof b.title === 'string' ? b.title.trim().slice(0, 100) : '';
    if (!t) throw new HttpError(400, 'Milepælen skal have en titel');
    out.title = t;
  }
  if ('date' in b || !partial) {
    if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || Number.isNaN(Date.parse(b.date))) {
      throw new HttpError(400, 'Ugyldig dato');
    }
    out.date = b.date;
  }
  return out;
}

async function createMilestone(c) {
  const m = cleanMilestone(await readBody(c), { partial: false });
  const results = await c.db.batch([
    c.db.prepare('INSERT INTO milestones (title, date) VALUES (?, ?)').bind(m.title, m.date),
    c.db.prepare(
      `INSERT INTO changelog (ts, who, entity, entity_id, action, before, after)
       SELECT ?, ?, 'milestone', id, 'create', NULL, json_object('id', id, 'title', title, 'date', date)
       FROM milestones WHERE id = (SELECT MAX(id) FROM milestones)`,
    ).bind(c.now, c.who),
    addPerson(c),
  ]);
  return json({ ok: true, id: results[0].meta.last_row_id }, 201);
}

async function patchMilestone(c, id) {
  const set = cleanMilestone(await readBody(c), { partial: true });
  const cols = Object.keys(set);
  if (!cols.length) throw new HttpError(400, 'Intet at ændre');
  const cur = await c.db.prepare('SELECT * FROM milestones WHERE id = ?').bind(id).first();
  if (!cur) throw new HttpError(404, 'Milepælen findes ikke');
  const val = (k) => (k in set ? '?' : k);
  const guard = ` AND NOT (${cols.map((k) => `${k} IS ?`).join(' AND ')})`;
  const vals = cols.map((k) => set[k]);
  const changed = await runChange(c, [
    c.db.prepare(
      `INSERT INTO changelog (ts, who, entity, entity_id, action, before, after)
       SELECT ?, ?, 'milestone', id, 'update', json_object('id', id, 'title', title, 'date', date),
              json_object('id', id, 'title', ${val('title')}, 'date', ${val('date')})
       FROM milestones WHERE id = ?${guard}`,
    ).bind(c.now, c.who, ...vals, id, ...vals),
    c.db.prepare(`UPDATE milestones SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?${guard}`)
      .bind(...vals, id, ...vals),
  ]);
  return json({ ok: true, changed });
}
