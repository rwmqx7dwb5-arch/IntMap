/* ============================================================================
 *  IntMap · Atlas — THE KNOWLEDGE LAYER ON THE READER'S ACCOUNT   (atlas-knowledge)            js/atlas-knowledge-sync.js
 * ----------------------------------------------------------------------------
 *  The claims live on the device (js/atlas-knowledge-store.js). When the reader chooses «my account» in Settings, the
 *  same claims are copied to `atlas_knowledge_claims` (supabase/migrations/20261125000000_atlas_knowledge.sql, owner-only
 *  through RLS) so every device they sign in on has them. The copy mirrors the notebook's (js/atlas-notebook.js
 *  syncNow): one row per claim keyed by (account, claim id), the whole claim in `payload`.
 *
 *  Claims merge by version. An explicit forget replaces the content with a deletion record that survives retries.
 *  A device-only clear removes its copies. Prior account-copy deletions also remain detectable by absence after
 *  a successful read of the whole account.
 *
 *  Pure apart from the `db` it is handed (the page's supabase client, or a fake in the node checks): no DOM, no clock
 *  of its own (`now` is passed).
 * ==========================================================================*/

const TABLE = 'atlas_knowledge_claims';
const PAGE = 500, BATCH = 50;
const ALL_ID = 'kn-forget-all';

/** Related edits must reach the account in the same upsert transaction. */
function* relatedBatches(claims) {
  const pending = new Map(claims.map((claim) => [claim.id, claim]));
  const peers = new Map(claims.map((claim) => [claim.id, new Set()]));
  for (const { id, supersedes, supersededBy, contradicts } of claims) {
    for (const other of [...supersedes, ...contradicts, supersededBy]) {
      if (!peers.has(other)) continue;
      peers.get(id).add(other);
      peers.get(other).add(id);
    }
  }
  let batch = [];
  for (const claim of claims) {
    if (!pending.delete(claim.id)) continue;
    const group = [claim];
    for (const member of group) {
      for (const other of peers.get(member.id)) {
        if (!pending.has(other)) continue;
        group.push(pending.get(other));
        pending.delete(other);
      }
    }
    if (batch.length && batch.length + group.length > BATCH) { yield batch; batch = []; }
    batch.push(...group);
  }
  if (batch.length) yield batch;
}

function rowFromClaim(userId, c) {
  const payload = JSON.parse(JSON.stringify(c)); delete payload.syncedAt;
  return {
    user_id: userId, id: c.id,
    created_at: new Date(c.at || c.updatedAt || Date.now()).toISOString(),
    updated_at: new Date(c.updatedAt || c.at || Date.now()).toISOString(),
    statement: String(c.statement || '').slice(0, 1000), payload,
  };
}
export function claimFromRow(r, now) {
  if (!r || !r.id || !r.payload || typeof r.payload !== 'object' || r.payload.deleted === true) return null;
  return Object.assign({}, r.payload, { id: String(r.id), updatedAt: Date.parse(r.updated_at) || r.payload.updatedAt || 0, at: Date.parse(r.created_at) || r.payload.at || 0, syncedAt: +now || Date.now() });
}

