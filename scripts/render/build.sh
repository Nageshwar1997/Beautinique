#!/bin/sh
# Render's build of bq-live (Build Command: sh scripts/render/build.sh; render.yaml, D-509).
# Render's build machine names pnpm's `store-dir`, which npm warns about in every turbo task
# ("Unknown env config"): the variable goes, and turbo runs from node_modules, not through npx,
# which hands npm's config files to the tasks as `npm_config_*` variables.
set -eu
cd "$(dirname "$0")/../.."
unset npm_config_store_dir NPM_CONFIG_STORE_DIR

# The npm of package.json's devEngines first, as in the CI (Node's own npm is older). Render's
# own Node, the newest 24 that the range picks, keeps its global modules on a read-only disk, so
# this npm goes to a folder of the build's own, first in PATH for every step after.
NPM_PREFIX="$HOME/.bq-npm"
npm install --global --prefix "$NPM_PREFIX" "npm@$(node -p 'require("./package.json").devEngines.packageManager.version')"
PATH="$NPM_PREFIX/bin:$PATH"
export PATH
echo "node $(node --version), npm $(npm --version) from $(command -v npm)"

# Dev dependencies too, since the build needs tsdown even where NODE_ENV is production.
npm ci --include=dev

# Turbo's own binary, not its launcher in node_modules/.bin: that is a node script, and Render's
# node puts its own folder, with Node's older npm, first in PATH for what it runs; turbo looks
# npm up in PATH for every task, so through node it would take that npm.
TURBO=$(ls node_modules/@turbo/*/bin/turbo)
echo "turbo $TURBO; first in PATH: $(printf '%s' "$PATH" | cut -d: -f1), in node: $(node -p 'process.env.PATH.split(":")[0]')"
TURBO_TELEMETRY_DISABLED=1 "$TURBO" run build --filter=@beautinique/service-gateway...
