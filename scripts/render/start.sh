#!/bin/sh
# Render's start of bq-live (Start Command: sh scripts/render/start.sh; render.yaml, D-509).
# node itself, not npm: less memory, and exec makes node this process, so Render's SIGTERM
# reaches the gateway and it stops gracefully.
set -eu
cd "$(dirname "$0")/../.."
exec node --max-old-space-size=256 backend/gateway/dist/main.mjs
