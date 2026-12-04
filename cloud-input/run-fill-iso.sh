#!/usr/bin/env bash
set -euo pipefail

test "$REQUEST" != ""
[[ "$REQUEST" =~ ^[0-9a-f]{24}$ ]]
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]
workspace=$PWD
scratch=$1
result=$2
test ! -e "$result"

cd "$scratch"
bash cloud-run-fill.sh
mkdir "$result"
cp fill-merged-iso-verified.js merged-proof.json precision-reuse-proof.json \
  regional-probes-iso.json row-intervals-proof.json "$result/"

node --input-type=module - "$workspace/cloud-input/fill-input-contract.json" "$result" <<'NODE'
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , contract, output] = process.argv;
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const files = Object.fromEntries(readdirSync(output).sort().map(name => [name, sha256(join(output, name))]));
writeFileSync(join(output, 'receipt.json'), JSON.stringify({
  version: 1,
  revision: process.env.GITHUB_SHA,
  request: process.env.REQUEST,
  contract: sha256(contract),
  files,
}, null, 2) + '\n', { flag: 'wx' });
NODE
