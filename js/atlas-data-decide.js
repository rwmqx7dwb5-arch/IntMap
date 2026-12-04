import { R, note, warn } from './atlas-legacy-result.js';
import { modelCallKey } from './atlas-model-call-key.js';
import { LIQUID_DECISION_MODEL } from '../supabase/functions/_shared/atlas-input-limits.js';

export async function decideFromData(action, dctx, K, getRegistry) {
  const { L, esc } = K;
  const turn = modelCallKey(dctx, K);
  if (turn.parentTurnId) return R(false, warn(L('Ask the parent Atlas turn to run this decision.', '親のAtlasターンでこの判断を実行してください。')));
  const signal = dctx?.signal ?? K.turnSignal?.();
  const { question, candidates, dataset, row, field } = action;
  let input, source, registry;
  if (typeof question !== 'string' || !question.trim() || question.length > 900) {
    return R(false, warn(L('Provide a decision question of up to 900 characters.', '900文字以内で判断条件を指定してください。')));
  }
  if (Array.isArray(candidates)) {
    if (candidates.length < 2 || candidates.length > 24 || new Set(candidates.map((c) => c?.id)).size !== candidates.length
      || candidates.some((c) => typeof c?.id !== 'string' || !c.id || c.id.length > 200 || typeof c.description !== 'string' || !c.description.trim() || c.description.length > 400)) {
      return R(false, warn(L('Provide 2–24 distinct candidate IDs and short descriptions.', '2〜24件の重複のない候補IDと短い説明を指定してください。')));
    }
    input = { question, candidates: candidates.map((c) => c.description) };
  } else {
    registry = await getRegistry();
    const record = registry?.get(dataset);
    if (!record || record.kind !== 'vector' || record.stale || !Number.isInteger(row) || row < 1 || row > record.count
      || !record.fields.some((f) => f.name === field)) {
      return R(false, warn(L('Choose a current dataset, row number and existing text field.', '現在のデータセット、行番号、実在するテキスト列を指定してください。')));
    }
    const version = registry.versionOf(dataset);
    const [entry] = await record.attributeRows(row - 1, 1);
    const text = entry?.properties?.[field];
    if (typeof text !== 'string' || !text.trim() || text.length > 10500) {
      return R(false, warn(L('Choose a text field containing up to 10,500 characters.', '10,500文字以内のテキストが入った列を指定してください。')));
    }
    source = { dataset, version, row, field };
    input = { question, text };
  }
  const answer = await K.askAIJSONEnvelope(JSON.stringify(input), '', null, { ...turn, signal, task: 'atlas_decide', webMode: 'off' });
  signal?.throwIfAborted();
  if (answer?.meta?.modelServed !== LIQUID_DECISION_MODEL || !answer.data) return R(false, warn(L('Liquid did not return a usable decision.', 'Liquidから有効な判断結果を取得できませんでした。')));
  if (source) {
    if (registry.versionOf(dataset) !== source.version || registry.stale(dataset)) {
      return R(false, warn(L('The source changed during extraction.', '抽出中に元データが変わりました。')));
    }
    const { spans, truncated, offsets } = answer.data;
    return R(true, note(esc(L('Source passages located: ', '抽出した原文箇所数 ')) + spans.length), {
      meta: { extraction: { ...source, spans, truncated, offsets }, userGoalSatisfied: !truncated },
    });
  }
  const { index, probability } = answer.data;
  const id = index === null ? null : candidates[index]?.id;
  if (id === undefined) return R(false, warn(L('Liquid returned an invalid candidate.', 'Liquidが無効な候補を返しました。')));
  return R(true, note(esc(id ?? L('No suitable candidate.', '該当する候補がありません。'))), {
    meta: { selection: { id, probability }, userGoalSatisfied: true },
  });
}
