import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { HttpError, isObject, readJson, send } from "./http.js";
import { mailConfigured, sendPasswordReset } from "./mailer.js";

const scryptAsync = promisify(scrypt);

const COOKIE = "bts_session";
const SESSION_DAYS = 30;
const RESET_MINUTES = 30;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

/** Where the reset link points. Never taken from the request, whose Host header a caller can forge. */
const APP_URL = (process.env.APP_URL || "https://localhost:5174").replace(/\/+$/, "");

export const AUTH_SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name          TEXT        NOT NULL,
    empcode       TEXT        NOT NULL,
    email         TEXT        NOT NULL,
    password_hash TEXT        NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE UNIQUE INDEX IF NOT EXISTS users_empcode_key ON users (lower(empcode));
  CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));

  -- Only hashes of session and reset tokens are stored, so a copy of the database cannot be used to sign in.
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT        PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

  -- One pending reset per user: asking again replaces the earlier link.
  CREATE TABLE IF NOT EXISTS password_resets (
    user_id    UUID        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    token_hash TEXT        NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
  );
`;

// ---------------------------------------------------------------------------
// Passwords and tokens
// ---------------------------------------------------------------------------

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, SCRYPT);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function verifyPassword(password, stored) {
  const [, salt, key] = stored.split("$");
  const actual = await scryptAsync(password, Buffer.from(salt, "hex"), 32, SCRYPT);
  return timingSafeEqual(actual, Buffer.from(key, "hex"));
}

/** Checked when the account does not exist, so that takes as long as a wrong password. */
const dummyHash = await hashPassword(randomBytes(16).toString("hex"));

const newToken = () => randomBytes(32).toString("base64url");
const hashToken = (token) => createHash("sha256").update(token).digest("hex");

// ---------------------------------------------------------------------------
// Failed sign-in limit (in memory: per server process)
// ---------------------------------------------------------------------------

const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map();

function failureCount(login) {
  const entry = failures.get(login);
  return entry && entry.until > Date.now() ? entry.count : 0;
}

function recordFailure(login) {
  const now = Date.now();
  if (failures.size > 5000) for (const [key, entry] of failures) if (entry.until <= now) failures.delete(key);
  const count = failureCount(login);
  failures.set(login, { count: count + 1, until: count ? failures.get(login).until : now + FAILURE_WINDOW_MS });
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

async function readBody(req) {
  const body = await readJson(req, 16 * 1024);
  if (!isObject(body)) throw new HttpError(400, "Expected an object");
  return body;
}

const text = (value) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

function checkPassword(password) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD) {
    throw new HttpError(400, `The password must be at least ${MIN_PASSWORD} characters.`);
  }
  if (password.length > MAX_PASSWORD) throw new HttpError(400, "The password is too long.");
  return password;
}

function checkRegistration(body) {
  const name = text(body.name);
  const empcode = text(body.empcode);
  const email = text(body.email).toLowerCase();
  if (!name || name.length > 80) throw new HttpError(400, "Enter your name.");
  // No "@" allowed: people sign in with either value, so a code must never look like an email address.
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(empcode)) {
    throw new HttpError(400, "Enter a valid employee code (letters, digits, and . _ / -).");
  }
  if (email.length > 254 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) {
    throw new HttpError(400, "Enter a valid email address.");
  }
  return { name, empcode, email, password: checkPassword(body.password) };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const publicUser = ({ id, name, empcode, email }) => ({ id, name, empcode, email });

function sessionToken(req) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, value] = part.trim().split("=");
    if (key === COOKIE && value) return value;
  }
  return null;
}

/** HttpOnly keeps the token away from page scripts; SameSite=Lax stops other sites from using it. */
function setCookie(res, value, maxAge) {
  res.setHeader("set-cookie", `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}

