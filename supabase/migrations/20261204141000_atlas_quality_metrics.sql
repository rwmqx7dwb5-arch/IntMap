-- V5 distinguishes display observations from capability success and keeps unobserved completion intact.
alter table public.atlas_turn_metrics
  drop constraint atlas_turn_metrics_completion_check,
  add constraint atlas_turn_metrics_completion_check check (completion in ('complete', 'partial', 'none', 'unobserved')),
  add column map_outcome text check (map_outcome in ('visible', 'not_visible', 'unobserved')),
  add column refetched_resources integer check (refetched_resources is null or
    (observed_fetches is not null and refetched_resources between 0 and observed_fetches));
comment on column public.atlas_turn_metrics.metrics_version is '1: original. 2: visible results and sources. 3: submission time and reconciled model calls. 4: observed resource requests and evidence-based goal outcome. 5: witnessed display and cross-attempt resource refetch counts.';
comment on column public.atlas_turn_metrics.map_outcome is 'Final visibility of the turn''s target-bearing map, when a map is requested or drawn. NULL means no map measurement applies or the client predates this metric.';
comment on column public.atlas_turn_metrics.refetched_resources is 'Distinct attributed resource identities already fetched in an earlier attempt at the same request. NULL means no observed continuation baseline.';

create or replace function public.log_atlas_turn_metrics(p_turn text, p_row jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r jsonb := coalesce(p_row, '{}'::jsonb);
  v_display_metrics boolean := r ?& array['map_outcome', 'refetched_resources'];
begin
  if v_user is null or coalesce(btrim(p_turn), '') = '' then return false; end if;
  insert into public.atlas_turn_metrics
    (user_id, turn_key, total_ms, first_useful_ms, model_calls, model_ms, tool_ms, cost_micros, cost_known, delegated_cost_micros, delegated_tasks,
     completion, stopped, ops_asked, ops_executed, ops_reused, ops_rejected, ops_unknown_tool, claims_total, claims_grounded,
     verify_program, verify_model, verify_unchecked, critical_tool, critical_ms,
     metrics_version, useful_shown, claims_cited, claims_evidenced, claims_backing, task_key, evidence_arrived_ms, evidence_used_ms, pending_delegation, provider_call_ids, delegated_model_tasks,
     observed_fetches, repeated_fetches, goal_outcome, goal_evidence_count, map_outcome, refetched_resources)
  values
    (v_user, left(btrim(p_turn), 120),
     least(greatest(coalesce((r->>'total_ms')::numeric, 0), 0), 86400000)::integer,
     case when r->>'first_useful_ms' is null then null else least(greatest((r->>'first_useful_ms')::numeric, 0), 86400000)::integer end,
     least(greatest(coalesce((r->>'model_calls')::numeric, 0), 0), 100000)::integer,
     least(greatest(coalesce((r->>'model_ms')::numeric, 0), 0), 86400000)::integer,
     least(greatest(coalesce((r->>'tool_ms')::numeric, 0), 0), 86400000)::integer,
     least(greatest(coalesce((r->>'cost_micros')::numeric, 0), 0), 100000000000)::bigint,
     coalesce((r->>'cost_known')::boolean, false),
     least(greatest(coalesce((r->>'delegated_cost_micros')::numeric, 0), 0), 100000000000)::bigint,
     least(greatest(coalesce((r->>'delegated_tasks')::numeric, 0), 0), 100000)::integer,
     case when r->>'completion' in ('complete', 'partial', 'unobserved') then r->>'completion' else 'none' end,
     left(coalesce(r->>'stopped', ''), 40),
     least(greatest(coalesce((r->>'ops_asked')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_executed')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_reused')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_rejected')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'ops_unknown_tool')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_total')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_grounded')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'verify_program')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'verify_model')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'verify_unchecked')::numeric, 0), 0), 1000000)::integer,
     left(coalesce(r->>'critical_tool', ''), 80),
     least(greatest(coalesce((r->>'critical_ms')::numeric, 0), 0), 86400000)::integer,
     case when v_display_metrics then 5
          when r ? 'goal_outcome' then 4 when r ? 'pending_delegation' then 3 when r ? 'useful_shown' then 2 else 1 end,
     case when v_display_metrics then r->>'first_useful_ms' is not null
          else coalesce((r->>'useful_shown')::boolean, false) end,
     least(greatest(coalesce((r->>'claims_cited')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_evidenced')::numeric, 0), 0), 1000000)::integer,
     least(greatest(coalesce((r->>'claims_backing')::numeric, 0), 0), 1000000)::integer,
     nullif(left(btrim(coalesce(r->>'task_key', '')), 120), ''),
     case when r->>'evidence_arrived_ms' is null then null else least(greatest((r->>'evidence_arrived_ms')::numeric, 0), 86400000)::integer end,
     case when r->>'evidence_used_ms' is null then null else least(greatest((r->>'evidence_used_ms')::numeric, 0), 86400000)::integer end,
     coalesce((r->>'pending_delegation')::boolean, false),
     array(select distinct id from jsonb_array_elements_text(coalesce(r->'provider_call_ids', '[]'::jsonb)) as call_ids(id)
            where id ~ '^[a-zA-Z0-9-]{1,80}$' limit 1000),
     least(greatest(coalesce((r->>'delegated_model_tasks')::numeric, 0), 0), 100000)::integer,
     (r->>'observed_fetches')::integer, (r->>'repeated_fetches')::integer,
     case when r->>'goal_outcome' in ('met', 'unmet', 'unobserved') then r->>'goal_outcome' end,
     (r->>'goal_evidence_count')::integer,
     case when v_display_metrics and r->>'map_outcome' in ('visible', 'not_visible', 'unobserved') then r->>'map_outcome' end,
     case when v_display_metrics then (r->>'refetched_resources')::integer end)
  on conflict (user_id, turn_key) do nothing;
  return true;
exception when others then
  return false;   -- best-effort: a record that cannot be written is never a failed answer
end;
$$;

-- Derive ordering and goal evidence once for the owner and the cross-account report.
-- A root that only sent provider requests still occupies its place among the attempts.
create function public.atlas_request_attempt_observations(p_user uuid, p_request text)
returns table(turn_key text, started_at timestamptz, metrics public.atlas_turn_metrics, goal text, root_calls bigint, child_calls bigint)
language sql stable set search_path = '' as $$
  select r.turn_key, coalesce(j.started_at, m.created_at), m,
         case when m.goal_outcome = 'met' and m.goal_evidence_count > 0 then 'met'
              when m.goal_outcome = 'unmet' then 'unmet' else 'unobserved' end,
         j.root_calls, j.child_calls
    from public.atlas_request_roots(p_user, p_request) r
    left join public.atlas_turn_metrics m on m.user_id = p_user and m.turn_key = r.turn_key
    left join lateral (
      select min(j.created_at) as started_at,
             count(*) filter (where j.child_key is null) as root_calls,
             count(*) filter (where j.child_key is not null) as child_calls
        from public.ai_delegation_journal j
       where j.user_id = p_user and j.root_key = r.turn_key
    ) j on true;
$$;
revoke execute on function public.atlas_request_attempt_observations(uuid,text) from public, anon, authenticated;

create or replace function public.atlas_request_accounting(p_request text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with attempts as (
    select * from public.atlas_request_attempt_observations(auth.uid(), p_request)
  ), latest as (
    select goal, (metrics).map_outcome
      from attempts order by started_at desc, (metrics).id desc nulls first, turn_key desc limit 1
  ), observations as (
    select count(*) filter (where (metrics).observed_fetches is not null) as observed_attempts,
           sum((metrics).observed_fetches) as fetches, sum((metrics).repeated_fetches) as repeats,
           sum(greatest(coalesce((metrics).model_calls, 0), root_calls) + child_calls) as observed_model_calls,
           bool_or((metrics).metrics_version >= 4) as has_metrics,
           bool_or((metrics).metrics_version >= 5) as has_display_metrics,
           sum((metrics).refetched_resources) as refetches,
           count(*) filter (where (metrics).refetched_resources is not null) as refetch_observed_attempts
      from attempts
  )
  select jsonb_build_object('cost_micros', c.cost, 'cost_known', c.traced, 'attempts', c.attempts, 'jobs', c.jobs)
       || case when o.has_metrics then jsonb_build_object('observations', jsonb_build_object(
          'observed_attempts', o.observed_attempts, 'observed_fetches', o.fetches, 'repeated_fetches', o.repeats,
          'observed_model_calls', o.observed_model_calls, 'goal_outcome', (select goal from latest))
          || case when o.has_display_metrics then jsonb_build_object(
             'map_outcome', (select map_outcome from latest),
             'refetched_resources', o.refetches, 'refetch_observed_attempts', o.refetch_observed_attempts)
             else '{}'::jsonb end)
          else '{}'::jsonb end
    from public.atlas_request_cost(auth.uid(), p_request) c cross join observations o;
$$;

create or replace function public.atlas_metrics_overview(p_from timestamptz default null, p_to timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_to   timestamptz := coalesce(p_to, now());
  v_from timestamptz := greatest(coalesce(p_from, coalesce(p_to, now()) - interval '7 days'), coalesce(p_to, now()) - interval '90 days');
  v_out  jsonb;
  v_cost jsonb;
begin
  if not public.is_admin() then raise exception 'not authorised'; end if;
  -- Each request active in the window is one cohort member. Count its entire spend,
  -- including attempts before the window and durable jobs, once over its lifetime.
  with requests as (
    select distinct m.user_id, coalesce(m.task_key, m.turn_key) as request
      from public.atlas_turn_metrics m where m.created_at > v_from and m.created_at <= v_to
    union
    select distinct j.user_id, coalesce(m.task_key, j.request_key, j.root_key)
      from public.ai_delegation_journal j left join public.atlas_turn_metrics m
        on m.user_id = j.user_id and m.turn_key = j.root_key
     where j.created_at > v_from and j.created_at <= v_to
       and (j.request_key is not null or j.root_key ~ '^atlas-[0-9a-f-]{36}$')
    union
    select distinct j.user_id, j.request_key from public.atlas_jobs j
      where j.request_key is not null and j.updated_at > v_from and j.updated_at <= v_to
  ), costs as (
    select c.*, q.declared, coalesce(q.goal, 'unobserved') as goal, q.requested_map,
           q.first_map, q.first_goal, q.last_map
      from requests r cross join lateral public.atlas_request_cost(r.user_id, r.request) c
      left join lateral (
        select a.goal, (a.metrics).map_outcome as last_map,
               bool_or((a.metrics).completion = 'complete') over () as declared,
               bool_or((a.metrics).map_outcome is not null) over () as requested_map,
               first_value((a.metrics).map_outcome) over first_attempt as first_map,
               first_value(a.goal) over first_attempt as first_goal
          from public.atlas_request_attempt_observations(r.user_id, r.request) a
        window first_attempt as (order by a.started_at, (a.metrics).id nulls last, a.turn_key)
         order by a.started_at desc, (a.metrics).id desc nulls first, a.turn_key desc limit 1
      ) q on true
     where c.attempts + c.jobs > 0
  )
  select jsonb_build_object(
    'attempts', coalesce(sum(attempts), 0), 'jobs', coalesce(sum(jobs), 0),
    'tasks', count(*), 'successes', count(*) filter (where declared),
    'confirmed_tasks', count(*) filter (where goal = 'met'),
    'unmet_tasks', count(*) filter (where goal = 'unmet'),
    'unobserved_tasks', count(*) filter (where goal = 'unobserved'),
    'unobserved_rate', (count(*) filter (where goal = 'unobserved'))::numeric / nullif(count(*), 0),
    'unobserved_observed_cost_micros', coalesce(sum(cost) filter (where goal = 'unobserved'), 0),
    'all_attempts_cost_micros', coalesce(sum(cost), 0),
    'per_success_micros', case when bool_and(traced) then sum(cost)::numeric / nullif(count(*) filter (where declared), 0) end,
    'per_success_observed_micros', sum(cost)::numeric / nullif(count(*) filter (where declared), 0),
    'per_confirmed_micros', case when bool_and(traced) then sum(cost)::numeric / nullif(count(*) filter (where goal = 'met'), 0) end,
    'per_confirmed_observed_micros', sum(cost)::numeric / nullif(count(*) filter (where goal = 'met'), 0),
    'untraced_tasks', count(*) filter (where not traced),
    'traced_rate', (count(*) filter (where traced))::numeric / nullif(count(*), 0),
    'map_tasks', count(*) filter (where requested_map),
    'confirmed_map_tasks', count(*) filter (where last_map = 'visible' and goal = 'met'),
    'map_observed_cost_micros', coalesce(sum(cost) filter (where requested_map), 0),
    'map_traced_rate', (count(*) filter (where requested_map and traced))::numeric / nullif(count(*) filter (where requested_map), 0),
    'per_confirmed_map_micros', case when bool_and(traced) filter (where requested_map) then
      (sum(cost) filter (where requested_map))::numeric / nullif(count(*) filter (where last_map = 'visible' and goal = 'met'), 0) end,
    'per_confirmed_map_observed_micros', (sum(cost) filter (where requested_map))::numeric
      / nullif(count(*) filter (where last_map = 'visible' and goal = 'met'), 0),
    'first_map_attempts_eligible', count(*) filter (where first_map is not null),
    'first_map_attempts_unobserved', count(*) filter (where requested_map and (first_map is null or first_map = 'unobserved' or (first_map = 'visible' and first_goal = 'unobserved'))),
    'first_map_confirmed_tasks', count(*) filter (where first_map = 'visible' and first_goal = 'met'),
    'first_map_confirmed_rate', (count(*) filter (where first_map = 'visible' and first_goal = 'met'))::numeric
      / nullif(count(*) filter (where first_map is not null), 0))
    into v_cost from costs;

  select jsonb_build_object(
    'from', v_from, 'to', v_to,
    'turns', (
      select jsonb_build_object(
        'turns', count(*)::int,
        'total_ms_p50', round(percentile_cont(0.5) within group (order by m.total_ms) filter (where m.metrics_version >= 3))::int,
        'total_ms_p90', round(percentile_cont(0.9) within group (order by m.total_ms) filter (where m.metrics_version >= 3))::int,
        'first_useful_ms_p50', round(percentile_cont(0.5) within group (order by m.first_useful_ms) filter (where m.metrics_version >= 5 and m.useful_shown))::int,
        'first_useful_ms_p90', round(percentile_cont(0.9) within group (order by m.first_useful_ms) filter (where m.metrics_version >= 5 and m.useful_shown))::int,
        'legacy_first_useful_ms_p50', round(percentile_cont(0.5) within group (order by m.first_useful_ms) filter (where m.metrics_version between 3 and 4 and m.useful_shown))::int,
        'legacy_first_useful_ms_p90', round(percentile_cont(0.9) within group (order by m.first_useful_ms) filter (where m.metrics_version between 3 and 4 and m.useful_shown))::int,
        'display_measured_turns', count(*) filter (where m.metrics_version >= 5),
        'no_useful_turns', count(*) filter (where m.metrics_version >= 5 and not m.useful_shown),
        'no_useful_rate', (count(*) filter (where m.metrics_version >= 5 and not m.useful_shown))::numeric / nullif(count(*) filter (where m.metrics_version >= 5), 0),
        'legacy_no_useful_turns', count(*) filter (where m.metrics_version between 3 and 4 and not m.useful_shown),
        'legacy_no_useful_rate', (count(*) filter (where m.metrics_version between 3 and 4 and not m.useful_shown))::numeric / nullif(count(*) filter (where m.metrics_version between 3 and 4), 0),
        'completion_unobserved_turns', count(*) filter (where m.completion = 'unobserved'),
        'refetched_resources', sum(m.refetched_resources),
        'refetch_observed_turns', count(*) filter (where m.refetched_resources is not null),
        'evidence_to_use_ms_p50', round((percentile_cont(0.5) within group (order by m.evidence_used_ms - m.evidence_arrived_ms) filter (where m.evidence_used_ms is not null and m.evidence_arrived_ms is not null and m.evidence_used_ms >= m.evidence_arrived_ms)))::int,
        'completion_rate', (count(*) filter (where m.completion = 'complete'))::numeric / nullif(count(*), 0),
        'cost_per_turn_micros', (sum(c.cost) filter (where c.traced))::numeric / nullif(count(*) filter (where c.traced), 0),
        'capability_found_rate', (sum(m.ops_asked) - sum(m.ops_unknown_tool))::numeric / nullif(sum(m.ops_asked), 0),
        'duplicate_op_rate', sum(m.ops_reused)::numeric / nullif(sum(m.ops_asked), 0),
        'grounded_claim_rate', sum(m.claims_grounded)::numeric / nullif(sum(m.claims_total), 0),
        'cited_claim_rate', (sum(m.claims_cited) filter (where m.metrics_version >= 2))::numeric / nullif(sum(m.claims_total) filter (where m.metrics_version >= 2), 0),
        'evidenced_claim_rate', (sum(m.claims_evidenced) filter (where m.metrics_version >= 2))::numeric / nullif(sum(m.claims_total) filter (where m.metrics_version >= 2), 0),
        'backing_claim_rate', (sum(m.claims_backing) filter (where m.metrics_version >= 2))::numeric / nullif(sum(m.claims_total) filter (where m.metrics_version >= 2), 0),
        'program_verified_share', sum(m.verify_program)::numeric / nullif(sum(m.verify_program) + sum(m.verify_model), 0),
        'model_wait_share', (sum(m.model_ms) filter (where m.metrics_version >= 3))::numeric / nullif(sum(m.total_ms) filter (where m.metrics_version >= 3), 0),
        'model_calls_per_turn', avg(m.model_calls),
        'critical_tools', coalesce((
          select jsonb_agg(jsonb_build_object('tool', c.tool, 'ms', c.ms, 'turns', c.n) order by c.ms desc)
            from (select x.critical_tool as tool, sum(x.critical_ms)::bigint as ms, count(*)::int as n
                    from public.atlas_turn_metrics x
                   where x.created_at > v_from and x.created_at <= v_to and x.critical_tool <> ''
                   group by 1 order by 2 desc limit 8) c), '[]'::jsonb))
        from public.atlas_turn_metrics m cross join lateral public.atlas_cost_observation(m) c where m.created_at > v_from and m.created_at <= v_to),
    'calls', (
      select jsonb_build_object(
        'calls', count(*)::int,
        'cache_rate', sum(j.cached_tokens)::numeric / nullif(sum(j.input_tokens), 0),
        'root_cache_rate', (sum(j.cached_tokens) filter (where j.child_key is null))::numeric / nullif(sum(j.input_tokens) filter (where j.child_key is null), 0),
        'latency_ms_p50', round(percentile_cont(0.5) within group (order by j.latency_ms))::int,
        'latency_ms_p90', round(percentile_cont(0.9) within group (order by j.latency_ms))::int)
        from public.ai_delegation_journal j where j.created_at > v_from and j.created_at <= v_to),
    'children', coalesce((
      select jsonb_agg(jsonb_build_object('model', c.model, 'calls', c.n, 'ok', c.ok, 'cost_share', c.cost_share, 'wait_share', c.wait_share, 'latency_ms_p50', c.p50) order by c.n desc)
        from (select j.model, count(*)::int as n, (count(*) filter (where j.outcome = 'ok'))::int as ok,
                     sum(j.cost_micros)::numeric / nullif(sum(sum(j.cost_micros)) over (), 0) as cost_share,
                     sum(j.latency_ms)::numeric / nullif(sum(sum(j.latency_ms)) over (), 0) as wait_share,
                     round(percentile_cont(0.5) within group (order by j.latency_ms))::int as p50
                from public.ai_delegation_journal j
               where j.created_at > v_from and j.created_at <= v_to and j.child_key is not null
               group by j.model) c), '[]'::jsonb),
    'families', (
      select jsonb_build_object(
        'delegating_turns', count(*)::int,
        'slowest_child_share_p50', percentile_cont(0.5) within group (order by f.share),
        'children_dominate_rate', (count(*) filter (where f.share > 0.5))::numeric / nullif(count(*), 0))
        from (select least(1, (max(j.latency_ms) filter (where j.child_key is not null))::numeric
                              / nullif(max(j.latency_ms) filter (where j.child_key is null), 0)) as share
                from public.ai_delegation_journal j
               where j.created_at > v_from and j.created_at <= v_to
               group by j.user_id, j.root_key
              having count(*) filter (where j.child_key is not null) > 0 and count(*) filter (where j.child_key is null) > 0) f
       where f.share is not null)
  ) into v_out;
  v_out := jsonb_set(v_out, '{turns,cost_per_success_micros}', coalesce(v_cost -> 'per_success_micros', 'null'::jsonb), true) || jsonb_build_object('cost', v_cost);
  return v_out;
end;
$$;
comment on function public.atlas_metrics_overview(timestamptz, timestamptz) is
  'Administrator read of Atlas metrics over (p_from, p_to], clamped to 90 days. Spend and outcomes are reconciled over the full lifetime of each active request. Declared completion and evidenced outcomes are counted separately.';
