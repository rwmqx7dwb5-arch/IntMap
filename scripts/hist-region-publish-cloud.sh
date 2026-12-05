#!/usr/bin/env bash
set -euo pipefail
IFS=: read -r artifact digest expected <<< "$REQUEST"
[[ $artifact =~ ^[0-9]+$ && $digest =~ ^[a-f0-9]{64}$ && $expected =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$expected" HEAD
git diff --exit-code "$expected" HEAD -- . ':(exclude).github/workflows/developer-build.yml' ':(exclude)scripts/hist-region-publish-cloud.sh' ':(exclude)scripts/hist-region-combined-cloud.sh'
root="$RUNNER_TEMP/publish-reconciled"
out="$RUNNER_TEMP/regional-publication"
mkdir -p "$root/source" "$out"
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$artifact/zip" > "$root/artifact.zip"
printf '%s  %s\n' "$digest" "$root/artifact.zip" | sha256sum -c -
unzip -q "$root/artifact.zip" -d "$root/source"
[[ $(cat "$root/source/verified-revision.txt") == "$expected" ]]
(cd "$root/source"; sha256sum --quiet -c detail-sha256.txt)
if [[ -s "$root/source/result.patch" ]]; then
  git apply --check "$root/source/result.patch"
  git apply "$root/source/result.patch"
fi
node scripts/data-assets.mjs materialize border-detail
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$root/baseline-files.txt"
comm -23 "$root/baseline-files.txt" "$root/source/detail-files.txt" | while IFS= read -r name; do
  [[ $name =~ ^hist-admin(1|-fill|-recon|-surveys)-[a-f0-9]{16}\.json$ ]]
  rm -- "data/border-detail/$name"
done
cp "$root/source/detail/"*.json data/border-detail/
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$root/final-files.txt"
cmp "$root/final-files.txt" "$root/source/detail-files.txt"
EXPECTED="$root/source/content-digest.json" node --input-type=module -e '
  import assert from "node:assert/strict";
  import fs from "node:fs";
  import { digestOf } from "./scripts/data-assets.mjs";
  assert.deepEqual(digestOf("data/border-detail","dir"), JSON.parse(fs.readFileSync(process.env.EXPECTED,"utf8")));
'
node --input-type=module -e 'import { check } from "./scripts/build-border-detail.mjs"; check();'
node scripts/data-assets.mjs publish border-detail
mv -- data/border-detail "$root/published-detail"
INTMAP_DATA_STORE="$root/independent-data-store" node scripts/data-assets.mjs pull --set border-detail
INTMAP_DATA_STORE="$root/independent-data-store" node scripts/build-border-detail.mjs --check
cp data-assets.json "$root/source/"{result.patch,content-digest.json,verified-revision.txt} "$out/"
