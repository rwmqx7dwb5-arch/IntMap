#!/usr/bin/env bash
set -euo pipefail

basis=48fe2708ff396ca80deaa81420b7320bdcc22940
root="$RUNNER_TEMP/1658-current"
out="$RUNNER_TEMP/1658-result"
mkdir -p "$root" "$out"
trap 'git diff --binary --full-index HEAD > "$out/derived.patch"' EXIT
git merge-base --is-ancestor "$basis" HEAD
git diff --exit-code "$basis" HEAD -- data-assets.json
export INTMAP_NE_ADMIN1="$root/ne-admin1.geojson"
export INTMAP_HISTRECON_CACHE="$root/recon-cache"
mkdir -p "$INTMAP_HISTRECON_CACHE"
node scripts/build-admin1.mjs --fetch-raw
printf '%s  %s\n' 22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5 "$INTMAP_NE_ADMIN1" | sha256sum -c -
node scripts/data-assets.mjs materialize border-detail

cp data/hist-admin-recon.js "$root/provisional.js"
git show "$basis:data/hist-admin-recon.js" > "$root/baseline.js"
mkdir "$root/baseline-detail"
find data/border-detail/ -maxdepth 1 -type f -name 'hist-admin-recon-*.json' -exec cp -l '{}' "$root/baseline-detail" \;
cp data/border-detail/index-hist-admin-recon.json "$root/baseline-detail/"

archive="$root/checked-scopes.zip"
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/15897532744/zip" > "$archive"
printf '%s  %s\n' ce2fa99f03d31dbbbf7cd07d501e5c89301b4ccf5ad1099171f1dea165ffd79a "$archive" | sha256sum -c -
mkdir "$root/checked"
unzip -q "$archive" -d "$root/checked"
for code in ARG VEN; do
  restored="$root/checked/checkpoint-$code"
  (cd "$restored"; sha256sum --quiet -c sha256.txt)
  mkdir -p "$root/$code/detail"
  cp "$restored/"{report.json,reconstruction.js,withheld.json} "$root/$code/"
  node scripts/hist-1658-merge-cloud.mjs select-detail "$restored/detail" "$root/$code/detail"
done

mkdir -p "$root/COL/detail"
node scripts/build-hist-admin-recon.mjs --region top-level --only COL --scope-out "$root/COL/reconstruction.js" --scope-withheld "$root/COL/withheld.json" --report "$root/COL/report.json"
cp "$root/COL/reconstruction.js" data/hist-admin-recon.js
node scripts/build-border-detail.mjs --sets hist-admin-recon
node scripts/hist-1658-merge-cloud.mjs select-detail data/border-detail "$root/COL/detail"
node scripts/hist-1658-merge-cloud.mjs assemble "$root"
node scripts/hist-region-compose-cloud.mjs "$root/compose-config.json"
cp "$root/combined/reconstruction.js" data/hist-admin-recon.js
cp "$root/combined/merge-receipt.json" "$out/"
node scripts/hist-1658-merge-cloud.mjs install-detail "$root/combined/detail" data/border-detail

# These source dossiers changed on main. Refresh their withholding decisions only,
# preserving all other decisions from the independently verified regional inputs.
for code in IND THA VNM; do
  dir="$root/$code"
  mkdir -p "$dir"
  node scripts/build-hist-admin-recon.mjs --region top-level --only "$code" --scope-out "$dir/reconstruction.js" --scope-withheld "$dir/withheld.json" --report "$dir/report.json"
  cp "$dir/report.json" "$out/report-$code.json"
done
node scripts/hist-1658-merge-cloud.mjs withheld "$root" ARG COL VEN IND THA VNM
node scripts/hist-region-withheld-cloud.mjs "$root/withheld-config.json" "$INTMAP_HISTRECON_CACHE/recon-withheld.json"
node scripts/build-hist-admin-recon.mjs --refresh-governance
node scripts/build-hist-admin-recon.mjs --check
node scripts/build-border-continuity.mjs
node scripts/build-hist-admin-fill.mjs
node scripts/hist-region-fill-cloud.mjs
node scripts/build-hist-admin-fill.mjs --check
node scripts/build-hist-admin-continuity.mjs
node scripts/build-hist-admin-continuity.mjs --check
node scripts/build-polity-arcs.mjs
node scripts/build-hist-derived.mjs
node scripts/build-border-detail.mjs --sets hist-admin-fill

mkdir "$out/detail"
cp data/border-detail/index-hist-admin-{recon,fill}.json "$out/detail/"
for file in data/border-detail/hist-admin-{recon,fill}-*.json; do
  name="${file##*/}"
  [[ -f "$root/baseline-detail/$name" ]] || cp "$file" "$out/detail/"
done
cp "$root/COL/"{report.json,reconstruction.js,withheld.json} "$out/"
find data/border-detail/ -maxdepth 1 -type f -printf '%f\n' | sort > "$out/detail-files.txt"
(cd "$out"; sha256sum detail/*.json > detail-sha256.txt)
node --input-type=module -e 'import { digestOf } from "./scripts/data-assets.mjs"; console.log(JSON.stringify(digestOf("data/border-detail","dir")))' > "$out/content-digest.json"
node --input-type=module -e 'import { check } from "./scripts/build-border-detail.mjs"; check();'
node scripts/hist-line-precision.mjs --check
node --test --test-name-pattern 'Meuse|every registry entry|js/time-admin1.js' tests/historical-boundary-evidence-checks.test.mjs tests/hazard-other-i18n-registry-checks.test.mjs tests/history-admin-tiers-checks.test.mjs
printf '%s\n' "$GITHUB_SHA" > "$out/verified-revision.txt"
