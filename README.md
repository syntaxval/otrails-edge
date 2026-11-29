# otrails-edge

<p align="left">
  <img src="./web/public/otrails.svg" width="96" alt="otrails logo" />
</p>

Fast, zero-Docker, zero-PostGIS personal trail map viewer built with a **Rust CLI**, **`felt/tippecanoe`**, **MapLibre GL**, and **Cloudflare Pages + D1**.

> Inspired by and built as a modern reimagining of [`drmats/otrails`](https://github.com/drmats/otrails).

## Features

- **Blazing-fast Rust CLI (`cli/`):** Streams directly through Garmin Connect `.zip` exports in parallel across CPU cores (~1s for 10,000+ `.fit` files), detects countries 100% offline, trims start/end segments for privacy (`--trim-meters`), splits stationary café/mall/court-sport dwell clusters into heatmap points, and bakes MVT vector tiles via `felt/tippecanoe`.
- **Interactive MapLibre GL Frontend (`web/`):** Free OpenFreeMap vector basemaps (Positron & Bright), 3D terrain (AWS Terrarium DEM), country grid & sport filters, GPU thermal heatmaps, and responsive mobile bottom-sheet drawer.
- **Zero-Cost Multi-User Hosting (Cloudflare Pages + D1):** Free tier (no credit card required) with PBKDF2-SHA256 user auth, password change & admin reset, optional invite code, per-user Personal Access Tokens (PATs), and private per-user vector tiles stored in Cloudflare D1.
- **Public-Safe Repository:** Personal data (`web/public/data/`) and raw `.zip`/`.fit` exports are gitignored.

---

## Prerequisites

- [Rust & Cargo](https://rustup.rs/)
- [`felt/tippecanoe`](https://github.com/felt/tippecanoe) (`brew install tippecanoe` on macOS)
- Node.js 20+ and `pnpm`

Install the CLI globally so you can run `otrails-edge` from anywhere:

```bash
cargo install --path cli
```

---

## CLI Workflow

### 1. Authenticate once (PAT is hidden from terminal history)
Generate a Personal Access Token in the web app (`@username` → **Generate PAT**), then run:

```bash
otrails-edge auth
# Personal Access Token (hidden): ********
```

*(Defaults to `https://otrails-edge.pages.dev`. Pass `--url https://your-instance.pages.dev` to target a custom deployment.)*

### 2. One-command sync (parse + trim + bake + upload)
```bash
otrails-edge sync ~/Downloads/garmin.zip
```
- Defaults to `--trim-meters 150` (trims first/last 150m of each track for home privacy; pass `--trim-meters 0` for full tracks).
- Auto-detects your logged-in username and `web/public/data` directory.

### Other CLI commands
```bash
# Parse & bake locally only (auto-detects web/public/data)
otrails-edge ingest ~/Downloads/garmin.zip --user alice

# Upload previously baked tiles from web/public/data
otrails-edge upload

# Bake the included synthetic demo dataset
otrails-edge bake samples/demo-tracks.geojson
```

---

## Local Web Development

```bash
cd web
pnpm install
pnpm dev
```

Open `http://127.0.0.1:5173/`. Local `vite dev` automatically reads from `web/public/data/` with no Cloudflare setup required.

---

## Deploying Your Own Instance on Cloudflare Pages (Free, No Card)

```bash
cd web
npx wrangler login
npx wrangler pages project create otrails-edge --production-branch main

# Create free D1 SQLite database and apply schema
npx wrangler d1 create otrails-edge-db
npx wrangler d1 execute otrails-edge-db --remote --file=./migrations/0001_init.sql
# Add the printed [[d1_databases]] binding (`binding = "DB"`) to web/wrangler.toml

# Optional: require an invite code for new user sign-ups (first user is always Admin)
npx wrangler pages secret put INVITE_CODE --project-name otrails-edge

# Build & deploy
pnpm deploy
```

## License

BSD-2-Clause
