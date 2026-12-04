import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = new URL('./', import.meta.url);
const dossiers = new URL('dossiers/', root);
const assemblers = new URL('assembled/', root);
const read = (dir, name) => readFileSync(new URL(name, dir), 'utf8');

/** Keep every record of a country together. Workload follows the declared memberships. */
export function topShards() {
  const weights = new Map();
  for (const name of readdirSync(dossiers).sort().filter(name => /^[A-Z]{3}(-[a-z0-9-]+)?\.json$/u.test(name))) {
    const { country, units, unresolved } = JSON.parse(read(dossiers, name));
    const atoms = new Set((units ?? []).flatMap(unit => unit.spans.flatMap(span => span.atoms ?? [])));
    for (const gap of unresolved ?? []) for (const atom of gap.atoms ?? []) atoms.add(atom);
    weights.set(country, (weights.get(country) ?? 0) + atoms.size + (units?.length ?? 0) + 1);
  }
  for (const name of readdirSync(assemblers).sort().filter(name => name.endsWith('.mjs'))) {
    const text = read(assemblers, name);
    if (/^export const REGION = /mu.test(text)) continue;
    const country = /^export const COUNTRY = ['"]([A-Z0-9]{3})['"];/mu.exec(text)?.[1];
    if (!country) throw new Error('No literal COUNTRY declared by top-level assembler ' + name);
    const weight = Math.max(1, ...weights.values());
    weights.set(country, Math.max(weights.get(country) ?? 0, weight));
  }
  if (!weights.size || [...weights.keys()].some(country => !/^[A-Z0-9]{3}$/u.test(country))) {
    throw new Error('Invalid countries in the top-level reconstruction');
  }

  const heavy = [...weights.values()].sort((a, b) => b - a)[0];
  const cohorts = Array.from({ length: Math.min(weights.size, Math.max(1, Math.ceil(weights.size / 10))) },
    (_, index) => ({ index, countries: [], weight: 0 }));
  for (const [country, weight] of [...weights].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'en'))) {
    const cohort = cohorts.reduce((a, b) => b.weight < a.weight ? b : a);
    cohort.countries.push(country);
    // Once a particularly large country occupies a shard, leave it isolated where possible.
    cohort.weight += weight >= heavy / 2 ? weight + heavy : weight;
  }
  return cohorts.filter(cohort => cohort.countries.length).map(({ index, countries }) => ({
    name: 'hist-recon-top-' + (index + 1), countries: countries.sort(),
  }));
}

export const shardFile = (directory, name) => resolve(directory, name + '.json');

export function topCountryJob(name) {
  const shards = topShards();
  const shard = shards.find(part => part.name === name);
  if (shard) return shard;
  const codes = /^hist-recon-country-([A-Z0-9]{3}(?:-[A-Z0-9]{3})*)$/u.exec(name ?? '')?.[1];
  if (!codes) return null;
  const countries = codes.split('-');
  const known = new Set(shards.flatMap(part => part.countries));
  if (new Set(countries).size !== countries.length || countries.some(country => !known.has(country))) return null;
  return { name, countries: countries.sort() };
}
