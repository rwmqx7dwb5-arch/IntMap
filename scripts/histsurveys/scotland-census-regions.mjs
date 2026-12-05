import { fetchRaw, legalUnits, PROVIDER } from './scotland-census-1991.mjs';

export const SOURCE = {
  ...PROVIDER,
  key: 'scotland-census-regions',
  title: 'Scottish regions and islands areas from the 1991 Census',
};
export {fetchRaw};
export const harvest = () => legalUnits('regions', [5, 6]);
