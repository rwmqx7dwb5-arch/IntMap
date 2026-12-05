#!/usr/bin/env bash
set -euo pipefail

out="$RUNNER_TEMP/hist-integration-output"
mkdir -p "$out"
trap 'git diff --binary --full-index HEAD > "$out/result.patch"' EXIT

node scripts/data-assets.mjs materialize border-detail
find data/border-detail/ -maxdepth 1 -type f -printf '%f\n' | sort > "$RUNNER_TEMP/hist-baseline-detail.txt"
node scripts/hist-region-combine-detail-cloud.mjs data/border-detail "$RUNNER_TEMP/hist-scopes/regional" "$RUNNER_TEMP/hist-scopes/brazil"

mkdir -p "$out/detail"
find data/border-detail/ -maxdepth 1 -type f -printf '%f\n' | sort > "$out/detail-files.txt"
comm -13 "$RUNNER_TEMP/hist-baseline-detail.txt" "$out/detail-files.txt" | while IFS= read -r name; do
  cp "data/border-detail/$name" "$out/detail/"
done
cp data/border-detail/index.json data/border-detail/index-hist-admin-{recon,fill,surveys}.json "$out/detail/"
(cd "$out" && sha256sum detail/*.json > detail-sha256.txt)
node --input-type=module -e 'import { digestOf } from "./scripts/data-assets.mjs"; console.log(JSON.stringify(digestOf("data/border-detail","dir")));' > "$out/content-digest.json"

node --input-type=module -e 'import { check } from "./scripts/build-border-detail.mjs"; check();'
node scripts/build-hist-admin1.mjs --check
node scripts/build-hist-admin-recon.mjs --check
node scripts/build-hist-admin-fill.mjs --check
node scripts/build-border-coast.mjs --check
node scripts/build-hist-courses.mjs --rebasis
node scripts/build-hist-courses.mjs --check
node scripts/build-border-provenance.mjs --gaps
node scripts/build-hist-admin-continuity.mjs
node scripts/build-hist-admin-continuity.mjs --check
node scripts/hist-fidelity.mjs --update
node scripts/hist-continuity.mjs --update
node scripts/data-governance.mjs --update
node scripts/data-governance.mjs --check
node scripts/hist-line-precision.mjs --check
node --test tests/hist-region-americas-chile-checks.test.mjs tests/hist-region-americas-colombia-checks.test.mjs \
  tests/hist-region-europe-commune-transfers-checks.test.mjs tests/hist-admin-changes-checks.test.mjs \
  tests/hist-coverage-depth-checks.test.mjs tests/hist-admin-shared-frontiers-checks.test.mjs \
  tests/reviewed-admin-geometry-checks.test.mjs tests/hist-dispute-spans-checks.test.mjs
printf '%s\n' "$GITHUB_SHA" > "$out/verified-revision.txt"
\n
