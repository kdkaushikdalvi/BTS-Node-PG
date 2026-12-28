# Backend

Node.js HTTP API that stores the app's data in PostgreSQL.

## Setup

1. Copy `.env.example` to `.env` and set `PGDATABASE`, `PGUSER` and `PGPASSWORD` for your local PostgreSQL instance.
2. Run `npm run dev` from this directory (or `npm run dev:backend` from the repository root).
3. Start the frontend (`npm run dev` from the root). Vite proxies `/api` to `http://localhost:3001`.

On startup the server creates the database (if the user may do so) and the `documents` table.
`GET /api/health` returns `database: "connected"` when PostgreSQL is reachable.

## Storage

Every record is a JSON document in one table:

| column       | type        |
| ------------ | ----------- |
| `collection` | text        |
| `id`         | text        |
| `data`       | jsonb       |
| `updated_at` | timestamptz |

Collections: `cellEntries`, `cellGroups`, `modules`, `routeLines`, `binCodes`, `minCodes`, `scans`, `users`.

## API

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
