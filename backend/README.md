# Backend

Node.js HTTP API that stores the app's data in PostgreSQL.

## Setup

1. Copy `.env.example` to `.env` and set `PGDATABASE`, `PGUSER` and `PGPASSWORD` for your local PostgreSQL instance.
2. Run `npm run dev` from this directory (or `npm run dev:backend` from the repository root).
3. Start the frontend (`npm run dev` from the root). Vite proxies `/api` to `http://localhost:3001`.

On startup the server creates the database (if the user may do so) and its tables.
`GET /api/health` returns `database: "connected"` when PostgreSQL is reachable.

## Storage

Accounts are in `users`, with `sessions` and `password_resets` beside it (see `auth.js`). Passwords are
stored as salted scrypt hashes; session and reset tokens only as SHA-256 hashes.

Every other record is a JSON document in the `documents` table:

| column       | type        |
| ------------ | ----------- |
| `collection` | text        |
| `id`         | text        |
| `data`       | jsonb       |
| `updated_at` | timestamptz |

Collections: `cellEntries`, `cellGroups`, `modules`, `routeLines`, `binCodes`, `minCodes`, `scans`.

## Accounts

| Method | Path                        | Body                                 | Does |
| ------ | --------------------------- | ------------------------------------ | ---- |
| POST   | `/api/auth/register`        | `name`, `empcode`, `email`, `password` | Create an account and log in |
| POST   | `/api/auth/login`           | `login` (employee code or email), `password` | Log in |
| GET    | `/api/auth/me`              |                                      | The signed-in user, or 401 |
| POST   | `/api/auth/logout`          |                                      | End the session |
| POST   | `/api/auth/forgot-password` | `email`                              | Send a reset link (valid 30 minutes, once) |
| POST   | `/api/auth/reset-password`  | `token`, `password`                  | Set a new password and log out everywhere |

The session is an HttpOnly, Secure, SameSite=Lax cookie lasting 30 days, so the frontend must reach the API
on its own origin (as through the Vite proxy) over HTTPS. After 10 wrong passwords an account name is refused for 15 minutes.

Reset links are emailed when `SMTP_HOST` and the other mail settings in `.env.example` are filled in. Until then
they are printed in the server log. Set `APP_URL` to the address people open the app at; the links point there.

## API

These need a signed-in user; without one they answer 401.

| Method | Path                                   | Does                                                   |
| ------ | -------------------------------------- | ------------------------------------------------------ |
| GET    | `/api/collections/:name`               | List. Query: `sort`, `order`, `field` + `value`, `after` |
| DELETE | `/api/collections/:name`               | Delete every record of the collection                  |
| POST   | `/api/collections/:name/bulk`          | Create or overwrite an array of records (one transaction) |
| GET    | `/api/collections/:name/:id`           | One record                                             |
| PUT    | `/api/collections/:name/:id`           | Create or overwrite                                    |
| PATCH  | `/api/collections/:name/:id`           | Merge changes into an existing record                  |
| DELETE | `/api/collections/:name/:id`           | Delete                                                 |

The server stamps `scans` with its own time, so codes sent from a phone reach other devices whatever the phone's clock says. Scans older than a day are pruned.
