import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
const inputs = Object.fromEntries(['package-lock.json', 'data-assets.json', '.nvmrc'].map(file => [
  file, createHash('sha256').update(readFileSync(file)).digest('hex'),
]));
console.log(JSON.stringify({ version: 2, tree, inputs }));
