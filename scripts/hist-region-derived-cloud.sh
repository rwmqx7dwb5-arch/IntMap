#!/usr/bin/env bash
set -euo pipefail
out="$RUNNER_TEMP/hist-integration-output"
mkdir -p "$out"
trap 'git diff --binary --full-index HEAD > "$out/result.patch"' EXIT

export INTMAP_NE_ADMIN1="$RUNNER_TEMP/hist-region-ne.geojson"
export INTMAP_HISTRECON_CACHE="$RUNNER_TEMP/hist-region-cache"
node scripts/hist-region-inputs-cloud.mjs inputs "$RUNNER_TEMP"
node scripts/build-admin1.mjs --fetch-raw
printf '%s  %s\n' 22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5 "$INTMAP_NE_ADMIN1" | sha256sum -c -
node scripts/hist-region-compose-cloud.mjs "$RUNNER_TEMP/hist-compose.json"
if [[ -n "${REGION_CHECKPOINT:-}" ]]; then
  cmp "$REGION_CHECKPOINT/merge-receipt.json" "$RUNNER_TEMP/hist-recon-combined/merge-receipt.json"
  git apply --check "$REGION_CHECKPOINT/result.patch"
  git apply "$REGION_CHECKPOINT/result.patch"
  cp "$REGION_CHECKPOINT/"{hist-colombia-report,merge-receipt}.json "$out/"
else
printf '%s  %s\n' 5a6613d975592cae9ded9ac71d7c9c5babd892dd1e407b6bcd5d2b73991d6ced .cloud-input-regions/ohm-2941568.json | sha256sum -c -
cache="$(node -p "require('node:path').join(require('node:os').tmpdir(),'ohm-adm34-cache','rel')")"
mkdir -p "$cache" "$INTMAP_HISTRECON_CACHE"
cp .cloud-input-regions/ohm-2941568.json "$cache/2941568.json"

cp data/hist-admin1.js "$RUNNER_TEMP/hist-base-admin1.js"
node scripts/build-hist-admin1.mjs --withdrawn
node scripts/hist-region-inputs-cloud.mjs compare-dates "$RUNNER_TEMP"


node scripts/build-hist-admin-recon.mjs --region top-level --only CHL \
  --scope-out "$RUNNER_TEMP/hist-chile-reconstruction.js" --scope-withheld "$RUNNER_TEMP/hist-chile-withheld.json" \
  --report "$RUNNER_TEMP/hist-chile-report.json"
node scripts/build-hist-admin-recon.mjs --region top-level --only COL \
  --scope-out "$RUNNER_TEMP/hist-colombia-reconstruction.js" --scope-withheld "$RUNNER_TEMP/hist-colombia-withheld.json" \
  --report "$RUNNER_TEMP/hist-colombia-report.json"
cp "$RUNNER_TEMP/hist-colombia-report.json" "$out/"
node scripts/hist-region-inputs-cloud.mjs verify-colombia "$RUNNER_TEMP"
node scripts/hist-region-inputs-cloud.mjs withheld "$RUNNER_TEMP"
node scripts/hist-region-withheld-cloud.mjs "$RUNNER_TEMP/hist-withheld-config.json" "$INTMAP_HISTRECON_CACHE/recon-withheld.json"
cp "$RUNNER_TEMP/hist-recon-combined/reconstruction.js" data/hist-admin-recon.js
cp "$RUNNER_TEMP/hist-recon-combined/merge-receipt.json" "$out/merge-receipt.json"
node scripts/build-hist-admin-recon.mjs --refresh-governance
node scripts/build-hist-admin-recon.mjs --check
node scripts/build-hist-admin-fill.mjs --only FRA,CHL,COL --out "$RUNNER_TEMP/hist-scoped-fill.js"
node scripts/hist-region-fill-compose-cloud.mjs "$RUNNER_TEMP/hist-scoped-fill.js" FRA,CHL,COL
node scripts/build-hist-admin-fill.mjs --check
node scripts/build-hist-admin-changes.mjs
node scripts/build-border-coast.mjs
node scripts/build-hist-courses.mjs --rebasis
node scripts/build-hist-courses.mjs --check
node scripts/build-border-provenance.mjs --gaps
node scripts/build-hist-admin-continuity.mjs
node scripts/build-hist-admin-continuity.mjs --check
node scripts/hist-fidelity.mjs --update
node scripts/hist-continuity.mjs --update
node scripts/data-governance.mjs --update
fi

node scripts/data-assets.mjs materialize border-detail
find data/border-detail/ -maxdepth 1 -type f -printf '%f\n' | sort > "$RUNNER_TEMP/hist-baseline-detail.txt"
cp "$RUNNER_TEMP/hist-recon-combined/detail/"*.json data/border-detail/
node --input-type=module <<'JS'
import { readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
const directory = 'data/border-detail';
const index = JSON.parse(readFileSync(join(directory, 'index-hist-admin-recon.json')));
const active = new Set(Object.values(index.sets.__HISTADMRECON).flatMap(entry => entry[1].map(([name]) => name)));
for (const name of readdirSync(directory)) {
  if (/^hist-admin-recon-[a-f0-9]{16}\.json$/.test(name) && !active.has(name)) unlinkSync(join(directory, name));
}
JS
git show f1d35af29a10dc7533b58c2ca9f87f0b8fb98745:data/hist-admin-surveys.js > "$RUNNER_TEMP/hist-before-ign1851.js"
node scripts/build-border-detail.mjs --sets hist-admin-fill,hist-admin-surveys \
  --reuse-survey hist-admin-surveys "$RUNNER_TEMP/hist-before-ign1851.js"
node --input-type=module -e 'import { check } from "./scripts/build-border-detail.mjs"; check();'

mkdir -p "$out/detail"
find data/border-detail/ -maxdepth 1 -type f -printf '%f\n' | sort > "$out/detail-files.txt"
comm -13 "$RUNNER_TEMP/hist-baseline-detail.txt" "$out/detail-files.txt" | while IFS= read -r name; do
  cp "data/border-detail/$name" "$out/detail/"
done
cp data/border-detail/index-hist-admin-recon.json data/border-detail/index-hist-admin-fill.json data/border-detail/index-hist-admin-surveys.json "$out/detail/"
(
  cd "$out"
  sha256sum detail/*.json > detail-sha256.txt
)
node --input-type=module -e 'import { digestOf } from "./scripts/data-assets.mjs"; console.log(JSON.stringify(digestOf("data/border-detail","dir")));' > "$out/content-digest.json"
node scripts/hist-line-precision.mjs --check
node scripts/data-governance.mjs --check
node --test tests/hist-region-americas-chile-checks.test.mjs tests/hist-region-americas-colombia-checks.test.mjs \
  tests/hist-region-europe-commune-transfers-checks.test.mjs tests/hist-admin-changes-checks.test.mjs \
  tests/hist-coverage-depth-checks.test.mjs
printf '%s\n' "$GITHUB_SHA" > "$out/verified-revision.txt"
