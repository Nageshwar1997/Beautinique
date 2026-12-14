#!/bin/sh
# Render's build of bq-live (Build Command: sh scripts/render/build.sh; render.yaml, D-509).
# Render's build machine names pnpm's `store-dir`, which npm warns about in every turbo task
# ("Unknown env config"): the variable goes, and turbo runs from node_modules, not through npx,
# which hands npm's config files to the tasks as `npm_config_*` variables.
set -eu
cd "$(dirname "$0")/../.."
unset npm_config_store_dir NPM_CONFIG_STORE_DIR

# The npm of package.json's devEngines first, as in the CI (Node's own npm is older); dev
# dependencies too, since the build needs tsdown even where NODE_ENV is production.
npm install --global "npm@$(node -p 'require("./package.json").devEngines.packageManager.version')"
npm ci --include=dev
TURBO_TELEMETRY_DISABLED=1 node_modules/.bin/turbo run build --filter=@beautinique/service-gateway...
