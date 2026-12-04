#!/usr/bin/env bash
set -euo pipefail

[[ "$REQUEST" =~ ^[0-9a-f]{24}$ ]]
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]
input=$1
result=$2
archive=border-detail-ec07e2d7e4e3.tar.gz
scratch=$(mktemp -d "${RUNNER_TEMP}/east-detail.XXXXXXXX")
mkdir "$scratch/base" "$result"

node --input-type=module - "$input" "$archive" <<'NODE'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [, , directory, asset] = process.argv;
const receipt = JSON.parse(readFileSync(join(directory, 'receipt.json')));
assert.equal(receipt.revision, '8a277acd5f26b13ba169a87f49113ff34c712fa4');
assert.equal(receipt.request, 'c5514f90ef1871f0f75efc09');
assert.equal(receipt.result.sha256, 'ec07e2d7e4e3bae25b888a95671229267219e054390d62914edf862cff97eab9');
assert.equal(receipt.release.asset, asset);
const archive = join(directory, asset);
assert.equal(statSync(archive).size, receipt.release.bytes);
const hash = createHash('sha256');
for await (const chunk of createReadStream(archive)) hash.update(chunk);
assert.equal(hash.digest('hex'), receipt.release.sha256);
NODE

tar --extract --gzip --file "$input/$archive" --directory "$scratch/base"
node cloud-input/pack-detail-delta.mjs "$PWD" cloud-input/detail-delta "$scratch/pack" \
  686dba98e2c2493ab730a87fb2b6b1253c7f64761809de6ade88457ad8a2312b \
  "$scratch/base" cloud-input/east-top.js cloud-input/east-reviewed.js
mv "$scratch/pack/"*.tar.gz "$result/"

node --input-type=module - "$scratch/pack/receipt.json" "$result/receipt.json" <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';

const [, , input, output] = process.argv;
const receipt = JSON.parse(readFileSync(input));
writeFileSync(output, JSON.stringify({ ...receipt, revision: process.env.GITHUB_SHA,
  request: process.env.REQUEST }, null, 2) + '\n', { flag: 'wx' });
NODE
