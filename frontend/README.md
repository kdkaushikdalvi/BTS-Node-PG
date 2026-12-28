# Belding QA code Info

A React + TypeScript app. Its data and accounts are stored in PostgreSQL through the [backend](../backend/README.md), which must be running.

After login the app opens the Cell Entry page, which lists every saved cell. New entries are added through a modal form (cell â€” typed or scanned from a QR code / barcode â€” chemistry, cell type, make and an optional helper). The testing person is taken from the logged-in user and the date and time are recorded automatically.

People sign up at `/registration` (name, employee code, email, password) and log in at `/login` with their employee code or email. `/forgot-password` sends a link to `/reset-password`. Every other page needs a login.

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

The `/wireless-scanner` page sends scanned codes to an open **New Cell Entry** form or the Modules page on another device. Log in on the phone too.

GitHub Actions (`.github/workflows/build.yml`) type-checks and builds the app on every push to `main` and on pull requests.
