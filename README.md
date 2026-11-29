# otrails-edge

<p align="left">
  <img src="./web/public/otrails.svg" width="96" alt="otrails logo" />
</p>

A personal trail map viewer built with a Rust CLI, felt/tippecanoe, MapLibre GL, and Cloudflare Pages with D1. It runs locally without Docker or PostGIS and deploys on the Cloudflare free tier.

Inspired by [`drmats/otrails`](https://github.com/drmats/otrails).

## What it does

- The Rust CLI in `cli/` reads Garmin Connect `.zip` exports in parallel across CPU cores (about 1 second for 10,000 `.fit` files). It detects countries offline, trims start and end segments with `--trim-meters` for privacy, separates stationary stops and court sports into heatmap points, and bakes MVT vector tiles through `felt/tippecanoe`.
- The web app in `web/` renders OpenFreeMap Positron and Bright basemaps with MapLibre GL. It includes 3D terrain from AWS Terrarium DEM, country and sport filters, thermal heatmaps for court sports and long stops, and a responsive mobile bottom sheet.
- Cloudflare Pages Functions and D1 handle multi-user accounts, PBKDF2-SHA256 password hashing, password changes, admin resets, optional invite codes, per-user personal access tokens (PATs), and per-user vector tiles.
- Personal trail data under `web/public/data/` and raw `.zip` or `.fit` files stay gitignored so the repository remains safe to keep public.

## Prerequisites

- [Rust and Cargo](https://rustup.rs/)
- [`felt/tippecanoe`](https://github.com/felt/tippecanoe) (`brew install tippecanoe` on macOS)
- Node.js 20+ and `pnpm`

Install the CLI so `otrails-edge` is available anywhere:

```bash
cargo install --path cli
```

## CLI workflow

### Authenticate once

Create a personal access token in the web app by opening your `@username` menu and clicking Generate PAT. Then run:

```bash
otrails-edge auth
```

The CLI prompts for the token with hidden input so it does not enter your shell history. It targets `https://otrails-edge.pages.dev` by default. Pass `--url https://your-instance.pages.dev` to target another deployment.

### Sync a Garmin export

```bash
otrails-edge sync ~/Downloads/garmin.zip
```

This parses the archive, trims the first and last 150 meters of each track (`--trim-meters 0` keeps full tracks), bakes vector tiles into `web/public/data`, and uploads them to your account.

### Other commands

```bash
# Parse and bake locally into web/public/data
otrails-edge ingest ~/Downloads/garmin.zip --user alice

# Upload previously baked tiles from web/public/data
otrails-edge upload

# Bake the synthetic demo dataset
otrails-edge bake samples/demo-tracks.geojson
```

## Local web development

```bash
cd web
pnpm install
pnpm dev
```

Open `http://127.0.0.1:5173/`. Local `vite dev` reads from `web/public/data/` without Cloudflare configuration.

## Deploying on Cloudflare Pages

```bash
cd web
npx wrangler login
npx wrangler pages project create otrails-edge --production-branch main

# Create the D1 SQLite database and apply the schemas
npx wrangler d1 create otrails-edge-db
npx wrangler d1 execute otrails-edge-db --remote --file=./migrations/0001_init.sql
npx wrangler d1 execute otrails-edge-db --remote --file=./migrations/0002_live_tracks.sql
# Add the printed [[d1_databases]] block (with binding = "DB") to web/wrangler.toml

# Optional: require an invite code for sign-ups after the first admin account
npx wrangler pages secret put INVITE_CODE --project-name otrails-edge

# Build and deploy
pnpm deploy
```

## Weekly Garmin sync and browser uploads

- In the web app, click the `+` button next to your `@username` to drop a single `.gpx`, `.tcx`, or `.geojson` track directly into your map with privacy trimming.
- For automatic weekly syncing from Garmin Connect, add three repository secrets in GitHub (`GARMIN_EMAIL`, `GARMIN_PASSWORD`, and `OTRAILS_PAT`). The workflow in `.github/workflows/garmin-sync.yml` runs every Sunday at 04:00 UTC and can also be triggered manually from the Actions tab.

## License

BSD-2-Clause
