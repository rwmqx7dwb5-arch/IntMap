import { fetchRaw, legalUnits, PROVIDER } from './scotland-census-1991.mjs';

export const SOURCE = {
  ...PROVIDER,
  key: 'scotland-census-districts',
  title: 'Scottish district councils from the 1991 Census',
};
export {fetchRaw};
export const harvest = () => legalUnits('districts', [7]);
