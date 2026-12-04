#!/usr/bin/env bash
set -euo pipefail
root="$RUNNER_TEMP/1658-merge"
out="$RUNNER_TEMP/1658-result"
mkdir -p "$root" "$out"
finish() {
  status=$?
  git diff --binary --full-index HEAD > "$out/result.patch"
  if [[ $status != 0 ]]; then
    for code in ARG COL VEN; do
      dir="$root/$code"
      [[ -s "$dir/detail/index-hist-admin-recon.json" ]] || continue
      cp -a "$dir" "$out/checkpoint-$code"
      (cd "$out/checkpoint-$code"; sha256sum *.json *.js detail/*.json > sha256.txt)
    done
  fi
  exit "$status"
}
trap finish EXIT

export INTMAP_NE_ADMIN1="$RUNNER_TEMP/1658-ne.geojson"
export INTMAP_HISTRECON_CACHE="$RUNNER_TEMP/1658-recon-cache"
mkdir -p "$INTMAP_HISTRECON_CACHE"
node scripts/build-admin1.mjs --fetch-raw
printf '%s  %s\n' 22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5 "$INTMAP_NE_ADMIN1" | sha256sum -c -
printf '%s  %s\n' 5a6613d975592cae9ded9ac71d7c9c5babd892dd1e407b6bcd5d2b73991d6ced .cloud-input-lacar/ohm-2941568.json | sha256sum -c -
cache="$(node -p "require('node:path').join(require('node:os').tmpdir(),'ohm-adm34-cache','rel')")"
mkdir -p "$cache"
cp .cloud-input-lacar/ohm-2941568.json "$cache/2941568.json"

node scripts/data-assets.mjs materialize border-detail
cp data/hist-admin-recon.js "$root/baseline.js"
mkdir "$root/baseline-detail"
find data/border-detail/ -maxdepth 1 -type f -name 'hist-admin-recon-*.json' -exec cp -l '{}' "$root/baseline-detail" \;
cp data/border-detail/index-hist-admin-recon.json "$root/baseline-detail/"

if [[ -n ${HIST_1658_DERIVED_CHECKPOINT:-} ]]; then
  checked="$HIST_1658_DERIVED_CHECKPOINT"
  git apply --check "$checked/result.patch"
  git apply "$checked/result.patch"
  cp "$checked/merge-receipt.json" "$out/"
fi

for code in ARG COL VEN; do
  dir="$root/$code"
  mkdir -p "$dir/detail"
  if [[ -n ${HIST_1658_CHECKPOINT:-} ]]; then
    restored="$HIST_1658_CHECKPOINT/checkpoint-$code"
    (cd "$restored"; sha256sum -c sha256.txt --quiet)
    cp "$restored/"{report.json,reconstruction.js,withheld.json} "$dir/"
    node scripts/hist-1658-merge-cloud.mjs select-detail "$restored/detail" "$dir/detail"
    echo "Reused checked $code source geometry and referenced detail"
  else
    node scripts/build-hist-admin-recon.mjs --region top-level --only "$code" \
      --scope-out "$dir/reconstruction.js" --scope-withheld "$dir/withheld.json" --report "$dir/report.json"
    cp "$dir/reconstruction.js" data/hist-admin-recon.js
    node scripts/build-border-detail.mjs --sets hist-admin-recon
    node scripts/hist-1658-merge-cloud.mjs select-detail data/border-detail "$dir/detail"
  fi
  cp "$dir/report.json" "$dir/reconstruction.js" "$dir/withheld.json" "$out/"
  mv "$out/report.json" "$out/report-$code.json"
  mv "$out/reconstruction.js" "$out/reconstruction-$code.js"
  mv "$out/withheld.json" "$out/withheld-$code.json"
done
node scripts/hist-1658-merge-cloud.mjs withheld "$root"
node scripts/hist-region-withheld-cloud.mjs "$root/withheld-config.json" "$INTMAP_HISTRECON_CACHE/recon-withheld.json"
node scripts/hist-1658-merge-cloud.mjs assemble "$root"
node scripts/hist-region-compose-cloud.mjs "$root/compose-config.json"
if [[ -n ${HIST_1658_DERIVED_CHECKPOINT:-} ]]; then
  cmp "$root/combined/reconstruction.js" data/hist-admin-recon.js
else
  cp "$root/combined/reconstruction.js" data/hist-admin-recon.js
  cp "$root/combined/merge-receipt.json" "$out/"
fi
node scripts/hist-1658-merge-cloud.mjs install-detail "$root/combined/detail" data/border-detail

if [[ -z ${HIST_1658_DERIVED_CHECKPOINT:-} ]]; then
node scripts/build-hist-admin-recon.mjs --check
node scripts/build-border-continuity.mjs
node scripts/build-hist-admin-fill.mjs
node scripts/hist-region-fill-cloud.mjs
node scripts/build-hist-admin-fill.mjs --check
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
node scripts/build-border-detail.mjs --sets hist-admin-fill

mkdir -p "$out/detail"
cp data/border-detail/index-hist-admin-recon.json data/border-detail/index-hist-admin-fill.json "$out/detail/"
for file in data/border-detail/hist-admin-recon-*.json data/border-detail/hist-admin-fill-*.json; do
  base="${file##*/}"
  case "$base" in
    hist-admin-recon-*) [ -e "$root/baseline-detail/$base" ] && continue ;;
  esac
  cp "$file" "$out/detail/"
done
find data/border-detail/ -maxdepth 1 -type f -printf '%f\n' | sort > "$out/detail-files.txt"
(cd "$out"; sha256sum detail/*.json > detail-sha256.txt)
if [[ -n ${HIST_1658_DERIVED_CHECKPOINT:-} ]]; then
  node --input-type=module -e "import { digestOf } from './scripts/data-assets.mjs'; const proof = digestOf('data/border-detail', 'dir'); console.log(proof); if (proof.files !== 9812 || !proof.sha256.startsWith('8e8fd90eefcf')) process.exitCode = 1;"
fi
node --input-type=module -e "import { check } from './scripts/build-border-detail.mjs'; check();"
node scripts/data-governance.mjs --check
node scripts/hist-line-precision.mjs --check
node --test tests/hist-admin-shared-frontiers-checks.test.mjs tests/hist-dispute-spans-checks.test.mjs tests/northern-sakhalin-admin-checks.test.mjs
printf '%s\n' "$GITHUB_SHA" > "$out/verified-revision.txt"
