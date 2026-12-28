# Belding QA code Info

A React + TypeScript app with no database or backend: all data (users, cell entries, groups, modules, route lines, BIN/MIN history) is kept in the browser's `localStorage`. Data stays on the one browser where it was entered; clearing site data removes it.

After login the app opens the Cell Entry page, which lists every saved cell. New entries are added through a modal form (cell â€” typed or scanned from a QR code / barcode â€” chemistry, cell type, make and an optional helper). The testing person is taken from the logged-in user and the date and time are recorded automatically.

The `/registration` route provides a local registration form for name, employee code, and password. Sign in at `/login`; the app redirects to login until a session is established. Passwords are stored as SHA-256 digests in `localStorage`, and the login session is kept there too. This demo does not provide production authentication.

## Run locally

```sh
npm install
npm run dev
```

Open the Vite URL printed in the terminal (`https://localhost:5174`; accept the self-signed certificate warning).

## Build

```sh
npm run build
npm run preview
```

`dist/` is a static site and can be served by any static host (rewrite unknown paths to `index.html`).

## Wireless scanner

The `/wireless-scanner` page sends scanned codes to an open **New Cell Entry** form or the Modules page. Without a backend this only works between tabs of the **same browser**, not from a phone to a PC.

GitHub Actions (`.github/workflows/build.yml`) type-checks and builds the app on every push to `main` and on pull requests.
