#!/usr/bin/env bash
set -euo pipefail

out="$RUNNER_TEMP/brazil-mato-result"
mkdir -p "$out/detail"
trap 'git diff --binary --full-index HEAD > "$out/result.patch"' EXIT

baseline=26cc1337b3d947761b6fa01adf88df3cf21b5d03
git diff --exit-code "$baseline" HEAD -- data-assets.json data/hist-admin-fill.js data/hist-admin-recon.js
archive="$RUNNER_TEMP/brazil-proof.zip"
checkpoint="$RUNNER_TEMP/brazil-proof"
mkdir "$checkpoint"
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/15899781554/zip" > "$archive"
printf '%s  %s\n' 12bffb88508d75794c41c9a91222c3e957cea600530b043c13c6aec06d646dad "$archive" | sha256sum -c -
unzip -q "$archive" -d "$checkpoint"
test "$(< "$checkpoint/verified-revision.txt")" = 0f8c976a95110b2541c8d564d83032280223a759
(cd "$checkpoint"; sha256sum -c detail-sha256.txt --quiet)

node scripts/hist-brazil-mato-cloud.mjs input "$RUNNER_TEMP"
node scripts/data-assets.mjs materialize border-detail
node scripts/hist-brazil-mato-cloud.mjs overlay "$checkpoint"
node scripts/build-border-detail.mjs --check-source --only hist-admin1 --only-relations 2905825,2905826,2905827
node --input-type=module -e "import { check } from './scripts/build-border-detail.mjs'; check();"
node --input-type=module -e "import { digestOf } from './scripts/data-assets.mjs'; console.log(JSON.stringify(digestOf('data/border-detail','dir')));" > "$out/content-digest.json"
cp "$checkpoint"/detail/hist-admin1-*.json data/border-detail/index.json "$out/detail/"
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$out/detail-files.txt"
(cd "$out"; sha256sum detail/*.json > detail-sha256.txt)

node scripts/build-hist-courses.mjs --rebasis
node scripts/build-hist-courses.mjs --check
node scripts/build-border-provenance.mjs --gaps
node scripts/build-hist-admin-continuity.mjs
node scripts/build-hist-admin-continuity.mjs --check
node scripts/hist-fidelity.mjs --update
node scripts/hist-continuity.mjs --update
node scripts/hist-line-precision.mjs --check
node --test tests/hist-dispute-spans-checks.test.mjs tests/reviewed-admin-geometry-checks.test.mjs tests/hist-admin-shared-frontiers-checks.test.mjs
printf '%s\n' "$GITHUB_SHA" > "$out/verified-revision.txt"
