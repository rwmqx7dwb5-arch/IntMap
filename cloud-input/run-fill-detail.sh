#!/usr/bin/env bash
set -euo pipefail

[[ "$REQUEST" =~ ^[0-9a-f]{24}$ ]]
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]
node --input-type=module -e "await import('./scripts/histadmin/outline-parts.mjs')"
input=$1
result=$2
scratch=$(mktemp -d "${RUNNER_TEMP}/fill-detail.XXXXXXXX")
archive=border-detail-2d2f772daaa5.tar.gz
old=border-detail-a15a355079e6.tar.gz
mkdir "$scratch/east" "$scratch/previous" "$result"

node --input-type=module - "$input/receipt.json" <<'NODE'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const receipt = JSON.parse(readFileSync(process.argv[2]));
assert.equal(receipt.revision, '29f26f638c4aaa237787f37adfb74de5a37cef60');
assert.equal(receipt.request, 'a5b78e8c0d5d8771ff0ece12');
assert.equal(receipt.result.sha256, '2d2f772daaa529d27d2cbb39fbaf585a22317ed8b8c528e1d4fcd610513e8245');
NODE

curl --fail --location --retry 2 \
  "https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/data-border-detail-a15a355079e6/$old" \
  --output "$scratch/$old"
printf '%s  %s\n' \
  '797aa8c08a857b3dd865881a264878bc186684e70b3a6ffab8037db19d241d91' "$input/$archive" \
  '2ef790866804e84ee759a5ddd6e992ea3425dd78ee5b59990c90a21001321f2c' "$scratch/$old" | sha256sum --check

tar --extract --gzip --file "$input/$archive" --directory "$scratch/east"
tar --extract --gzip --file "$scratch/$old" --directory "$scratch/previous"
node cloud-input/reindex-fill-detail.mjs "$PWD" "$scratch/east" "$scratch/previous" \
  cloud-input/fill-previous.js cloud-input/fill-reviewed.js \
  cloud-input/precision-reuse-proof.json "$scratch/pack"
mv "$scratch/pack/"*.tar.gz "$result/"

node --input-type=module - "$scratch/pack/receipt.json" "$result/receipt.json" <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const [, , input, output] = process.argv;
const receipt = JSON.parse(readFileSync(input));
writeFileSync(output, JSON.stringify({ ...receipt, revision: process.env.GITHUB_SHA,
  request: process.env.REQUEST }, null, 2) + '\n', { flag: 'wx' });
NODE
