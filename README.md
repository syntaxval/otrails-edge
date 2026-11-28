# otrails-edge

<p align="left">
  <img src="./web/public/otrails.svg" width="96" alt="otrails logo" />
</p>

Fast, zero-Docker, zero-PostGIS personal trail map viewer built with a **Rust CLI**, **`felt/tippecanoe`**, **MapLibre GL**, and **Cloudflare Pages**.

> Inspired by and built as a modern reimagining of [`drmats/otrails`](https://github.com/drmats/otrails).

## Architecture

- **`cli/` (Rust):** Streams directly through Garmin Connect export `.zip` archives (skipping daily wellness `.fit` files in parallel), applies optional `--trim-meters` start/end privacy trimming, and invokes `felt/tippecanoe` to bake vector tiles.
- **`web/` (Vite + React + TypeScript + MapLibre GL):** Renders free **OpenFreeMap** vector basemaps with your personal trail tiles layered on top, plus sport/user filtering, stats, and optional 3D terrain.
- **Cloudflare Pages + Functions (Free Tier):** Hosts the static frontend and protects your private tracks behind an edge login middleware (with Phase 2 adding Cloudflare D1 + per-user PATs for multi-user `upload`).

## Privacy by Default

Personal trail data (`web/public/data/`) and raw Garmin `.zip` exports are gitignored so this repository stays safe to keep public while your real GPS tracks remain private.

## Quickstart

### Prerequisites
- [Rust & Cargo](https://rustup.rs/)
- [`felt/tippecanoe`](https://github.com/felt/tippecanoe) (`brew install tippecanoe` on macOS)
- Node.js 20+ and `pnpm`

### 1. Ingest Garmin data & bake vector tiles
```bash
cd cli
cargo run --release -- ingest \
  --input ~/Downloads/garmin.zip \
  --user igor \
  --trim-meters 150 \
  --out ../web/public/data
```

### 2. Run the web viewer locally
```bash
cd web
pnpm install
pnpm dev
```

## License

BSD-2-Clause
