# otrails-edge

<p align="left">
  <img src="./web/public/otrails.svg" width="88" alt="otrails-edge logo" />
</p>

A private personal trail map for your walks, hikes, runs, and rides. Built with a Rust CLI, `felt/tippecanoe`, MapLibre GL, and Cloudflare Pages with D1. It runs on the Cloudflare free tier without Docker or PostGIS.

**Live app and interactive demo:** [otrails-edge.pages.dev](https://otrails-edge.pages.dev/)

<p align="center">
  <img src="./docs/demo-fiord.png" alt="otrails-edge demo map in Fiord dark theme showing the Oeschinensee Panorama Loop with the docked track details panel and elevation profile" />
</p>

Inspired by [`drmats/otrails`](https://github.com/drmats/otrails).

## What it does

- **Tracks and thermal heatmaps:** Renders walking, hiking, running, and cycling as color-coded vector lines, while court sports (such as tennis) and long stops render as thermal heatmaps. Selecting any track opens a docked details card with an elevation profile sparkline, pace/speed, heart rate, calories, cadence, climb rate, and pause time.
- **Three basemaps and 3D terrain:** Switch between OpenFreeMap Positron, Bright, and Fiord (dark theme), and toggle AWS Terrarium 3D terrain with shaded hillshade relief.
- **Fast local parsing:** The Rust CLI in `cli/` reads Garmin Connect `.zip` exports in parallel across CPU cores (about 1 second for 10,000 `.fit` files), extracts per-track telemetry and elevation profiles, detects countries offline, and bakes MVT vector tiles through `felt/tippecanoe`.
- **Privacy trimming on import:** Keeps full tracks by default, or pass `--privacy <meters>` (e.g., `--privacy 150`) to cut the first and last N meters from every track so your home, hotel, or office never appears on the map.
- **Multi-user accounts on the edge:** Cloudflare Pages Functions and D1 handle accounts, PBKDF2-SHA256 password hashing, login rate-limiting, password changes, admin resets, per-person invite codes, personal access tokens (PATs), and per-user vector tiles with storage quotas.

## Getting started on the Web

1. Open [otrails-edge.pages.dev](https://otrails-edge.pages.dev/) and try the interactive demo map, or click **Create account** to register (enter an invite code if the instance requires one).
2. Once signed in, click the **`+`** button next to your `@username` to upload a `.gpx`, `.tcx`, or `.geojson` file directly from your browser. The app trims start and end segments for privacy before saving.
3. To bulk-import years of Garmin Connect history with the CLI (or set up automated weekly syncing), open your `@username` menu in the web app and click **Generate PAT**.

## CLI workflow (bulk Garmin imports)

### Prerequisites

- [Rust and Cargo](https://rustup.rs/)
- [`felt/tippecanoe`](https://github.com/felt/tippecanoe) (`brew install tippecanoe` on macOS)
- Node.js 20+ and `pnpm` (for local web development or self-hosting)

Install the CLI so `otrails-edge` is available anywhere:

```bash
cargo install --path cli
```

### Authenticate once

First create an account at [otrails-edge.pages.dev](https://otrails-edge.pages.dev/), open your `@username` menu, and click **Generate PAT**. Then run:

```bash
otrails-edge auth
```

The CLI prompts for the token with hidden input so it does not enter your shell history. It targets `https://otrails-edge.pages.dev` by default. Pass `--url https://your-instance.pages.dev` to target another deployment.

### Sync a Garmin export

```bash
otrails-edge sync ~/Downloads/garmin.zip
```

This parses the archive, extracts `.fit` metrics and elevation profiles, bakes vector tiles into `web/public/data`, and uploads them to your account (overwriting previous CLI-baked tiles and summary). Full tracks are kept by default; pass `--privacy 150` to trim the first and last 150 meters of every track.

### Other commands

```bash
# Parse and bake locally into web/public/data
otrails-edge ingest ~/Downloads/garmin.zip --user alice

# Upload previously baked tiles from web/public/data
otrails-edge upload

# Bake the synthetic demo dataset
otrails-edge bake samples/demo-tracks.geojson
```

## Weekly Garmin sync

For automatic weekly syncing from Garmin Connect, generate a PAT from your `@username` menu in the web app, then add three repository secrets in GitHub (`GARMIN_EMAIL`, `GARMIN_PASSWORD`, and `OTRAILS_PAT`). The workflow in `.github/workflows/garmin-sync.yml` runs every Sunday at 04:00 UTC and can also be triggered manually from the Actions tab.

## Local web development

```bash
cd web
pnpm install
pnpm dev
```

Open `http://127.0.0.1:5173/`. Local `vite dev` reads from `web/public/data/` if present, or opens the interactive showcase and demo atlas when no local data is baked.

Personal trail data under `web/public/data/` and raw `.zip` or `.fit` files stay gitignored so the repository remains safe to keep public.

## Self-hosting on Cloudflare Pages

```bash
cd web
npx wrangler login
npx wrangler pages project create otrails-edge --production-branch main

# Create the D1 SQLite database and apply the schemas
npx wrangler d1 create otrails-edge-db
npx wrangler d1 execute otrails-edge-db --remote --file=./migrations/0001_init.sql
npx wrangler d1 execute otrails-edge-db --remote --file=./migrations/0002_live_tracks.sql
npx wrangler d1 execute otrails-edge-db --remote --file=./migrations/0003_invites.sql
npx wrangler d1 execute otrails-edge-db --remote --file=./migrations/0004_login_rate_limits.sql
# Add the printed [[d1_databases]] block (with binding = "DB") to web/wrangler.toml

# Optional: require an invite code for sign-ups after the first admin account
npx wrangler pages secret put INVITE_CODE --project-name otrails-edge

# Build and deploy
pnpm deploy
```

## License

BSD-2-Clause
