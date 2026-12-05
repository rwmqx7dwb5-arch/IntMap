#!/usr/bin/env bash
set -euo pipefail
root="$RUNNER_TEMP/1658-final"
out="$RUNNER_TEMP/1658-final-result"
mkdir -p "$root/base" "$root/ARG" "$out"
trap 'git diff --binary --full-index HEAD > "$out/final.patch"' EXIT
IFS=: read -r base_id base_sha arg_id arg_sha <<< "$REQUEST"
[[ $base_id =~ ^[0-9]+$ && $base_sha =~ ^[0-9a-f]{64}$ && $arg_id =~ ^[0-9]+$ && $arg_sha =~ ^[0-9a-f]{64}$ ]]
fetch() {
  local id="$1" digest="$2" dest="$3"
  gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$id/zip" > "$root/$id.zip"
  printf '%s  %s\n' "$digest" "$root/$id.zip" | sha256sum -c -
  unzip -q "$root/$id.zip" -d "$dest"
}
fetch "$base_id" "$base_sha" "$root/base"
fetch "$arg_id" "$arg_sha" "$root/ARG"
[[ $(cat "$root/base/verified-revision.txt") == 07a1d279e50a6119a8277b2476ddc0e4debc1d24 ]]
[[ $(cat "$root/ARG/revision.txt") == b4c88ec5f31a9c6ee3ae72e29ff06abf4ac2fec8 ]]
(cd "$root/base"; sha256sum --quiet -c detail-sha256.txt)
(cd "$root/ARG"; sha256sum --quiet -c sha256.txt)

git apply --check "$root/base/derived.patch"
git apply "$root/base/derived.patch"
node scripts/data-assets.mjs materialize border-detail
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$root/original-files.txt"
comm -23 "$root/original-files.txt" "$root/base/detail-files.txt" | while IFS= read -r name; do
  [[ $name =~ ^hist-admin-(fill|recon)-[a-f0-9]{16}\.json$ ]]
  rm -- "data/border-detail/$name"
done
cp "$root/base/detail/"*.json data/border-detail/
EXPECTED="$root/base/content-digest.json" node --input-type=module -e '
  import assert from "node:assert/strict";
  import fs from "node:fs";
  import { digestOf } from "./scripts/data-assets.mjs";
  assert.deepEqual(digestOf("data/border-detail","dir"), JSON.parse(fs.readFileSync(process.env.EXPECTED,"utf8")));
'
cp data/hist-admin-recon.js "$root/baseline.js"
ln -s "$PWD/data/border-detail" "$root/baseline-detail"
node scripts/hist-1658-merge-cloud.mjs assemble "$root" ARG
node scripts/hist-region-compose-cloud.mjs "$root/compose-config.json"
cp "$root/combined/reconstruction.js" data/hist-admin-recon.js
cp "$root/combined/merge-receipt.json" "$out/"
node scripts/hist-1658-merge-cloud.mjs install-detail "$root/combined/detail" data/border-detail

node scripts/hist-1658-verify-award-scope.mjs "$root/baseline.js" "$root/ARG/report.json"
node scripts/build-border-continuity.mjs
node scripts/build-border-continuity.mjs --check
node scripts/build-hist-admin-continuity.mjs
node scripts/build-hist-admin-continuity.mjs --check
node scripts/build-hist-derived.mjs

mkdir "$out/detail"
cp data/border-detail/index-hist-admin-{recon,fill}.json "$out/detail/"
for file in data/border-detail/hist-admin-{recon,fill}-*.json; do
  name="$(basename "$file")"
  if ! grep -Fxq "$name" "$root/original-files.txt"; then cp "$file" "$out/detail/"; fi
done
find data/border-detail/ -maxdepth 1 -type f -printf '%f\n' | sort > "$out/detail-files.txt"
(cd "$out"; sha256sum detail/*.json > detail-sha256.txt)
node --input-type=module -e 'import { digestOf } from "./scripts/data-assets.mjs"; console.log(JSON.stringify(digestOf("data/border-detail","dir")))' > "$out/content-digest.json"
node --input-type=module -e 'import { check } from "./scripts/build-border-detail.mjs"; check();'
node scripts/build-hist-admin-recon.mjs --check
node scripts/hist-line-precision.mjs --check
node scripts/build-hist-admin-fill.mjs --check
node --test tests/hist-admin-shared-frontiers-checks.test.mjs tests/hist-reconstruction-checks.test.mjs
printf '%s\n' "$GITHUB_SHA" > "$out/verified-revision.txt"