export function makeKnowledgeSync(deps) {
  const store = deps.store, account = deps.account;
  const mk = (ok, rest) => Object.assign({ ok }, rest || {});
  let operations = Promise.resolve();
  const serial = (fn) => {
    const run = operations.then(fn);
    operations = run.catch(() => {});
    return run;
  };

  async function readRemote(db, user) {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from(TABLE).select('id,created_at,updated_at,payload').eq('user_id', user.id).order('id').range(from, from + PAGE - 1);
      if (error) throw new Error(error.message || 'read failed');
      rows.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }
    return rows;
  }

  async function sendDeletion(db, user, entry) {
    const date = new Date(entry.deletedAt).toISOString();
    try {
      const { error } = entry.all
        ? await db.rpc('atlas_knowledge_forget_all', { p_before: date })
        : await db.from(TABLE).upsert([{ user_id: user.id, id: entry.id, created_at: date, updated_at: date,
          statement: 'Deleted', payload: { deleted: true } }], { onConflict: 'user_id,id' });
      if (error) return mk(false, { reason: 'delete-failed', message: error.message });
      await store.acknowledgeDeletion(entry);
      return mk(true);
    } catch (error) {
      return mk(false, { reason: 'delete-failed', message: String(error?.message || error) });
    }
  }
  async function retryDeletions(db, user, entries) {
    const failed = [];
    for (const entry of entries.filter(row => row.pending)) {
      const sent = await sendDeletion(db, user, entry);
      if (!sent.ok) failed.push({ ids: entry.all ? [] : [entry.id], ...sent });
    }
    return failed;
  }
  async function syncNow(now) {
    const { db, user } = account();
    if (!db || !user) return mk(false, { reason: 'signed-out' });
    const entries = await store.deletionLog(user.id);
    const failed = await retryDeletions(db, user, entries);
    let remote;
    try { remote = await readRemote(db, user); } catch (err) { return mk(false, { reason: 'read-failed', message: String((err && err.message) || err) }); }
    const erased = remote.filter(row => row.payload?.deleted === true).map(row => ({
      id: row.id, account: user.id, deletedAt: Date.parse(row.updated_at), all: row.id === ALL_ID, pending: false,
    })).filter(row => Number.isFinite(row.deletedAt));
    const blocked = new Set([...entries, ...erased].filter(row => !row.all).map(row => row.id));
    const cutoff = Math.max(0, ...[...entries, ...erased].filter(row => row.all).map(row => row.deletedAt));
    const eligible = remote.filter(row => !blocked.has(row.id) && !row.payload?.deleted && Date.parse(row.created_at) > cutoff);
    const byId = new Map(eligible.map((r) => [r.id, r]));
    const local = await store.list();
    let removed = 0, pushed = 0;
    for (const entry of erased) {
      if (entries.some(row => row.all === entry.all && (row.all || row.id === entry.id) && row.deletedAt >= entry.deletedAt)) continue;
      removed += await store.recordDeletion(entry);
    }
    /* removed elsewhere: synced once, no longer on the account */
    for (const c of local) if (c.syncedAt && !byId.has(c.id)) { if (await store.forget(c.id)) removed++; }
    /* newer on the account: adopt */
    const pulled = await store.adoptMany(eligible.map((row) => claimFromRow(row, now)).filter(Boolean), user.id);
    /* newer here, or never sent: push */
    const after = await store.list();
    const stale = after.filter((c) => !blocked.has(c.id) && c.at > cutoff
      && (!c.syncedAt || (byId.has(c.id) && c.updatedAt > (Date.parse(byId.get(c.id).updated_at) || 0))));
    for (const part of relatedBatches(stale)) {
      const { error } = await db.from(TABLE).upsert(part.map((c) => rowFromClaim(user.id, c)), { onConflict: 'user_id,id' });
      if (error) { failed.push({ ids: part.map((c) => c.id), message: error.message || 'write failed' }); continue; }
      await store.markSynced(part.map((c) => c.id), +now || Date.now()); pushed += part.length;
    }
    return mk(failed.length === 0, { pulled, pushed, removed, failed: failed.length ? failed : undefined, reason: failed.length ? 'write-failed' : undefined });
  }

  /** Commit the user's intent before contacting the account. */
  async function forgetRemote(id, { all = false, now = Date.now() } = {}) {
    const { db, user } = account();
    if (!user) return mk(false, { reason: 'signed-out' });
    const entry = { id: all ? '@forget-all:' + user.id : String(id), account: user.id, deletedAt: now, all, pending: true };
    const removed = await store.recordDeletion(entry);
    const result = db ? await sendDeletion(db, user, entry) : mk(false, { reason: 'offline' });
    return { ...result, removed, pending: !result.ok };
  }
  /** every row of this reader's on the account; the device keeps its own claims (and forgets that they were synced) */
  async function deleteAccountCopy() {
    const { db, user } = account(); if (!db || !user) return mk(false, { reason: 'signed-out' });
    const { error } = await db.from(TABLE).delete().eq('user_id', user.id);
    if (error) return mk(false, { reason: 'delete-failed', message: error.message });
    await store.markSynced((await store.list()).filter((c) => c.syncedAt).map((c) => c.id), 0);
    return mk(true);
  }
  return { syncNow: now => serial(() => syncNow(now)),
    retryDeletions: () => serial(async () => {
      const { db, user } = account();
      return db && user ? retryDeletions(db, user, await store.deletionLog(user.id)) : [];
    }),
    forgetRemote: (id, options) => serial(() => forgetRemote(id, options)),
    deleteAccountCopy: () => serial(deleteAccountCopy) };
}
