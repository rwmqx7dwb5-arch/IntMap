-- A request owns one or more independently budgeted attempts and durable jobs.
alter table public.atlas_jobs add column request_key text;
alter table public.ai_delegation_journal add column request_key text;
create index atlas_request_jobs on public.atlas_jobs(user_id, request_key) where request_key is not null;
create index atlas_request_journal on public.ai_delegation_journal(user_id, request_key, root_key) where request_key is not null;

-- New writers pass the request explicitly on a continuation. Older writers' root keys still identify their attempts.
drop function public.log_ai_delegation(uuid, text, text, text, text, text, integer, text, integer, integer, integer, bigint, boolean, integer, integer, boolean, text);
create or replace function public.log_ai_delegation(
  p_user          uuid,
  p_root          text,
  p_child         text,
  p_task          text,
  p_outcome       text,
  p_code          text,
  p_http          integer,
  p_model         text,
  p_latency_ms    integer,
  p_input         integer,
  p_output        integer,
  p_cost_micros   bigint,
  p_web           boolean,
  p_cached        integer default 0,
  p_web_searches  integer default 0,
  p_cost_complete boolean default null,
  p_call_id       text default null,
  p_request       text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ai_delegation_journal
    (user_id, root_key, child_key, task, outcome, code, http_status, model, latency_ms, input_tokens, output_tokens, cost_micros, web, cached_tokens, web_searches, cost_complete, call_id, request_key)
  values
    (p_user,
     left(coalesce(nullif(btrim(p_root), ''), ''), 120),
     nullif(left(coalesce(btrim(p_child), ''), 120), ''),
     left(coalesce(p_task, ''), 40),
     p_outcome,
     left(coalesce(p_code, ''), 64),
     p_http,
     left(coalesce(p_model, ''), 80),
     greatest(0, p_latency_ms),
     greatest(0, p_input),
     greatest(0, p_output),
     greatest(0, p_cost_micros),
     coalesce(p_web, false),
     greatest(0, coalesce(p_cached, 0)),
     greatest(0, coalesce(p_web_searches, 0)),
     p_cost_complete,
     nullif(left(p_call_id, 80), ''), nullif(left(p_request, 120), ''));
  return true;
end;
$$;
comment on function public.log_ai_delegation(uuid, text, text, text, text, text, integer, text, integer, integer, integer, bigint, boolean, integer, integer, boolean, text, text) is
  '(atlas-delegation) Append one journal row for a worker call, an Atlas root turn or a web.search call. Written only by ai-proxy, best-effort. p_cached is the call''s provider cache read in tokens; p_web_searches the searches the provider ran inside it.';
revoke execute on function public.log_ai_delegation(uuid, text, text, text, text, text, integer, text, integer, integer, integer, bigint, boolean, integer, integer, boolean, text, text) from public, anon, authenticated;
grant  execute on function public.log_ai_delegation(uuid, text, text, text, text, text, integer, text, integer, integer, integer, bigint, boolean, integer, integer, boolean, text, text) to service_role;


-- The existing create serializes idempotent admission. Attach ownership in the same transaction.
create function public.atlas_job_create(p_user uuid, p_idem text, p_title text, p_tasks jsonb, p_request text)
returns table(job_id uuid, created boolean, status text, reason text)
language plpgsql security definer set search_path = '' as $$
declare j record;
begin
  select * into j from public.atlas_job_create(p_user, p_idem, p_title, p_tasks);
  if j.created then
    update public.atlas_jobs set request_key = nullif(left(p_request, 120), '') where id = j.job_id;
  end if;
  return query select j.job_id, j.created, j.status, j.reason;
end;
$$;
revoke execute on function public.atlas_job_create(uuid,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.atlas_job_create(uuid,text,text,jsonb,text) to service_role;

-- A browser observation and its server journal describe the same spend. A job's settled spend is independent.
-- Include journal-only attempts if a browser was closed before it announced its final metrics.
create function public.atlas_request_cost(p_user uuid, p_request text)
returns table(cost bigint, traced boolean, attempts bigint, jobs bigint)
language sql stable set search_path = '' as $$
  with roots as (
    select m.turn_key from public.atlas_turn_metrics m
      where m.user_id = p_user and (m.task_key = p_request or (m.task_key is null and m.turn_key = p_request))
    union
    select distinct j.root_key from public.ai_delegation_journal j
      where j.user_id = p_user
        and (j.request_key = p_request or (j.root_key = p_request and not exists
             (select 1 from public.ai_delegation_journal tagged where tagged.user_id = p_user
               and tagged.root_key = j.root_key and tagged.request_key is not null)))
        and not exists (select 1 from public.atlas_turn_metrics m where m.user_id = j.user_id and m.turn_key = j.root_key)
  ), observations as (
    select c.cost, c.traced, false as job from roots r
      join public.atlas_turn_metrics m on m.user_id = p_user and m.turn_key = r.turn_key
      cross join lateral public.atlas_cost_observation(m) c
    union all
    select sum(j.cost_micros)::bigint, false, false from roots r
      join public.ai_delegation_journal j on j.user_id = p_user and j.root_key = r.turn_key
      where not exists (select 1 from public.atlas_turn_metrics m where m.user_id = p_user and m.turn_key = r.turn_key)
      group by r.turn_key
    union all
    select j.spent_micros,
           j.status not in ('queued','running') and j.unknown_cost_calls = 0 and j.unreconciled_micros = 0 and j.reserved_micros = 0, true
      from public.atlas_jobs j where j.user_id = p_user and j.request_key = p_request
  )
  select coalesce(sum(o.cost), 0)::bigint, coalesce(bool_and(o.traced is true), false),
         count(*) filter (where not job), count(*) filter (where job)
    from observations o;
$$;
revoke execute on function public.atlas_request_cost(uuid,text) from public, anon, authenticated;

create function public.atlas_request_accounting(p_request text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('cost_micros', c.cost, 'cost_known', c.traced, 'attempts', c.attempts, 'jobs', c.jobs)
    from public.atlas_request_cost(auth.uid(), p_request) c;
$$;
revoke execute on function public.atlas_request_accounting(text) from public, anon;
grant execute on function public.atlas_request_accounting(text) to authenticated;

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
    select c.*, exists (select 1 from public.atlas_turn_metrics m where m.user_id = r.user_id
             and (m.task_key = r.request or (m.task_key is null and m.turn_key = r.request)) and m.completion = 'complete') as won
      from requests r cross join lateral public.atlas_request_cost(r.user_id, r.request) c
     where c.attempts + c.jobs > 0
  )
  select jsonb_build_object(
    'attempts', coalesce(sum(attempts), 0), 'jobs', coalesce(sum(jobs), 0),
    'tasks', count(*), 'successes', count(*) filter (where won),
    'all_attempts_cost_micros', coalesce(sum(cost), 0),
    'per_success_micros', case when bool_and(traced) then sum(cost)::numeric / nullif(count(*) filter (where won), 0) end,
    'per_success_observed_micros', sum(cost)::numeric / nullif(count(*) filter (where won), 0),
    'traced_rate', (count(*) filter (where traced))::numeric / nullif(count(*), 0))
    into v_cost from costs;

  select jsonb_build_object(
    'from', v_from, 'to', v_to,
    'turns', (
      select jsonb_build_object(
        'turns', count(*)::int,
        'total_ms_p50', round(percentile_cont(0.5) within group (order by m.total_ms) filter (where m.metrics_version >= 3))::int,
        'total_ms_p90', round(percentile_cont(0.9) within group (order by m.total_ms) filter (where m.metrics_version >= 3))::int,
        'first_useful_ms_p50', round((percentile_cont(0.5) within group (order by m.first_useful_ms) filter (where m.metrics_version >= 3 and m.useful_shown)))::int,
        'first_useful_ms_p90', round((percentile_cont(0.9) within group (order by m.first_useful_ms) filter (where m.metrics_version >= 3 and m.useful_shown)))::int,
        'no_useful_turns', (count(*) filter (where m.metrics_version >= 3 and not m.useful_shown))::int,
        'no_useful_rate', (count(*) filter (where m.metrics_version >= 3 and not m.useful_shown))::numeric / nullif(count(*) filter (where m.metrics_version >= 3), 0),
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
  '(atlas-verify-metrics) Administrator read of the Atlas metrics over [p_from, p_to) (window clamped to 90 days): per-answer figures from atlas_turn_metrics, per-call cache and latency and each child model''s share from ai_delegation_journal, and how much of a delegating turn''s wait the slowest child was. Call it for two windows to compare a change. Admin only.';
revoke execute on function public.atlas_metrics_overview(timestamptz, timestamptz) from public, anon;
grant  execute on function public.atlas_metrics_overview(timestamptz, timestamptz) to authenticated, service_role;
