-- ============================================================================
--  pgTAP · 00 structure — the migration + seed produced the expected schema.
--  Runs as the superuser test role (no RLS role switching here).
--  Executed by `supabase test db` (see docs/DATABASE.md).
-- ============================================================================
begin;
select plan(168);  -- (gis-result-handoff) +2: atlas_job_artifacts joins both lists   -- (atlas-verify-metrics) +2: atlas_turn_metrics joins both lists    -- (atlas-unbounded-turns) +2: ai_spend_day joins both lists    -- (browser-session+table check) +4: web_session_journal joins both lists    -- (world-graph-identity) +2: world_graph_changes joins both lists    -- (mcp-server) +4: mcp_api_keys and mcp_server_state join both lists    -- (world-graph-ingest) +2: world_graph_ingest_runs joins both lists   -- (evidence-graph) +2: evidence_graph_nodes joins both lists   -- (atlas-knowledge) +2: atlas_knowledge_claims joins both lists   -- (overture-maps) +2: world_graph_id_history joins both lists   -- (atlas-durable-jobs) +8: atlas_jobs_control, atlas_jobs, atlas_job_tasks and atlas_job_events join both lists   -- (world-graph) +6: world_graph_nodes, world_graph_edges and world_graph_claims join both lists   -- (delegation-journal) +2: ai_delegation_journal joins both lists   -- (atlas-delegation) +2: ai_turn_spend joins both lists   -- (community-maps) +8: collection_copies, community_map_reports, community_map_holds and community_map_subjects join both lists   -- (wave4-education) +4: class_sets and class_set_answers join both lists   -- (watch-account-product) +2: quest_daily_results joins both lists   -- (monitors-retire) −16: the five area-monitor tables leave both lists (−10) and their six key/function assertions go (−6)   -- (community-next) +2: map_corrections joins both lists   -- (watch-places) +2: place_watches joins both lists   -- (collection-workspace) +4: saved_views and collection_shares join both lists   -- (sales-channels) +4: org_inquiries and supporters join both lists   -- (atlas-os) +2: atlas_notebook_entries joins both lists   -- (news-intelligence) +2: news_event_entities joins both lists   -- (account-data-center / my-places) +4: account_data_catalog and saved_places join both lists
                   -- (anonymous-usage-counts) +2: usage_counts joins both lists   -- (atlas-stream-replay) +2: ai_turn_answers joins both lists
                   -- (atlas-semantic-search) +2: atlas_capability_vectors joins both lists   -- (client-error-log) +2: client_errors joins both lists
                   -- (#R801) +2 tables in both lists, +2 has_function   -- (#R334) +16: the eight Event tables join the has_table list and the RLS list
                   -- (#R351) +2: news_ingest_runs joins both lists too. A table missing from the
                   -- list cannot fail the list (#R280) — that is why the count moves with the table.
                   -- (#R386) +6: news_event_admin_actions joins BOTH lists (+2), and the four operator
                   -- RPCs the admin console calls get an existence assertion each (+4) — a console
                   -- button wired to a function that is not deployed is the silent hole again.
                   -- ⚠ CI counted this for me: 「planned 80 but ran 82」. 一覧を 1 つ伸ばすと
                   --   assertion は 2 つ増える（表の存在と RLS の 2 リストに入るから）。
                   -- (#R491) +2: ai_gloss_usage joins both lists — the term-gloss lane's own
                   -- daily counter, separate from ai_usage so a lookup never spends a question.
                   -- (#R507) +2: profiles_public joins both lists. It used to be a VIEW, so it was
                   -- in neither — and a view has no RLS to assert. Now that the public projection is
                   -- a real table it must satisfy exactly the same two claims as every other table.

-- 1) Every expected table exists in public.
select has_table('public', t, 'table ' || t || ' exists')
from unnest(array[
  'profiles','ai_usage','user_prefs','favorites','donations','feedback',
  'bug_reports','community_posts','community_comments','community_votes',
  'community_comment_votes','community_reports','geo_pins','dashboard_cards',
  'current_news',
  -- (#R318) the AI TURN ledger: one row per (account, turn). The first call of a turn charges
  -- ai_usage and the rest are free, so a single question no longer costs three uses.
  'ai_turns',
  -- (atlas-delegation) what one turn family (a reader turn and its workers) reserved and spent, in micro-dollars
  'ai_turn_spend',
  'atlas_request_spend',
  -- (atlas-unbounded-turns) what one account reserved and spent with the AI provider on one day, in micro-dollars
  'ai_spend_day',
  -- (delegation-journal) one row per worker call and per Atlas root turn, kept 30 days
  'ai_delegation_journal',
  'atlas_turn_metrics',   -- (atlas-verify-metrics) one row per finished Atlas answer: counts and milliseconds, no text
  -- (browser-session) one row per step Atlas takes in an operated browser session, kept 30 days
  'web_session_journal',
  -- (world-graph) the persistent real-world objects, their typed dated ties and their claims
  'mcp_api_keys','mcp_server_state','connections','connection_credentials','connection_ledger','world_graph_nodes','world_graph_edges','world_graph_claims','world_graph_ingest_runs','world_graph_id_history','world_graph_changes',
  -- (atlas-durable-jobs) long research that outlives the tab
  'atlas_jobs_control','atlas_jobs','atlas_job_tasks','atlas_job_events','atlas_job_artifacts',
  -- (#R491) the TERM-GLOSS lane's counter. Its own table rather than a column on ai_usage, so the
  -- two budgets cannot block each other in either direction (Architecture.md §5).
  'ai_gloss_usage','relay_rate_buckets',
  -- (#R280) A table missing from the list cannot fail the list: the ONE assertion that says "RLS is
  -- on for every table we have" once measured 19 of the 20 that existed. (The area-monitor tables
  -- that taught that were later retired, 20261004150000_retire_area_monitors.sql.)
  -- (#R334) the Event tables. The map's subject becomes the EVENT rather than the article;
  -- current_news is untouched above, still serving article mode.
  'news_sources','news_source_feeds','news_articles','news_events','news_event_articles',
  -- (#R351) …and the ingest telemetry beside them (docs/NEWS-EVENTS.md §13). Operational
  -- rather than public: admin reads it, service_role writes it.
  'news_cluster_decisions','news_event_i18n','saved_news_events','news_ingest_runs',
  -- (#R386) the operator's audit trail (docs/NEWS-EVENTS.md §11). Admin reads it, service_role
  -- writes it, and every Merge / Split / Reassign / override writes one row with the material
  -- needed to undo it. ⚠ NO FK to auth.users on actor — see the migration's note.
  'news_event_admin_actions',
  -- (#R507) the public author card. Until now this name was a SECURITY DEFINER view, which read
  -- profiles with the owner's rights and bypassed its RLS; it is a table holding only the four
  -- public columns, so there is no bypass left for a future column to inherit.
  'profiles_public',
  -- (#R650) the case and death counts read out of each WHO Disease Outbreak News item. Public
  -- read (it is WHO's own published number), service_role write.
  'who_don_extracts',
  -- (client-error-log) the errors readers' browsers hit, one row per fingerprint. Admin reads it, the
  -- client-errors Edge Function writes it through a SECURITY DEFINER RPC.
  'client_errors',
  -- (atlas-semantic-search) the capability vectors behind Atlas's semantic search. No policy at all: service_role
  -- reads and writes it through three SECURITY DEFINER functions (supabase/tests/10_…).
  'atlas_capability_vectors',
  -- (atlas-stream-replay) the answer of one keyed Atlas request, held until its turn key expires so
  -- a retry after a broken stream receives it instead of computing it again (supabase/tests/15_…).
  'ai_turn_answers',
  -- (anonymous-usage-counts) the anonymous usage counters, (day, metric, dimension) -> count. Admin reads it, the
  -- usage-count Edge Function writes it through a SECURITY DEFINER RPC.
  'usage_counts',
  -- (sales-channels) organisations' enquiries (admin reads, the reader-reports Edge Function writes) and the
  -- supporters who asked to be named (everyone reads the listed rows, admins write).
  'org_inquiries','supporters',
  -- (atlas-os) the reader's Atlas investigation notebook on their account, written only when they turn sync
  -- on. Owner-only through RLS (supabase/tests/22_…).
  'atlas_notebook_entries','evidence_graph_nodes',
  -- (atlas-knowledge) the claims Atlas kept from the reader's investigations, on their account, written only when they
  -- choose «my account» in Settings. Owner-only through RLS (supabase/tests/53_…).
  'atlas_knowledge_claims',
  -- (news-intelligence) which company an event names — written by news-ingest's entities stage, read by everybody.
  'news_event_entities',
  'news_event_history',
  -- (account-data-center) one sentence per account-owned table — what it is, why, how long, who wrote it.
  -- Readable by everyone, written only by migrations (supabase/tests/23_…).
  'account_data_catalog',
  -- (my-places) an account's saved places, on every device. Inserted only through save_place();
  -- the owner reads, edits and deletes their own rows (supabase/tests/23_…).
  'saved_places',
  -- (community-next) a reader's map correction. Admin reads and answers; the reader-reports Edge Function writes it;
  -- the sender reads the answer through SECURITY DEFINER functions (supabase/tests/28_map_corrections_test.sql).
  'map_corrections',
  -- (watch-places) which saved places the reader watches, the thresholds and what they have seen.
  -- Owner-only through RLS; the place must be the caller's (supabase/tests/26_place_watches_test.sql).
  'place_watches',
  -- (collection-workspace) an account's saved maps (inserted only through save_view()) and the collections it chose
  -- to publish read-only (inserted only through publish_collection(); read by the public only through
  -- shared_collection(token)) (supabase/tests/24_collection_workspace_test.sql).
  'saved_views',
  'collection_shares',
  -- (watch-account-product) the reader's result on each day's learn quest, so the streak follows them.
  -- Owner-only through RLS; insert-only (supabase/tests/30_quest_daily_test.sql).
  'quest_daily_results',
  -- (community-maps) who kept a copy of which published collection (written only by copy_shared_collection()) and the
  -- reports on collections listed in Community maps (written only by report_community_map(); the reporter and an
  -- administrator read them), on what they are about (community_map_subjects — read by the functions only) and an
  -- administrator's holds (supabase/tests/38_community_maps_test.sql).
  'collection_copies','community_map_reports','community_map_holds','community_map_subjects',
  -- (wave4-education) a teacher's class sets, and the students' hand-ins under them (written only through
  -- class_set_submit(code); read and deleted only by the set's owner) (supabase/tests/39_class_quest_test.sql).
  'class_sets',
  'class_set_answers'
]) as t;                                                    -- 52 assertions

-- 2) RLS is ENABLED on every one of them (fail-closed: a table with RLS off fails).
select ok(
  (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass),
  'RLS enabled on ' || t
)
from unnest(array[
  'profiles','ai_usage','user_prefs','favorites','donations','feedback',
  'bug_reports','community_posts','community_comments','community_votes',
  'community_comment_votes','community_reports','geo_pins','dashboard_cards',
  'current_news','ai_turns','ai_turn_spend','atlas_request_spend','ai_spend_day','ai_delegation_journal','atlas_turn_metrics','web_session_journal','mcp_api_keys','mcp_server_state','connections','connection_credentials','connection_ledger','world_graph_nodes','world_graph_edges','world_graph_claims','world_graph_ingest_runs','atlas_jobs_control','atlas_jobs','atlas_job_tasks','atlas_job_events','atlas_job_artifacts','world_graph_id_history','world_graph_changes','ai_gloss_usage','relay_rate_buckets',
  'news_sources','news_source_feeds','news_articles','news_events','news_event_articles',
  -- (#R351) …and the ingest telemetry beside them (docs/NEWS-EVENTS.md §13). Operational
  -- rather than public: admin reads it, service_role writes it.
  'news_cluster_decisions','news_event_i18n','saved_news_events','news_ingest_runs',
  'news_event_admin_actions',
  'profiles_public',                                        -- (#R507) see the note above
  'who_don_extracts',                                       -- (#R650) see the note above
  'client_errors',                                           -- (client-error-log) see the note above
  'atlas_capability_vectors',                               -- (atlas-semantic-search) see the note above
  'ai_turn_answers',                                         -- (atlas-stream-replay) see the note above
  'usage_counts',                                           -- (anonymous-usage-counts) see the note above
  'org_inquiries','supporters',                              -- (sales-channels) see the note above
  'atlas_notebook_entries','evidence_graph_nodes',          -- (atlas-os · evidence-graph) see the note above
  'atlas_knowledge_claims',                                  -- (atlas-knowledge) see the note above
  'news_event_entities',                                     -- (news-intelligence) see the note above
  'news_event_history',                                      -- (news-event-history) see the note above
  'account_data_catalog',                                   -- (account-data-center) see the note above
  'saved_places',                                           -- (my-places) see the note above
  'map_corrections',                                         -- (community-next) see the note above
  'place_watches',                                           -- (watch-places) see the note above
  'saved_views','collection_shares',                        -- (collection-workspace) see the note above
  'quest_daily_results',                                     -- (watch-account-product) see the note above
  'collection_copies','community_map_reports',               -- (community-maps) see the note above
  'community_map_holds','community_map_subjects',
  'class_sets','class_set_answers'                           -- (wave4-education) see the note above
]) as t;                                                    -- 52 assertions

-- (#R386) 2b) The operator RPCs exist. The admin console has buttons wired to these four names;
--   a button that calls a function which is not there fails at the moment an operator needs it.
select has_function('public', 'news_event_merge',       'news_event_merge() exists');
select has_function('public', 'news_event_reassign',    'news_event_reassign() exists');
select has_function('public', 'news_event_update_meta', 'news_event_update_meta() exists');
select has_function('public', 'news_event_undo',        'news_event_undo() exists');

-- 3) Keys / relationships that the app depends on.
select has_pk('public', 'profiles', 'profiles has a primary key');
select col_is_pk('public', 'ai_usage', array['user_id','usage_date'], 'ai_usage PK is (user_id,usage_date)');
select fk_ok('public','community_comments','post_id','public','community_posts','id',
             'community_comments.post_id → community_posts.id');

-- 4) The public profile projection does NOT leak sensitive columns — and (#R507) it is no longer
--    a VIEW. A view here had no security_invoker, so it read profiles with the owner's rights and
--    bypassed that table's RLS; `has_view` passing was compatible with the defect.
select hasnt_view('public', 'profiles_public', 'profiles_public is NOT a view (no RLS bypass to inherit)');
select hasnt_column('public', 'profiles_public', 'email', 'profiles_public does NOT expose email');
select hasnt_column('public', 'profiles_public', 'is_admin', 'profiles_public does NOT expose is_admin');

-- 5) Core functions exist.
select has_function('public','is_admin', 'is_admin() exists');
select has_function('public','increment_ai_usage', array['uuid','integer'], 'increment_ai_usage(uuid,int) exists');
select has_function('public','consume_ai_turn', array['uuid','integer','text','integer','integer'], 'consume_ai_turn(...) exists');   -- (#R318)
select has_function('public','refund_ai_turn', array['uuid','text','uuid'], 'refund_ai_turn(uuid,text,uuid) exists');   -- (security-review-nov: the generation)
select has_function('public','settle_ai_turn', array['uuid','text','uuid'], 'settle_ai_turn(uuid,text,uuid) exists');   -- (#R801)
select has_function('public','relay_take', array['text','text','integer','numeric','integer'], 'relay_take(...) exists');   -- (#R801)

reset role;
select * from finish();
rollback;
