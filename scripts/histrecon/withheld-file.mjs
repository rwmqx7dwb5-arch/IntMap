/* scripts/histrecon/withheld-file.mjs — where the reconstruction states the ground its dossiers researched and could
   not settle (js/border-coast.js `withheld`). It is build-time data (25 MB pooled, measured 2026-10-06), regenerated
   byte-for-byte from the committed dossiers and the pinned atom sets by scripts/build-hist-admin-recon.mjs, so it
   lives in the same cache as the atoms themselves — outside the repository — and the fill refuses to build without it.
   (hist-recon-regions) Each region's build writes its own part (withheldPartFile); the one file the readers open is
   the merge of every part, rewritten after each region build (scripts/build-hist-admin-recon.mjs mergeWithheld). */
import path from 'node:path';
import { cacheDir } from './atoms/ne-admin1.mjs';
const withheldDir = () => process.env.INTMAP_HISTRECON_WITHHELD_DIR || cacheDir();
export const withheldFile = () => path.join(withheldDir(), 'recon-withheld.json');
/** one region's part — `region` null for the dossiers without a region */
export const withheldPartFile = (region) => path.join(withheldDir(), 'recon-withheld.' + (region || 'top-level') + '.json');
