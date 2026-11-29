/* js/atlas-image-continue.js — an IMAGE TURN THAT NEEDS MORE THAN READING CONTINUES INTO THE ORDINARY AGENT LOOP.
 *
 * An attached image used to end the turn in the dedicated reader (js/atlas-console.js _atlVisionTurn): it reads, re-checks sums and
 * pins named places, and stops — so «verify where this picture was taken against elevation and land-cover data and map it» could
 * never reach GIS, web research or delegation in the same turn.
 *
 * WHO DECIDES: the reader itself, in its own reply (`continueWithTools`), because only it has seen the picture AND the request. No
 * pattern over the question text decides this (no-ad-hoc-hardcoding.md). The reader's answer is kept and shown first; what it read is
 * handed to the agent loop as context, together with the images themselves, so nothing about the existing reading is lost or redone.
 * Pure: no DOM, no network. */
export const VISION_CONTINUE_RULE = 'CONTINUATION: set "continueWithTools":true ONLY when the request goes beyond what the image itself shows — it asks you to check, measure, look up, compare or map something against external data, the web or IntMap\'s own layers (elevation, land cover, statistics, news, other sources). Then give in "answer" what you read and concluded FROM THE IMAGE so far, and in "nextAction" briefly describe what the request still needs the tools to do. Leave these continuation fields out when reading, transcribing, solving or explaining the image fully answers the request.\n';

export function wantsContinue(d) { return !!(d && d.continueWithTools === true); }

/* what the reader read, as the agent loop's context: its own words, marked as an image reading (not a verified fact about the world) */
export function agentContext(d, { resumed = false, imagesAvailable = true } = {}) {
  if ((!resumed && !wantsContinue(d)) || !d || d.verification?.status === 'failed') return '';
  const places = (Array.isArray(d.places) ? d.places : []).map((p) => p && p.n ? String(p.n) + (p.c ? ' (' + p.c + ')' : '') : '').filter(Boolean);
  const unsure = (Array.isArray(d.uncertain) ? d.uncertain : []).map(String).filter(Boolean);
  return '\n\n[IMAGE READING — shown to the reader earlier. ' + (imagesAvailable ? 'The original image is attached to this call. ' : 'The original image is no longer available in this call. ') +
    'This records what the image reader concluded. Verify external claims against their sources.]\n'
    + 'class: ' + String(d.contentClass || '?') + '\n'
    + (d.transcription ? 'transcription: ' + String(d.transcription).slice(0, 4000) + '\n' : '')
    + 'reading: ' + String(d.answer || '').slice(0, 6000) + '\n'
    + (d.nextAction ? 'remaining work described by the image reader: ' + String(d.nextAction).slice(0, 500) + '\n' : '')
    + (places.length ? 'places named: ' + places.join('; ') + '\n' : '')
    + (d.focusPlace ? 'focus: ' + String(d.focusPlace) + '\n' : '')
    + (unsure.length ? 'uncertain: ' + unsure.join('; ') + '\n' : '');
}
