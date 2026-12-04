#!/usr/bin/env bash
set -euo pipefail

root="$RUNNER_TEMP/brazil-mato"
out="$RUNNER_TEMP/brazil-mato-result"
mkdir -p "$root" "$out"
trap 'git diff --binary --full-index HEAD > "$out/result.patch"' EXIT

baseline=1a589952b276c142a7596c852d4fa7b37141e753
git diff --exit-code "$baseline" HEAD -- data-assets.json
git show "$baseline:data/hist-admin1.js" > "$root/previous-admin1.js"
git show "$baseline:data/hist-admin-fill.js" > "$root/previous-fill.js"
ids=2905825,2905826,2905827
node scripts/hist-brazil-mato-cloud.mjs input "$root"
node scripts/build-hist-admin1.mjs --withdrawn
node scripts/data-assets.mjs materialize border-detail
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$root/baseline-detail.txt"
if [[ -n ${BRAZIL_DETAIL_CHECKPOINT:-} ]]; then
  (cd "$BRAZIL_DETAIL_CHECKPOINT"; sha256sum -c detail-sha256.txt --quiet)
  comm -23 "$root/baseline-detail.txt" "$BRAZIL_DETAIL_CHECKPOINT/detail-files.txt" | while IFS= read -r name; do
    [[ $name =~ ^hist-admin1-[a-f0-9]{16}\.json$ ]] || exit 1
    rm -- "data/border-detail/$name"
  done
  cp "$BRAZIL_DETAIL_CHECKPOINT"/detail/*.json data/border-detail/
else
node scripts/build-border-detail.mjs --sets hist-admin1 --only-relations "$ids" --was "$root/previous-admin1.js"
fi
node scripts/build-border-detail.mjs --check-source --only hist-admin1 --only-relations "$ids"
node --input-type=module -e "import { check } from './scripts/build-border-detail.mjs'; check();"

mkdir -p "$out/detail"
cp data/border-detail/index.json "$out/detail/index.json"
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$out/detail-files.txt"
comm -13 "$root/baseline-detail.txt" "$out/detail-files.txt" | while IFS= read -r name; do
  cp "data/border-detail/$name" "$out/detail/"
done
(cd "$out"; sha256sum detail/*.json > detail-sha256.txt)

node scripts/build-admin1.mjs --fetch-raw
export INTMAP_HISTRECON_CACHE="$RUNNER_TEMP/brazil-histrecon"
mkdir -p "$INTMAP_HISTRECON_CACHE"
node scripts/hist-region-withheld-cloud.mjs .cloud-input-brazil/withheld-config.json "$INTMAP_HISTRECON_CACHE/recon-withheld.json"
node scripts/build-hist-admin-fill.mjs --only BRA --out "$root/scoped-fill.js"
node scripts/hist-brazil-mato-cloud.mjs fill "$root"
node scripts/build-border-coast.mjs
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
node --test tests/hist-dispute-spans-checks.test.mjs tests/reviewed-admin-geometry-checks.test.mjs

printf '%s\n' "$GITHUB_SHA" > "$out/verified-revision.txt"