export function createAuth(pool) {
  async function startSession(res, userId) {
    const token = newToken();
    await pool.query("DELETE FROM sessions WHERE expires_at <= now()");
    await pool.query(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
      [hashToken(token), userId, SESSION_DAYS],
    );
    setCookie(res, token, SESSION_DAYS * 24 * 60 * 60);
  }

  /** The signed-in user; refuses the request with 401 if there is none. */
  async function requireUser(req) {
    const token = sessionToken(req);
    if (token) {
      const { rows } = await pool.query(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hashToken(token)],
      );
      if (rows[0]) return rows[0];
    }
    throw new HttpError(401, "Please log in.");
  }

  async function register(req, res) {
    const { name, empcode, email, password } = checkRegistration(await readBody(req));
    const passwordHash = await hashPassword(password);
    let user;
    try {
      const { rows } = await pool.query(
        "INSERT INTO users (name, empcode, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING *",
        [name, empcode, email, passwordHash],
      );
      user = rows[0];
    } catch (error) {
      if (error.code !== "23505") throw error; // 23505: unique violation
      const what = error.constraint === "users_email_key" ? "email address" : "employee code";
      throw new HttpError(409, `That ${what} is already registered.`);
    }
    await startSession(res, user.id);
    send(res, 201, publicUser(user));
  }

  async function login(req, res) {
    const body = await readBody(req);
    const name = text(body.login).toLowerCase();
    const password = typeof body.password === "string" ? body.password.slice(0, MAX_PASSWORD + 1) : "";
    if (!name || !password) throw new HttpError(400, "Enter your employee code or email, and your password.");
    if (failureCount(name) >= MAX_FAILURES) {
      throw new HttpError(429, "Too many failed attempts. Wait 15 minutes, or reset your password.");
    }
    const { rows } = await pool.query("SELECT * FROM users WHERE lower(empcode) = $1 OR lower(email) = $1", [name]);
    const user = rows[0];
    const matches = await verifyPassword(password, user?.password_hash ?? dummyHash);
    if (!user || !matches) {
      recordFailure(name);
      throw new HttpError(401, "Wrong employee code, email or password.");
    }
    failures.delete(name);
    await startSession(res, user.id);
    send(res, 200, publicUser(user));
  }

  async function logout(req, res) {
    const token = sessionToken(req);
    if (token) await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
    setCookie(res, "", 0);
    send(res, 204);
  }

  async function createReset(email) {
    const { rows } = await pool.query("SELECT * FROM users WHERE lower(email) = $1", [email]);
    const user = rows[0];
    if (!user) return;
    const token = newToken();
    // At most one email a minute per account.
    const { rowCount } = await pool.query(
      `INSERT INTO password_resets AS r (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + make_interval(mins => $3))
       ON CONFLICT (user_id) DO UPDATE
         SET token_hash = EXCLUDED.token_hash, created_at = now(), expires_at = EXCLUDED.expires_at
         WHERE r.created_at < now() - interval '1 minute'`,
      [user.id, hashToken(token), RESET_MINUTES],
    );
    if (rowCount === 0) return;
    // In the fragment, which browsers do not send to servers, so the token stays out of access logs.
    const link = `${APP_URL}/reset-password#token=${token}`;
    try {
      await sendPasswordReset({ name: user.name, email: user.email, link, minutes: RESET_MINUTES });
    } catch (error) {
      // The link never arrived: let the user ask again straight away.
      await pool.query("DELETE FROM password_resets WHERE user_id = $1", [user.id]);
      throw error;
    }
  }

  async function forgotPassword(req, res) {
    const email = text((await readBody(req)).email).toLowerCase();
    if (!email) throw new HttpError(400, "Enter your email address.");
    // Not awaited, and the answer is the same either way, so it does not reveal who has an account.
    createReset(email).catch((error) => console.error("Could not send a password reset:", error.message));
    send(res, 202, { emailConfigured: mailConfigured });
  }

  async function resetPassword(req, res) {
    const body = await readBody(req);
    const password = checkPassword(body.password);
    const token = typeof body.token === "string" ? body.token : "";
    const passwordHash = await hashPassword(password);
    const client = await pool.connect();
    let user;
    try {
      await client.query("BEGIN");
      const used = await client.query(
        "DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > now() RETURNING user_id",
        [hashToken(token)],
      );
      if (used.rowCount === 0) {
        throw new HttpError(400, "This reset link is no longer valid. Ask for a new one.");
      }
      const updated = await client.query(
        "UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1 RETURNING *",
        [used.rows[0].user_id, passwordHash],
      );
      user = updated.rows[0];
      // Signs out every device, in case someone else knew the old password.
      await client.query("DELETE FROM sessions WHERE user_id = $1", [user.id]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    failures.delete(user.empcode.toLowerCase());
    failures.delete(user.email.toLowerCase());
    send(res, 204);
  }

  const routes = {
    "GET me": async (req, res) => send(res, 200, publicUser(await requireUser(req))),
    "POST register": register,
    "POST login": login,
    "POST logout": logout,
    "POST forgot-password": forgotPassword,
    "POST reset-password": resetPassword,
  };

  return {
    requireUser,
    /** Handles /api/auth/:action. */
    handle(req, res, action) {
      const route = routes[`${req.method} ${action}`];
      if (!route) throw new HttpError(404, "Not found");
      return route(req, res);
    },
  };
}
