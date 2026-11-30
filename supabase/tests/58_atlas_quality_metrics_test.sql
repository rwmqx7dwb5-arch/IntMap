-- Atlas request quality: witnessed display, all-attempt cost, and the latest evidenced outcome.
begin;
select no_plan();
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated","aal":"aal2"}', true);

-- Two complete declarations, one evidenced goal, and an earlier failed attempt outside the cohort window.
select is(public.log_atlas_turn_metrics('map-confirmed', '{
  "task_key":"confirmed-map", "completion":"complete", "goal_outcome":"met", "goal_evidence_count":1,
  "first_useful_ms":200, "useful_shown":true, "map_outcome":"visible", "refetched_resources":null,
  "model_calls":1, "provider_call_ids":["map-confirmed"]
}'), true, 'the writer records a witnessed map');
select is(public.log_atlas_turn_metrics('map-hidden', '{
  "task_key":"unchecked-map", "completion":"unobserved", "goal_outcome":"unobserved",
  "first_useful_ms":null, "useful_shown":true, "map_outcome":"not_visible", "refetched_resources":null,
  "model_calls":1, "provider_call_ids":["map-hidden"]
}'), true, 'the writer accepts a turn with unobserved completion');
select is((select row(metrics_version, completion, useful_shown, map_outcome)::text
  from public.atlas_turn_metrics where turn_key = 'map-hidden'),
  '(5,unobserved,f,not_visible)', 'v5 preserves unobserved completion and derives useful_shown from the observed time');
select is(public.log_atlas_turn_metrics('map-retried', '{
  "task_key":"unchecked-map", "completion":"complete", "goal_outcome":"met", "goal_evidence_count":0,
  "first_useful_ms":500, "map_outcome":"visible", "observed_fetches":4, "repeated_fetches":3, "refetched_resources":2,
  "model_calls":1, "provider_call_ids":["map-retried"]
}'), true, 'a visible map can be observed before its requested outcome is verified');
insert into public.ai_delegation_journal (user_id, request_key, root_key, task, outcome, cost_micros, cost_complete, call_id, created_at) values
  (auth.uid(), 'confirmed-map', 'map-confirmed', 'atlas_turn', 'ok', 1000000, true, 'map-confirmed', now() - interval '2 hours'),
  (auth.uid(), 'unchecked-map', 'map-hidden', 'atlas_turn', 'failed', 1000000, true, 'map-hidden', now() - interval '2 days'),
  (auth.uid(), 'unchecked-map', 'map-retried', 'atlas_turn', 'ok', 1000000, true, 'map-retried', now() - interval '1 hour');
update public.atlas_turn_metrics set created_at = now() - interval '2 days' where turn_key = 'map-hidden';

select is(public.atlas_request_accounting('unchecked-map')#>'{observations}',
  '{"observed_attempts":1,"observed_fetches":4,"repeated_fetches":3,"observed_model_calls":2,
    "goal_outcome":"unobserved","map_outcome":"visible","refetched_resources":2,"refetch_observed_attempts":1}'::jsonb,
  'the owner sees a cross-attempt refetch distinct from repeated reads and keeps a goal without evidence unobserved');

create temporary table atlas_quality_overview as
  select public.atlas_metrics_overview(now() - interval '1 day', now()) as report;
select is((select (report#>>'{cost,per_success_micros}')::numeric from atlas_quality_overview),
  1500000::numeric, 'three dollars of attempts over two declared-complete requests');
select is((select (report#>>'{cost,per_confirmed_micros}')::numeric from atlas_quality_overview),
  3000000::numeric, 'all attempt costs over the one request with positively confirmed evidence');
select is((select (report#>>'{cost,unobserved_observed_cost_micros}')::numeric from atlas_quality_overview),
  2000000::numeric, 'an unobserved outcome retains the spend of all of its attempts');
select is((select (report#>>'{cost,unobserved_rate}')::numeric from atlas_quality_overview),
  0.5::numeric, 'the unobserved share uses all requests in the cost cohort');
select is((select (report#>>'{cost,first_map_confirmed_rate}')::numeric from atlas_quality_overview),
  0.5::numeric, 'the earlier failed map is the known first attempt even though it predates the cohort');
select is((select (report#>>'{cost,per_confirmed_map_micros}')::numeric from atlas_quality_overview),
  3000000::numeric, 'the map-specific ratio includes failed and unchecked map work');
select is((select (report#>>'{turns,first_useful_ms_p50}')::integer from atlas_quality_overview),
  350, 'only observed display times in the requested window reach the percentile');

-- Old rows can carry an alleged display time and a declaration, but they have no goal or visibility evidence.
select is(public.log_atlas_turn_metrics('legacy-data-read', '{
  "completion":"complete","first_useful_ms":25,"useful_shown":true,"pending_delegation":false,"cost_micros":40
}'), true, 'the old writer remains compatible');
update atlas_quality_overview set report = public.atlas_metrics_overview(now() - interval '1 day', now());
select is((select (report#>>'{turns,first_useful_ms_p50}')::integer from atlas_quality_overview),
  350, 'a legacy tool-based display time does not skew v5 timing');
select is((select (report#>>'{turns,legacy_first_useful_ms_p50}')::integer from atlas_quality_overview),
  25, 'legacy timing remains available independently');
select is((select report#>'{cost,per_confirmed_micros}' from atlas_quality_overview),
  'null'::jsonb, 'incomplete pricing leaves the exact confirmed cost unknown');
select is((select (report#>>'{cost,per_confirmed_observed_micros}')::numeric from atlas_quality_overview),
  3000040::numeric, 'the confirmed cost floor includes the untraced spend');
select is((select (report#>>'{cost,per_confirmed_map_micros}')::numeric from atlas_quality_overview),
  3000000::numeric, 'unpriced work outside the known map cohort does not change the map-specific ratio');

insert into public.ai_delegation_journal (user_id, request_key, root_key, task, outcome, cost_micros, cost_complete, call_id) values
  (auth.uid(), 'confirmed-map', 'tab-closed-after-map', 'atlas_turn', 'ok', 9, true, 'tab-closed-after-map');
update atlas_quality_overview set report = public.atlas_metrics_overview(now() - interval '1 day', now());
select is((select (report#>>'{cost,confirmed_tasks}')::integer from atlas_quality_overview),
  0, 'a newer server-only attempt leaves the final request outcome unobserved');
select is((select (report#>>'{cost,unobserved_observed_cost_micros}')::numeric from atlas_quality_overview),
  3000049::numeric, 'the closed tab adds cost to the unobserved cohort');
select is(public.atlas_request_accounting('confirmed-map')#>>'{observations,goal_outcome}',
  'unobserved', 'the owner and aggregate agree on the latest attempt');

select is(public.note_atlas_map_request('map-unstarted', 'map-unstarted', true), true,
  'intent is recordable without a rendered map or an observed provider call');
select is(public.atlas_request_accounting('map-unstarted')->'map_request',
  '{"at_acceptance":true,"latest":true,"completion_observed":false}'::jsonb,
  'while the tab is still working or has closed there is an intake record and no observed completion');
select is(public.note_atlas_map_request('map-no-longer-required', 'map-no-longer-required', true), true,
  'intake may be ahead of completion');
select is(public.log_atlas_turn_metrics('map-no-longer-required', '{
  "completion":"complete", "goal_outcome":"met", "goal_evidence_count":1,
  "map_requested_at_acceptance":true, "map_requested":false,
  "map_outcome":"visible", "refetched_resources":null
}'), true, 'the later requirement and display remain separate even when they disagree');
select is(public.log_atlas_turn_metrics('optional-map-visible', '{
  "completion":"complete", "goal_outcome":"met", "goal_evidence_count":1,
  "map_requested_at_acceptance":false, "map_requested":false,
  "map_outcome":"visible", "refetched_resources":null
}'), true, 'an optional visual can be observed without labelling the request a map task');
select is(public.atlas_request_accounting('map-no-longer-required')->'map_request',
  '{"at_acceptance":true,"latest":false,"completion_observed":true}'::jsonb,
  'completion replaces the provisional row and preserves the changed requirements');
select is(public.note_atlas_map_request('optional-map-visible', 'optional-map-visible', false), true,
  'late intake is harmless');
select is((select count(*) from public.atlas_turn_metrics where turn_key = 'optional-map-visible'), 1::bigint,
  'the intake and completion calls are idempotent for the same turn');

insert into public.ai_delegation_journal
  (user_id, request_key, root_key, child_key, task, outcome, cost_micros, cost_complete, call_id)
values
  (auth.uid(), 'map-unstarted', 'map-unstarted', null, 'atlas_turn', 'ok', 100, true, 'request-map-parent'),
  (auth.uid(), 'map-unstarted', 'map-unstarted', 'child', 'atlas_delegate', 'failed', 250, false, 'request-map-child');
select is(public.atlas_request_accounting('map-unstarted')->'cost_split',
  '{"parent_journal_micros":100,"child_journal_micros":250,"uncertain_journal_calls":1,"durable_job_micros":null}'::jsonb,
  'the owner receives separate observed parent and child subtotals and unknown pricing');

update atlas_quality_overview set report = public.atlas_metrics_overview(now() - interval '1 day', now());
select is((select (report#>>'{cost,map_tasks}')::integer from atlas_quality_overview), 4,
  'earlier and unstarted map requirements remain in the map cohort and an optional visible map stays outside it');
select is((select (report#>>'{cost,first_map_attempts_eligible}')::integer from atlas_quality_overview), 4,
  'the first-attempt denominator includes requested maps with no screen observation');
select is((select (report#>>'{cost,confirmed_map_tasks}')::integer from atlas_quality_overview), 0,
  'a visible map cannot confirm a revised non-map request');
select * from finish();
rollback;
