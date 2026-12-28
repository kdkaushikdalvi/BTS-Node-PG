import { createServer } from "node:http";
import "dotenv/config";
import pg from "pg";

const { Pool, Client } = pg;

const dbConfig = {
  host: process.env.PGHOST || "localhost",
  port: Number(process.env.PGPORT) || 5432,
  database: process.env.PGDATABASE || "bts-db",
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD,
};

const pool = new Pool(dbConfig);

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error.message);
});

const port = Number(process.env.PORT) || 3001;

/** The collections the frontend stores. Anything else is refused. */
const COLLECTIONS = new Set([
  "users",
  "cellEntries",
  "cellGroups",
  "routeLines",
  "modules",
  "scans",
  "binCodes",
  "minCodes",
]);

/** Field names that may be used for sorting and filtering (they go into SQL as JSON keys). */
const FIELD = /^[A-Za-z_][A-Za-z0-9_]*$/;

const MAX_BODY_BYTES = 20 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Database setup
// ---------------------------------------------------------------------------

/** Creates the database if it does not exist yet (needs a user allowed to CREATE DATABASE). */
async function ensureDatabase() {
  try {
    const client = new Client(dbConfig);
    await client.connect();
    await client.end();
  } catch (error) {
    if (error.code !== "3D000") throw error; // 3D000: database does not exist
    const admin = new Client({ ...dbConfig, database: "postgres" });
    await admin.connect();
    try {
      const name = dbConfig.database.replace(/"/g, '""');
      await admin.query(`CREATE DATABASE "${name}"`);
      console.log(`Created database ${dbConfig.database}`);
    } finally {
      await admin.end();
    }
  }
}

/** Every record is a JSON document, keyed by collection and id. */
async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS documents (
      collection TEXT        NOT NULL,
      id         TEXT        NOT NULL,
      data       JSONB       NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (collection, id)
    );
    CREATE INDEX IF NOT EXISTS documents_created_at_idx ON documents (collection, (data->>'createdAt'));
    CREATE INDEX IF NOT EXISTS documents_cell_idx ON documents ((data->>'cell')) WHERE collection = 'cellEntries';
  `);
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

async function listDocs(collection, { sort, order, field, value, after }) {
  const params = [collection];
  let sql = "SELECT data FROM documents WHERE collection = $1";
  if (field !== undefined && value !== undefined) {
    params.push(field, value);
    sql += ` AND data->>$${params.length - 1} = $${params.length}`;
  }
  if (after !== undefined) {
    params.push(Number(after) || 0);
    sql += ` AND (data->>'createdAt')::numeric > $${params.length}`;
  }
  if (sort) {
    params.push(sort);
    // COLLATE "C" sorts like JavaScript string comparison of ISO dates and codes.
    sql += ` ORDER BY data->>$${params.length} COLLATE "C" ${order === "asc" ? "ASC" : "DESC"}, id`;
  }
  const { rows } = await pool.query(sql, params);
  return rows.map((row) => row.data);
}

async function getDoc(collection, id) {
  const { rows } = await pool.query("SELECT data FROM documents WHERE collection = $1 AND id = $2", [collection, id]);
  return rows[0]?.data ?? null;
}

async function upsertDocs(collection, docs) {
  if (docs.length === 0) return [];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const saved = [];
    for (const doc of docs) {
      const { rows } = await client.query(
        `INSERT INTO documents (collection, id, data) VALUES ($1, $2, $3)
         ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
         RETURNING data`,
        [collection, String(doc.id), doc],
      );
      saved.push(rows[0].data);
    }
    await client.query("COMMIT");
    return saved;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Merges `changes` into the stored document (top-level keys; null values are kept as null). */
async function patchDoc(collection, id, changes) {
  const { rows } = await pool.query(
    `UPDATE documents SET data = data || $3::jsonb, updated_at = now()
     WHERE collection = $1 AND id = $2 RETURNING data`,
    [collection, id, JSON.stringify({ ...changes, id })],
  );
  return rows[0]?.data ?? null;
}

async function deleteDoc(collection, id) {
  await pool.query("DELETE FROM documents WHERE collection = $1 AND id = $2", [collection, id]);
}

async function clearCollection(collection) {
  await pool.query("DELETE FROM documents WHERE collection = $1", [collection]);
}

/** Scans are a short-lived inbox: keep the last day only. */
async function pruneScans() {
  await pool.query(
    "DELETE FROM documents WHERE collection = 'scans' AND (data->>'createdAt')::numeric < $1",
    [Date.now() - 24 * 60 * 60 * 1000],
  );
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,PUT,POST,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type",
  });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "Request body too large");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Body is not valid JSON");
  }
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function checkField(name, value) {
  if (value !== undefined && !FIELD.test(value)) throw new HttpError(400, `Invalid ${name}`);
  return value;
}

/**
 * Routes:
 *   GET    /api/health
 *   GET    /api/collections/:name?sort=&order=asc|desc&field=&value=&after=
 *   DELETE /api/collections/:name                 remove every record
 *   POST   /api/collections/:name/bulk            upsert an array of records
 *   GET    /api/collections/:name/:id
 *   PUT    /api/collections/:name/:id             create or overwrite
 *   PATCH  /api/collections/:name/:id             merge changes
 *   DELETE /api/collections/:name/:id
 */
async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);

  if (req.method === "OPTIONS") return send(res, 204);

  if (url.pathname === "/api/health") {
    try {
      await pool.query("SELECT 1");
      return send(res, 200, { status: "ok", database: "connected" });
    } catch (error) {
      console.error("PostgreSQL health check failed:", error.message);
      return send(res, 503, { status: "error", database: "disconnected" });
    }
  }

  if (parts[0] !== "api" || parts[1] !== "collections" || parts.length < 3 || parts.length > 4) {
    throw new HttpError(404, "Not found");
  }

  await ready();
  const collection = parts[2];
  if (!COLLECTIONS.has(collection)) throw new HttpError(404, `Unknown collection ${collection}`);
  const id = parts[3];
  const q = url.searchParams;

  if (id === undefined) {
    if (req.method === "GET") {
      const docs = await listDocs(collection, {
        sort: checkField("sort", q.get("sort") ?? undefined),
        order: q.get("order") ?? "desc",
        field: checkField("field", q.get("field") ?? undefined),
        value: q.get("value") ?? undefined,
        after: q.get("after") ?? undefined,
      });
      return send(res, 200, docs);
    }
    if (req.method === "DELETE") {
      await clearCollection(collection);
      return send(res, 204);
    }
    throw new HttpError(405, "Method not allowed");
  }

  if (id === "bulk" && req.method === "POST") {
    const docs = await readJson(req);
    if (!Array.isArray(docs) || !docs.every((doc) => isObject(doc) && doc.id)) {
      throw new HttpError(400, "Expected an array of records, each with an id");
    }
    return send(res, 200, await upsertDocs(collection, docs));
  }

  switch (req.method) {
    case "GET": {
      const doc = await getDoc(collection, id);
      if (!doc) throw new HttpError(404, `Record ${id} not found`);
      return send(res, 200, doc);
    }
    case "PUT": {
      const doc = await readJson(req);
      if (!isObject(doc)) throw new HttpError(400, "Expected a record");
      // Scans come from other devices (phones) whose clocks may differ: stamp them with the server's time.
      const record = collection === "scans" ? { ...doc, id, createdAt: Date.now() } : { ...doc, id };
      const [saved] = await upsertDocs(collection, [record]);
      if (collection === "scans") await pruneScans();
      return send(res, 200, saved);
    }
    case "PATCH": {
      const changes = await readJson(req);
      if (!isObject(changes)) throw new HttpError(400, "Expected an object of changes");
      const saved = await patchDoc(collection, id, changes);
      if (!saved) throw new HttpError(404, `Record ${id} not found`);
      return send(res, 200, saved);
    }
    case "DELETE":
      await deleteDoc(collection, id);
      return send(res, 204);
    default:
      throw new HttpError(405, "Method not allowed");
  }
}

const server = createServer((req, res) => {
  handle(req, res).catch((error) => {
    if (error instanceof HttpError) return send(res, error.status, { error: error.message });
    console.error(`${req.method} ${req.url} failed:`, error.message);
    send(res, 500, { error: "Database error" });
  });
});

/** Prepares the database once; if that fails it is tried again on the next request. */
let preparing = null;
function ready() {
  preparing ??= (async () => {
    await ensureDatabase();
    await ensureSchema();
    console.log(`Connected to PostgreSQL database ${dbConfig.database}`);
  })().catch((error) => {
    preparing = null;
    throw error;
  });
  return preparing;
}

async function start() {
  try {
    await ready();
  } catch (error) {
    console.error("Could not prepare the PostgreSQL database:", error.message);
    console.error("Check PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD in backend/.env.");
  }
  server.listen(port, () => {
    console.log(`Backend listening on http://localhost:${port}`);
  });
}

start();

const shutdown = () => {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
