-- Keep what the request asked for separately from what appeared on the map.
alter table public.atlas_turn_metrics
  add column map_requested_at_acceptance boolean,
  add column map_requested boolean,
  add column map_acceptance_pending boolean not null default false;
comment on column public.atlas_turn_metrics.map_requested_at_acceptance is
  'First typed plan declaration for this attempt. NULL means the original map intent was not observed.';
comment on column public.atlas_turn_metrics.map_requested is
  'Latest assessed map requirement for this attempt. NULL means not enough was observed to determine intent.';
comment on column public.atlas_turn_metrics.metrics_version is
  '1: original. 2: visible results and sources. 3: submission and reconciled calls. 4: fetches and goal evidence. 5: screen witness. 6: separate map intent and outcome.';

-- Admission can be observed even if the page closes before it records a result.
-- A completed row may arrive first; late admission fills only the original intent.
create function public.note_atlas_map_request(p_turn text, p_request text, p_map boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or coalesce(btrim(p_turn), '') = '' or p_map is null then return false; end if;
  insert into public.atlas_turn_metrics as existing
    (user_id, turn_key, task_key, metrics_version, map_requested_at_acceptance, map_acceptance_pending)
  values (v_user, left(btrim(p_turn), 120), nullif(left(btrim(p_request), 120), ''), 6, p_map, true)
  on conflict (user_id, turn_key) do update
    set map_requested_at_acceptance = excluded.map_requested_at_acceptance
    where existing.map_requested_at_acceptance is null;
  return true;
end;
$$;
revoke execute on function public.note_atlas_map_request(text,text,boolean) from public, anon;
grant execute on function public.note_atlas_map_request(text,text,boolean) to authenticated;

create or replace function public.log_atlas_turn_metrics(p_turn text, p_row jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r jsonb := coalesce(p_row, '{}'::jsonb);
  v_request_metrics boolean := r ?& array['map_requested_at_acceptance', 'map_requested'];
  v_display_metrics boolean := r ?& array['map_outcome', 'refetched_resources'];
begin
  if v_user is null or coalesce(btrim(p_turn), '') = '' then return false; end if;
  insert into public.atlas_turn_metrics as existing
    (user_id, turn_key, total_ms, first_useful_ms, model_calls, model_ms, tool_ms, cost_micros, cost_known, delegated_cost_micros, delegated_tasks,
     completion, stopped, ops_asked, ops_executed, ops_reused, ops_rejected, ops_unknown_tool, claims_total, claims_grounded,
     verify_program, verify_model, verify_unchecked, critical_tool, critical_ms,
     metrics_version, useful_shown, claims_cited, claims_evidenced, claims_backing, task_key, evidence_arrived_ms, evidence_used_ms, pending_delegation, provider_call_ids, delegated_model_tasks,
     observed_fetches, repeated_fetches, goal_outcome, goal_evidence_count, map_outcome, refetched_resources,
     map_requested_at_acceptance, map_requested)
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
     case when v_display_metrics and v_request_metrics then 6 when v_display_metrics then 5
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
     case when v_display_metrics then (r->>'refetched_resources')::integer end,
     case when jsonb_typeof(r->'map_requested_at_acceptance') = 'boolean' then (r->>'map_requested_at_acceptance')::boolean end,
     case when jsonb_typeof(r->'map_requested') = 'boolean' then (r->>'map_requested')::boolean end)
  on conflict (user_id, turn_key) do update set
    total_ms = excluded.total_ms,
    first_useful_ms = excluded.first_useful_ms,
    model_calls = excluded.model_calls,
    model_ms = excluded.model_ms,
    tool_ms = excluded.tool_ms,
    cost_micros = excluded.cost_micros,
    cost_known = excluded.cost_known,
    delegated_cost_micros = excluded.delegated_cost_micros,
    delegated_tasks = excluded.delegated_tasks,
    completion = excluded.completion,
    stopped = excluded.stopped,
    ops_asked = excluded.ops_asked,
    ops_executed = excluded.ops_executed,
    ops_reused = excluded.ops_reused,
    ops_rejected = excluded.ops_rejected,
    ops_unknown_tool = excluded.ops_unknown_tool,
    claims_total = excluded.claims_total,
    claims_grounded = excluded.claims_grounded,
    verify_program = excluded.verify_program,
    verify_model = excluded.verify_model,
    verify_unchecked = excluded.verify_unchecked,
    critical_tool = excluded.critical_tool,
    critical_ms = excluded.critical_ms,
    metrics_version = excluded.metrics_version,
    useful_shown = excluded.useful_shown,
    claims_cited = excluded.claims_cited,
    claims_evidenced = excluded.claims_evidenced,
    claims_backing = excluded.claims_backing,
    task_key = excluded.task_key,
    evidence_arrived_ms = excluded.evidence_arrived_ms,
    evidence_used_ms = excluded.evidence_used_ms,
    pending_delegation = excluded.pending_delegation,
    provider_call_ids = excluded.provider_call_ids,
    delegated_model_tasks = excluded.delegated_model_tasks,
    observed_fetches = excluded.observed_fetches,
    repeated_fetches = excluded.repeated_fetches,
    goal_outcome = excluded.goal_outcome,
    goal_evidence_count = excluded.goal_evidence_count,
    map_outcome = excluded.map_outcome,
    refetched_resources = excluded.refetched_resources,
    map_requested = excluded.map_requested,
    map_requested_at_acceptance = coalesce(existing.map_requested_at_acceptance, excluded.map_requested_at_acceptance),
    map_acceptance_pending = false
    where existing.map_acceptance_pending;
  return true;
exception when others then
  return false;   -- best-effort: a record that cannot be written is never a failed answer
end;
$$;

-- Project a read-only, owner-scoped receipt. Journal subtotals are observations;
-- the existing request ledger remains the source for the reconciled price.
create or replace function public.atlas_request_accounting(p_request text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with attempts as (
    select * from public.atlas_request_attempt_observations(auth.uid(), p_request)
  ), first_map as (
    select (metrics).map_requested_at_acceptance as requested
      from attempts where (metrics).map_requested_at_acceptance is not null
      order by started_at, (metrics).id nulls last, turn_key limit 1
  ), latest_map as (
    select case when (metrics).map_acceptance_pending then (metrics).map_requested_at_acceptance
                else (metrics).map_requested end as requested,
           (metrics).map_acceptance_pending as pending
      from attempts order by started_at desc, (metrics).id desc nulls first, turn_key desc limit 1
  ), journal as (
    select count(*) as calls,
           sum(j.cost_micros) filter (where j.child_key is null) as parent,
           sum(j.cost_micros) filter (where j.child_key is not null) as children,
           count(*) filter (where j.cost_complete is distinct from true or j.cost_micros is null) as uncertain_calls
      from attempts a join public.ai_delegation_journal j on j.user_id = auth.uid() and j.root_key = a.turn_key
  ), jobs as (
    select sum(j.spent_micros) as spent
      from public.atlas_jobs j where j.user_id = auth.uid() and j.request_key = p_request
  )
  select public.atlas_request_accounting_observed(p_request)
    || case when exists (select 1 from public.atlas_request_spend s where s.user_id = auth.uid()
         and s.request_key = p_request and s.reserved_micros > 0)
       then '{"cost_known":false}'::jsonb else '{}'::jsonb end
    || case when exists (select 1 from attempts where (metrics).metrics_version >= 6)
       then jsonb_build_object('map_request', jsonb_build_object(
         'at_acceptance', (select requested from first_map), 'latest', (select requested from latest_map),
         'completion_observed', coalesce((select pending is false from latest_map), false)))
       else '{}'::jsonb end
    || case when (journal.calls > 0 or jobs.spent is not null)
       and exists (select 1 from attempts where (metrics).metrics_version >= 6)
       then jsonb_build_object('cost_split', jsonb_build_object(
         'parent_journal_micros', journal.parent, 'child_journal_micros', journal.children,
         'uncertain_journal_calls', journal.uncertain_calls, 'durable_job_micros', jobs.spent))
       else '{}'::jsonb end
    from journal cross join jobs;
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
           q.first_map, q.first_goal, q.last_map, q.last_map_requested
      from requests r cross join lateral public.atlas_request_cost(r.user_id, r.request) c
      left join lateral (
        select a.goal, (a.metrics).map_outcome as last_map,
               bool_or((a.metrics).completion = 'complete') over () as declared,
               coalesce((a.metrics).map_requested,
                 ((a.metrics).metrics_version < 6 or (a.metrics).metrics_version is null) and (a.metrics).map_outcome is not null) as last_map_requested,
               bool_or((a.metrics).map_requested_at_acceptance is true or (a.metrics).map_requested is true or
                 (a.metrics).metrics_version < 6 and (a.metrics).map_outcome is not null) over () as requested_map,
               first_value(case when (a.metrics).map_requested is true or
                 (a.metrics).metrics_version < 6 and (a.metrics).map_outcome is not null then (a.metrics).map_outcome end)
                 over first_attempt as first_map,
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
    'confirmed_map_tasks', count(*) filter (where last_map_requested and last_map = 'visible' and goal = 'met'),
    'map_observed_cost_micros', coalesce(sum(cost) filter (where requested_map), 0),
    'map_traced_rate', (count(*) filter (where requested_map and traced))::numeric / nullif(count(*) filter (where requested_map), 0),
    'per_confirmed_map_micros', case when bool_and(traced) filter (where requested_map) then
      (sum(cost) filter (where requested_map))::numeric / nullif(count(*) filter (where last_map_requested and last_map = 'visible' and goal = 'met'), 0) end,
    'per_confirmed_map_observed_micros', (sum(cost) filter (where requested_map))::numeric
      / nullif(count(*) filter (where last_map_requested and last_map = 'visible' and goal = 'met'), 0),
    'first_map_attempts_eligible', count(*) filter (where requested_map),
    'first_map_attempts_unobserved', count(*) filter (where requested_map and (first_map is null or first_map = 'unobserved' or (first_map = 'visible' and first_goal = 'unobserved'))),
    'first_map_confirmed_tasks', count(*) filter (where requested_map and first_map = 'visible' and first_goal = 'met'),
    'first_map_confirmed_rate', (count(*) filter (where requested_map and first_map = 'visible' and first_goal = 'met'))::numeric
      / nullif(count(*) filter (where requested_map), 0))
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
                   where x.created_at > v_from and x.created_at <= v_to and not x.map_acceptance_pending and x.critical_tool <> ''
                   group by 1 order by 2 desc limit 8) c), '[]'::jsonb))
        from public.atlas_turn_metrics m cross join lateral public.atlas_cost_observation(m) c where m.created_at > v_from and m.created_at <= v_to and not m.map_acceptance_pending),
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
