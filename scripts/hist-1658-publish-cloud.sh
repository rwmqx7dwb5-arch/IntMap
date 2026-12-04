#!/usr/bin/env bash
set -euo pipefail

source_revision=17931f7fdf22ba83a24ba214d5a5d399d0dd6126
[[ $DELIVERY =~ ^([0-9]+):([a-f0-9]{64})$ ]]
artifact=${BASH_REMATCH[1]}
expected=${BASH_REMATCH[2]}
git diff --exit-code "$source_revision" "$GITHUB_SHA" -- . \
  ':(exclude).github/workflows/developer-build.yml' ':(exclude)scripts/hist-1658-publish-cloud.sh'
run_info=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$artifact")
jq -e --arg head "$source_revision" --arg digest "sha256:$expected" \
  '.name == "historical-integrated-1658" and .workflow_run.head_sha == $head and .digest == $digest and (.expired | not)' \
  <<< "$run_info" >/dev/null

root="$RUNNER_TEMP/1658-publish"
out="$RUNNER_TEMP/1658-publication"
mkdir -p "$root/source" "$out"
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$artifact/zip" > "$root/verified.zip"
printf '%s  %s\n' "$expected" "$root/verified.zip" | sha256sum -c -
unzip -q "$root/verified.zip" -d "$root/source"
if [[ -f "$root/source/verified-revision.txt" ]]; then
  test "$(< "$root/source/verified-revision.txt")" = "$source_revision"
else
  # This job reached the detail check before its temporary helper was rejected by the provenance gate.
  test "$artifact:$expected" = '15899841468:341d1960f721303d666efbc58362a7e0b6e2f11951f924aa62906e10b586c89f'
fi
(cd "$root/source"; sha256sum -c detail-sha256.txt --quiet)
git apply --check "$root/source/result.patch"
git apply "$root/source/result.patch"

node scripts/data-assets.mjs materialize border-detail
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$root/baseline-detail.txt"
comm -23 "$root/baseline-detail.txt" "$root/source/detail-files.txt" | while IFS= read -r name; do
  [[ $name =~ ^hist-admin-(fill|recon)-[a-f0-9]{16}\.json$ ]] || exit 1
  rm -- "data/border-detail/$name"
done
cp "$root/source/detail/"*.json data/border-detail/
find data/border-detail -maxdepth 1 -type f -printf '%f\n' | sort > "$root/final-detail.txt"
cmp "$root/final-detail.txt" "$root/source/detail-files.txt"
node --input-type=module -e "import { digestOf } from './scripts/data-assets.mjs'; const proof = digestOf('data/border-detail', 'dir'); console.log(proof); if (proof.files !== 9812 || proof.sha256 !== '8e8fd90eefcfefaba60f860de01878042f2d361c769a035a4005e243ed8f90fb') process.exitCode = 1;"
node --input-type=module -e "import { check } from './scripts/build-border-detail.mjs'; check();"

node scripts/data-assets.mjs publish border-detail
mv -- data/border-detail "$root/checked-detail"
INTMAP_DATA_STORE="$root/reader-store" node scripts/data-assets.mjs pull --set border-detail
INTMAP_DATA_STORE="$root/reader-store" node scripts/build-border-detail.mjs --check
cp data-assets.json "$root/source/result.patch" "$root/source/merge-receipt.json" "$out/"
printf '%s\n' "$source_revision" > "$out/verified-revision.txt"
